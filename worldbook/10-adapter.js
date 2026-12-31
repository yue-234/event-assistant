// === 10-adapter.js：原卡数据读取、零存储离地标感知、地理归一化与战斗态识别 ===
const _unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);
const _obj = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
const _txt = (v) => (typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : ''));
const _escPtr = (s) => _txt(s).replace(/~/g, '~0').replace(/\//g, '~1');
const _fmtPatch = (obj) => JSON.stringify(obj);
const _clip = (raw, maxLen) => {
  const s = _txt(raw).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!s) return '';
  return s.length > maxLen ? `${s.slice(0, maxLen)}…` : s;
};

// 历法纯函数（严格对齐《命定之诗》原卡历法：每年 12 个月、每月固定 30 天）
const _normalizeDay = (raw) => {
  const s = _txt(raw).trim();
  if (!s) return '';
  const ymd = s.match(/^(.*?)(\d+)\s*年.*?(\d{1,2})\s*月.*?(\d{1,2})\s*日/);
  if (ymd) {
    const era = (ymd[1] || '').replace(/[\s-]+$/g, '');
    return `${era}${Number(ymd[2])}年-${Number(ymd[3])}月-${Number(ymd[4])}日`;
  }
  const iso = s.match(/^(.*?)(\d{1,6})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|[\sT\-–—,，(（])/);
  if (iso) {
    const prefix = (iso[1] || '').replace(/[\s-]+$/g, '');
    const m = String(Number(iso[3])).padStart(2, '0');
    const d = String(Number(iso[4])).padStart(2, '0');
    return `${prefix}${iso[2]}-${m}-${d}`;
  }
  return '';
};
const _parseEraYmd = (raw) => {
  const s = _txt(raw).trim();
  if (
    !s
    || /(?:^|[^a-zA-Z0-9_])[vV]\d+\.\d+(?:\.\d+)?/.test(s)
    || /(?:^|[^\d])-\s*\d+\s*年/.test(s)
    || /^\s*-\d+[-/.]/.test(s)
  ) return null;
  const norm = _normalizeDay(s);
  if (!norm) return null;
  let eraRaw = '';
  let y = 0;
  let mo = 0;
  let d = 0;
  const ymd = norm.match(/^(.*?)(\d+)年-(\d{1,2})月-(\d{1,2})日$/);
  if (ymd) {
    eraRaw = ymd[1] || '';
    y = Number(ymd[2]);
    mo = Number(ymd[3]);
    d = Number(ymd[4]);
  } else {
    const iso = norm.match(/^(.*?)(\d{1,6})-(\d{1,2})-(\d{1,2})$/);
    if (!iso) return null;
    eraRaw = iso[1] || '';
    y = Number(iso[2]);
    mo = Number(iso[3]);
    d = Number(iso[4]);
  }
  if (/(?:^|[^\d])-\s*$/.test(eraRaw)) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const era = eraRaw.replace(/[\s\-·•・]+/g, '');
  return { era, y, mo, d, ord: y * 360 + (mo - 1) * 30 + d };
};
const _diffDays = (fromRaw, toRaw) => {
  const a = _parseEraYmd(fromRaw);
  const b = _parseEraYmd(toRaw);
  if (!a || !b) return null;
  if (a.era && b.era && a.era !== b.era) return null;
  return b.ord - a.ord;
};

// 安全读取完整原始 stat_data（不受原卡 destinyVisibleState 展示过滤影响）
const _parseJsonObj = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return _obj(parsed);
    } catch (e) {
      return {};
    }
  }
  return _obj(raw);
};
let _sd = {};
try {
  if (typeof getvar === 'function') {
    _sd = _parseJsonObj(getvar('stat_data', { defaults: {} }));
  } else if (typeof getMessageVar === 'function') {
    _sd = _parseJsonObj(getMessageVar('stat_data', { defaults: {} }));
  }
} catch (e) {
  _sd = {};
}

// 读取聊天记录（与原卡 mvu变量修改日志.ejs 及《群像助手》同口径）
const _chatList = (() => {
  try {
    if (typeof SillyTavern !== 'object' || !SillyTavern) return [];
    const ctx = typeof SillyTavern.getContext === 'function' ? SillyTavern.getContext() : null;
    if (ctx && Array.isArray(ctx.chat)) return ctx.chat;
    if (Array.isArray(SillyTavern.chat)) return SillyTavern.chat;
    return [];
  } catch (e) {
    return [];
  }
})();
const _nonSysMsgs = _chatList.filter((m) => m && !m.is_system);
// 免疫 is_system 隐藏楼层的真实玩家轮次计数（与《任务助手》长周期轨道同源思路：仅计真实玩家发言，不受总结卡片与 swipe 重 roll 干扰）
let _totalUserTurns = 0;
for (let i = 0; i < _chatList.length; i += 1) {
  const m = _chatList[i];
  if (m && m.is_user === true) _totalUserTurns += 1;
}

// 零存储读取指定楼层的 stat_data 快照（复用原卡 mvu变量修改日志.ejs 方案）
const _readFloorState = (id) => {
  try {
    if (typeof getMessageVar === 'function') {
      const s = _parseJsonObj(getMessageVar('stat_data', { withMsg: { id }, defaults: null }));
      if (Object.keys(s).length) return s;
    }
  } catch (e) {
    // 忽略并走兼容读取
  }
  try {
    if (typeof getvar === 'function') {
      const s = _parseJsonObj(getvar('stat_data', { scope: 'message', withMsg: { id }, defaults: null }));
      if (Object.keys(s).length) return s;
    }
  } catch (e) {
    // 忽略并回退聊天消息内嵌快照
  }
  try {
    const msg = _chatList[id];
    if (msg && Array.isArray(msg.variables)) {
      const sid = typeof msg.swipe_id === 'number' && msg.swipe_id >= 0 ? msg.swipe_id : 0;
      const bag = _obj(msg.variables[sid] || msg.variables[0]);
      const s = _parseJsonObj(bag.stat_data);
      if (Object.keys(s).length) return s;
    }
  } catch (e) {
    // 忽略
  }
  return null;
};

const _isAssistantMsg = (m) => !!(m && !m.is_user && !m.is_system);
const _genType = (() => {
  try {
    return typeof generateType === 'string' ? generateType : '';
  } catch (e) {
    return '';
  }
})();
const _isContinueGen = _genType === 'continue' || _genType === 'append' || _genType === 'appendFinal';
const _isSwipeGen = _genType === 'swipe';
const _tailNonSys = _nonSysMsgs.length ? _nonSysMsgs[_nonSysMsgs.length - 1] : null;
const _isReplaceLastAiGen = _isSwipeGen || (_genType === 'regenerate' && _isAssistantMsg(_tailNonSys));

// 同基准双楼层快照：continue/append 续写场景直接跳过离地标捕获；swipe 或未移除旧 AI 楼的 regenerate 跳过目标助手楼后以同基准比对
const _floorPair = (() => {
  if (!_chatList.length || _isContinueGen) return { current: null, previous: null, prevId: -1 };
  const lowerBound = Math.max(0, _chatList.length - _cfg.floorScanLimit);
  let end = _chatList.length - 1;
  if (_isReplaceLastAiGen) {
    for (let id = end; id >= lowerBound; id -= 1) {
      if (_isAssistantMsg(_chatList[id])) {
        end = id - 1;
        break;
      }
    }
  }
  const findState = (start) => {
    for (let id = start; id >= lowerBound; id -= 1) {
      if (!_chatList[id] || _chatList[id].is_system) continue;
      const st = _readFloorState(id);
      if (st) return { id, state: st };
    }
    return null;
  };
  const current = findState(end);
  if (!current) return { current: null, previous: null, prevId: -1 };
  for (let id = current.id; id >= lowerBound; id -= 1) {
    if (_isAssistantMsg(_chatList[id])) {
      const prev = findState(id - 1);
      return { current: current.state, previous: prev ? prev.state : null, prevId: prev ? prev.id : -1 };
    }
  }
  return { current: current.state, previous: null, prevId: -1 };
})();

// 清理隐藏思维链、变量块与美化折叠噪声（禁用后行断言正则）
const _cotTagGroup = 'think_nya|think|thinking|thought|thoughts|thought_process|cot|chain_of_thought|reasoning|analysis|reflection|scratchpad|inner_thought|inner_monologue|planning|plan|director_think|director_note|recorder_thinking|思考|思考过程|思维链|推理|推理过程|构思|剧情规划|导演思考';
const _cotBlockRe = new RegExp(`<(${_cotTagGroup})(?=[\\s>])[^>]*>[\\s\\S]*?<\\/\\1>`, 'gi');
const _cotOrphanCloseRe = new RegExp(`^[\\s\\S]*?<\\/(?:${_cotTagGroup})>\\s*`, 'i');
const _innerDetailsRe = /<details\b[^>]*>(?:(?!<details\b)[\s\S])*?<\/details>/gi;
const _stripCombatNoise = (raw) => {
  let s = _txt(raw)
    .replace(/<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gi, ' ')
    .replace(_cotBlockRe, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const trimmed = s.trimStart();
  const m = trimmed.match(_cotOrphanCloseRe);
  if (m) {
    const rest = trimmed.slice(m[0].length);
    if (rest.trim().length >= 20) s = rest;
  }
  return s;
};
const _stripHiddenBlocks = (raw) => {
  let s = _stripCombatNoise(raw);
  for (let i = 0; i < 2; i += 1) {
    s = s.replace(_innerDetailsRe, ' ');
  }
  return s
    .replace(/<(status|statusblock|状态栏|variables)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ');
};
const _extractPublicSnippet = (raw, maxLen) => {
  const cleaned = _stripHiddenBlocks(raw)
    .replace(/<(style|script|scene_info|item_info|char_info|task_info|action_info|recorder_timeplace|recorder_summary|recorder_options)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return _clip(cleaned, maxLen);
};

let _lastUserIdx = -1;
for (let i = _chatList.length - 1; i >= 0; i -= 1) {
  if (_chatList[i] && _chatList[i].is_user === true) {
    _lastUserIdx = i;
    break;
  }
}
const _lastUserText = _lastUserIdx >= 0
  ? _stripHiddenBlocks(_chatList[_lastUserIdx].mes).trim()
  : (_nonSysMsgs.length === 1 ? _stripHiddenBlocks(_nonSysMsgs[0].mes).trim() : '');

// === 地理路径归一化底座（复用原卡自带 runtime_geo_compact_data + 15 行零依赖降级） ===
const _geoData = (() => {
  try {
    if (typeof getLocalVar === 'function') {
      const d = _parseJsonObj(getLocalVar('runtime_geo_compact_data', { defaults: {} }));
      if (Object.keys(d).length) return d;
    }
  } catch (e) {
    // 忽略并走兼容读取
  }
  try {
    if (typeof getvar === 'function') {
      return _parseJsonObj(getvar('runtime_geo_compact_data', { scope: 'local', defaults: {} }));
    }
  } catch (e) {
    // 忽略
  }
  return {};
})();

const _normalizeGeoText = (v) => _txt(v).trim().toLowerCase().replace(/\s+/g, '');
const _splitLocationPath = (v) => _txt(v)
  .split(/[-－—>＞\/／,，、;；\n]+/)
  .map((seg) => seg.trim())
  .filter(Boolean);

const _isContinentRoot = (p, rawRef = '') => {
  const id = _normalizeGeoText(p ? (p.id || p.key) : rawRef);
  const name = _normalizeGeoText(p ? p.name : rawRef);
  return id === 'continent' || name === '大陆' || name === '主世界大陆';
};

const _geoById = Object.create(null);
const _geoByKey = Object.create(null);
const _geoParentRefs = new Set();
if (Array.isArray(_geoData.places)) {
  for (const p of _geoData.places) {
    if (!p || typeof p !== 'object') continue;
    if (p.is_geographic === false || _isContinentRoot(p)) continue;
    const pid = _txt(p.id || p.key || p.name).trim();
    if (pid && !_unsafeKeys.has(pid)) _geoById[pid] = p;
    const pref = _txt(p.parent || p.parentId || p.region).trim();
    if (pref && !_isContinentRoot(null, pref)) {
      _geoParentRefs.add(pref);
      _geoParentRefs.add(_normalizeGeoText(pref));
    }
    const cands = [p.name, ...(Array.isArray(p.keywords) ? p.keywords : [])];
    for (const c of cands) {
      const nk = _normalizeGeoText(c);
      if (nk && !_unsafeKeys.has(nk) && !_geoByKey[nk]) _geoByKey[nk] = p;
    }
  }
}

// 向上追溯祖先大区链（遇到 continent 根节点即截断，防止全大陆坍塌为同一大区）
const _resolveGeoAncestors = (place) => {
  const ancestors = [];
  const seen = new Set();
  let cur = place;
  let guard = 0;
  while (cur && guard < 8) {
    guard += 1;
    const parentRef = _txt(cur.parent || cur.parentId || cur.region).trim();
    if (!parentRef || _isContinentRoot(null, parentRef)) break;
    const next = _geoById[parentRef] || _geoByKey[_normalizeGeoText(parentRef)] || null;
    if (!next) {
      const nRef = _normalizeGeoText(parentRef);
      if (nRef && !seen.has(nRef)) {
        seen.add(nRef);
        ancestors.push(parentRef);
      }
      break;
    }
    if (next === cur || _isContinentRoot(next)) break;
    const nextName = _txt(next.name).trim();
    const normNext = _normalizeGeoText(nextName);
    if (normNext && !seen.has(normNext)) {
      seen.add(normNext);
      ancestors.push(nextName);
    }
    cur = next;
  }
  return ancestors;
};

const _subSpotSuffixRe = /(?:酒馆|旅店|旅馆|客栈|公会|行会|店铺|商铺|商街|商业街|街区|铁匠铺|药铺|药剂铺|武器铺|防具铺|裁缝铺|面包房|书店|杂货铺|工坊|茶馆|酒楼|饭庄|餐馆|食堂|马厩|房间|卧室|客房|大厅|大堂|后院|庭院|走廊|车厢|营地|帐篷|路口|岔口|缓坡|坡道|小径|山路|土路|码头|港口|广场|广场前|广场边|街道|长街|主街|小巷|街角|巷口|集市|市集|市场|夜市|城门|镇口|村口|门口|门口处|门前|后门|正门|侧门|岗哨|哨卡|林务所|驿站|神殿|教堂|仓库|地窖|地下室|阁楼|一楼|一层|二楼|三楼|边段|边缘|入口|出口|附近|内部|外侧|内侧|水井|井边|井旁|桥头|树下|屋前|河畔|溪边|山脚|崖边|空地|前厅|后厨|柜台|吧台|镇心|镇东|镇西|镇南|镇北|城东|城西|城南|城北|村东|村西|村南|村北)$/;
const _settlementSuffixRe = /(?:城|镇|村|堡|港|庄|屯|寨|乡|坊|区|岛|谷|林|林带|林带东段|林带西段|林带南段|林带北段|山脉|峡谷|遗迹|废墟|要塞|关隘)$/;

const _parsePlace = (rawLoc) => {
  const raw = _txt(rawLoc).trim();
  if (!raw) {
    return {
      raw: '',
      region: '',
      landmark: '',
      canonical: '',
      normRegion: '',
      normRegions: [],
      normLandmark: '',
      normSegs: [],
      nonRegionSegs: [],
      isRegionOnly: false,
    };
  }
  const segs = _splitLocationPath(raw);
  const normSegs = segs.map(_normalizeGeoText).filter(Boolean);
  let region = '';
  let landmark = '';
  let isRegionOnly = false;
  let fallbackSegs = segs;
  const ancestorList = [];

  // 1) 优先从细到粗匹配原卡 runtime_geo_compact_data 已知地理节点（遇到 continent 自动截断）
  for (let i = segs.length - 1; i >= 0; i -= 1) {
    const hit = _geoByKey[normSegs[i]];
    if (!hit) continue;
    const hitName = _txt(hit.name).trim() || segs[i];
    const hitId = _txt(hit.id || hit.key || hit.name).trim();
    const normHitName = _normalizeGeoText(hitName);
    const ancestors = _resolveGeoAncestors(hit);
    const isContainerNode = ancestors.length === 0
      || (!!hitId && _geoParentRefs.has(hitId))
      || _geoParentRefs.has(normHitName);
    const tailSegs = segs.slice(i + 1);

    if (isContainerNode) {
      // 命中顶层国家或行省等区域容器节点：自身作为直属大区，其后若有子段则仅从子段提取具体地标
      region = hitName;
      ancestorList.push(hitName);
      for (const a of ancestors) ancestorList.push(a);
      if (tailSegs.length > 0) {
        fallbackSegs = tailSegs;
      } else {
        landmark = hitName;
        isRegionOnly = true;
      }
      break;
    }

    // 命中叶级城镇/道路/地标节点：最贴近的直属父大区（如行省）作为 region
    region = ancestors[0];
    for (const a of ancestors) ancestorList.push(a);
    // 若命中节点后仍有非子点后缀的更细地标（例如“大道 -> 具体林带”），仅借其归属大区，从尾部提取更细地标
    const hasFinerLandmark = tailSegs.length >= 2 || (tailSegs.length === 1 && !_subSpotSuffixRe.test(tailSegs[0]));
    if (!hasFinerLandmark) {
      landmark = hitName;
    } else {
      fallbackSegs = tailSegs;
    }
    break;
  }

  // 2) 无图谱命中或保留更细地标时的零依赖启发式切段降级（绝不覆盖图谱已查出的 region）
  if (!landmark) {
    const f = fallbackSegs;
    if (f.length === 1) {
      landmark = f[0];
      if (!region && /(?:大陆|帝国|王国|公国|行省|联邦|海域|省|州|郡)$/.test(f[0])) {
        region = f[0];
        isRegionOnly = true;
      }
    } else if (f.length === 2) {
      if (region) {
        const takeFirst = _subSpotSuffixRe.test(f[1])
          || (_settlementSuffixRe.test(f[0]) && !_settlementSuffixRe.test(f[1]));
        landmark = takeFirst ? f[0] : f[1];
      } else {
        region = f[0];
        landmark = f[1];
      }
    } else if (f.length === 3) {
      if (!region) region = f[0];
      const takeSecond = _subSpotSuffixRe.test(f[2])
        || (_settlementSuffixRe.test(f[1]) && !_settlementSuffixRe.test(f[2]));
      landmark = takeSecond ? f[1] : f[2];
    } else {
      if (!region) region = f[0];
      const takePrev = _subSpotSuffixRe.test(f[f.length - 1])
        || (_settlementSuffixRe.test(f[f.length - 2]) && !_settlementSuffixRe.test(f[f.length - 1]));
      landmark = takePrev ? f[f.length - 2] : f[f.length - 1];
    }
  }

  if (!region && segs.length >= 2 && _normalizeGeoText(segs[0]) !== _normalizeGeoText(landmark)) {
    region = segs[0];
  }

  const normLandmark = _normalizeGeoText(landmark);
  const regionSet = new Set();
  const normRegion = _normalizeGeoText(region);
  if (normRegion && normRegion !== normLandmark) regionSet.add(normRegion);
  for (const a of ancestorList) {
    const na = _normalizeGeoText(a);
    if (na && na !== normLandmark) regionSet.add(na);
  }
  if (segs.length >= 2) {
    const firstNorm = _normalizeGeoText(segs[0]);
    if (firstNorm && firstNorm !== normLandmark) regionSet.add(firstNorm);
  }
  const normRegions = Array.from(regionSet);
  const nonRegionSegs = normSegs.filter((s) => !regionSet.has(s));

  const canonical = region && normRegion !== normLandmark
    ? `${region}-${landmark}`
    : landmark;

  return {
    raw,
    region,
    landmark,
    canonical,
    normRegion,
    normRegions,
    normLandmark,
    normSegs,
    nonRegionSegs,
    isRegionOnly,
  };
};

// 直属大区相等或单向包含：同国不同省互不含于对方祖先链（返回 false），但“帝国-未知镇”与“红丘省-风车镇”仍兼容
const _isSameRegion = (a, b) => {
  if (!a || !b || !a.normRegion || !b.normRegion) return false;
  if (a.normRegion === b.normRegion) return true;
  return a.normRegions.includes(b.normRegion) || b.normRegions.includes(a.normRegion);
};

const _isSameLandmark = (a, b) => {
  if (!a || !b || !a.normLandmark || !b.normLandmark) return false;
  if (a.isRegionOnly || b.isRegionOnly) return false;
  if (a.normRegion && b.normRegion && !_isSameRegion(a, b)) return false;
  if (a.normLandmark === b.normLandmark) return true;
  if (a.nonRegionSegs.includes(b.normLandmark) || b.nonRegionSegs.includes(a.normLandmark)) return true;
  return false;
};

const _world = _obj(_sd['世界']);
const _currentDay = _normalizeDay(_world['时间']);
const _worldLoc = _txt(_world['地点']).trim();

// 离地标检测严格使用同基准 _floorPair.current 与 _floorPair.previous；普通轮回退 _worldLoc
const _pairCurLoc = _floorPair.current ? _txt(_obj(_floorPair.current['世界'])['地点']).trim() : '';
const _pairPrevLoc = _floorPair.previous ? _txt(_obj(_floorPair.previous['世界'])['地点']).trim() : '';
const _effectiveCurLoc = _isReplaceLastAiGen && _pairCurLoc ? _pairCurLoc : _worldLoc;

const _currentLocInfo = _parsePlace(_effectiveCurLoc);
const _prevLocInfo = _parsePlace(_pairPrevLoc);
const _justLeftLandmark = !!(
  !_isContinueGen
  && _prevLocInfo.normLandmark
  && !_prevLocInfo.isRegionOnly
  && _currentLocInfo.normLandmark
  && !_isSameLandmark(_prevLocInfo, _currentLocInfo)
);
// 仅在跨地标当轮提取离开前最后一楼公开正文摘录（≤180字），避免长上下文跨楼盲区，非跨地标轮保持 0 开销
const _prevLocSnippet = (() => {
  if (!_justLeftLandmark || _floorPair.prevId < 0) return '';
  const prevMsg = _chatList[_floorPair.prevId];
  const aiPart = prevMsg && !prevMsg.is_system ? _extractPublicSnippet(prevMsg.mes, 140) : '';
  const nextMsg = _chatList[_floorPair.prevId + 1];
  const userPart = nextMsg && nextMsg.is_user && !nextMsg.is_system ? _extractPublicSnippet(nextMsg.mes, 50) : '';
  if (aiPart && userPart) return _clip(`${aiPart} / ${userPart}`, 180);
  return aiPart || userPart;
})();

const _evRoot = _obj(_sd['事件']);
const _mainEventActive = _evRoot['开启'] === true && _evRoot['结束'] !== true;

// 战斗态识别（与《群像助手》同口径：战斗独占计时 + 紧邻未结算战报面板流）
const _combatDurationRe = /^(?:直至|直到)?(?:本场)?战斗结束$/;
const _hasCombatStatusEffect = (rawStatus) => {
  const map = _obj(rawStatus);
  for (const [k, v] of Object.entries(map)) {
    if (!k || _unsafeKeys.has(k)) continue;
    const dur = _txt(_obj(v)['剩余时间']).trim();
    if (dur && _combatDurationRe.test(dur)) return true;
  }
  return false;
};

let _hasPartnerCombatStatus = false;
const _relRoot = _obj(_sd['关系列表']);
for (const [rk, rv] of Object.entries(_relRoot)) {
  if (!rk || _unsafeKeys.has(rk)) continue;
  const r = _obj(rv);
  if (r['_隐藏'] === true || r['在场'] !== true) continue;
  if (_hasCombatStatusEffect(r['状态效果'])) {
    _hasPartnerCombatStatus = true;
    break;
  }
}

const _lastIndexOfAny = (text, tokens) => {
  let maxIdx = -1;
  for (const t of tokens) {
    const idx = text.lastIndexOf(t);
    if (idx > maxIdx) maxIdx = idx;
  }
  return maxIdx;
};

const _combatPanelTokens = ['{战前资源推演}', '{资源总结}', '{战况总览}', '{行动顺序}', '{战术动作}', '{攻击行动}'];
const _priorVisibleAi = (() => {
  // 非替换尾楼场景下，如果聊天末尾是可见 AI 回复（例如续写或自动生成），也纳入该条战报面板检测
  if (!_isReplaceLastAiGen && _nonSysMsgs.length > 0 && _nonSysMsgs[_nonSysMsgs.length - 1].is_user === false) {
    return [_nonSysMsgs[_nonSysMsgs.length - 1]];
  }
  if (_lastUserIdx >= 0) {
    return _chatList.slice(0, _lastUserIdx).filter((m) => m && !m.is_system && m.is_user === false);
  }
  const allVisibleAi = _nonSysMsgs.filter((m) => m.is_user === false);
  return allVisibleAi.length === 1 ? allVisibleAi : [];
})();
const _lastPriorAiCombatText = _priorVisibleAi.length
  ? _stripCombatNoise(_priorVisibleAi[_priorVisibleAi.length - 1].mes)
  : '';

const _inCombat = (() => {
  const playerObj = _obj(_sd['主角']);
  if (_hasPartnerCombatStatus || _hasCombatStatusEffect(playerObj['状态效果'])) return true;
  if (!_lastPriorAiCombatText) return false;
  const startIdx = _lastIndexOfAny(_lastPriorAiCombatText, _combatPanelTokens);
  const endIdx = _lastPriorAiCombatText.lastIndexOf('{战斗结算}');
  return startIdx !== -1 && startIdx > endIdx;
})();
