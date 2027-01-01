// === 10-adapter.js：原卡数据读取、零存储离地标感知、地理归一化与战斗态识别 ===
const _unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);
const _obj = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
const _txt = (v) => (typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : ''));
const _escPtr = (s) => _txt(s).replace(/~/g, '~0').replace(/\//g, '~1');
const _fmtPatch = (obj) => JSON.stringify(obj);
const _clip = (raw, maxLen) => {
  const s = _txt(raw).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!s) return '';
  const chars = Array.from(s);
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join('')}…` : s;
};
const _clipHeadTail = (raw, maxLen) => {
  const s = _txt(raw).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!s) return '';
  const chars = Array.from(s);
  if (chars.length <= maxLen) return s;
  const headLen = Math.max(20, Math.floor(maxLen * 0.4));
  const tailLen = Math.max(20, maxLen - headLen - 1);
  return `${chars.slice(0, headLen).join('')}…${chars.slice(-tailLen).join('')}`;
};

// 历法纯函数（严格对齐《命定之诗》原卡历法：每年 12 个月、每月固定 30 天；_normalizeDay 与 _parseEraYmd 统一校验口径）
const _parseEraYmd = (raw) => {
  const s = _txt(raw).trim();
  if (
    !s
    || /(?:^|[^a-zA-Z0-9_])[vV]\d+\.\d+(?:\.\d+)?/.test(s)
    || /(?:^|[^\d])-\s*\d+\s*年/.test(s)
    || /^\s*-\d+[-/.]/.test(s)
  ) return null;
  let eraRaw = '';
  let y = 0;
  let mo = 0;
  let d = 0;
  let fmt = 'ymd';
  const ymd = s.match(/^(.*?)(\d+)\s*年.*?(\d{1,2})\s*月.*?(\d{1,2})\s*日/);
  if (ymd) {
    eraRaw = (ymd[1] || '').replace(/[\s-]+$/g, '');
    y = Number(ymd[2]);
    mo = Number(ymd[3]);
    d = Number(ymd[4]);
  } else {
    const iso = s.match(/^(.*?)(\d{1,6})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|[^\d])/);
    if (!iso) return null;
    eraRaw = (iso[1] || '').replace(/[\s-]+$/g, '');
    y = Number(iso[2]);
    mo = Number(iso[3]);
    d = Number(iso[4]);
    fmt = 'iso';
  }
  if (/(?:^|[^\d])-\s*$/.test(eraRaw)) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const clampedDay = Math.min(d, 30);
  const era = eraRaw.replace(/[\s\-·•・]+/g, '');
  const norm = fmt === 'ymd'
    ? `${eraRaw}${y}年-${mo}月-${d}日`
    : `${eraRaw}${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { era, y, mo, d, norm, ord: y * 360 + (mo - 1) * 30 + clampedDay };
};
const _normalizeDay = (raw) => {
  const parsed = _parseEraYmd(raw);
  return parsed ? parsed.norm : '';
};
const _diffDays = (fromRaw, toRaw) => {
  const a = _parseEraYmd(fromRaw);
  const b = _parseEraYmd(toRaw);
  if (!a || !b) return null;
  if (a.era && b.era && a.era !== b.era) return null;
  return b.ord - a.ord;
};

// 安全读取完整原始 stat_data（优先 getMessageVar 对齐原卡，再回退 getvar）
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
  if (typeof getMessageVar === 'function') {
    const s = _parseJsonObj(getMessageVar('stat_data', { defaults: {} }));
    if (Object.keys(s).length) _sd = s;
  }
  if (!Object.keys(_sd).length && typeof getvar === 'function') {
    _sd = _parseJsonObj(getvar('stat_data', { defaults: {} }));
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
const _isBlockedGenType = _genType === 'impersonate' || _genType === 'quiet';
const _isSwipeGen = _genType === 'swipe';
const _tailNonSys = _nonSysMsgs.length ? _nonSysMsgs[_nonSysMsgs.length - 1] : null;
const _isReplaceLastAiGen = _isSwipeGen || (_genType === 'regenerate' && _isAssistantMsg(_tailNonSys));
const _isUserTriggeredTurn = !!((_tailNonSys && _tailNonSys.is_user === true) || _isReplaceLastAiGen);

// 同基准双楼层快照（免疫 >=24 条隐藏楼层、防无快照新 AI 楼重放历史离城、允许跨隐藏楼读取 previous 快照）
const _floorPair = (() => {
  if (!_chatList.length || _isContinueGen || _isBlockedGenType) {
    return { current: null, currentId: -1, previous: null, prevId: -1 };
  }
  let end = _chatList.length - 1;
  if (_isReplaceLastAiGen) {
    let scanned = 0;
    for (let id = end; id >= 0 && scanned < _cfg.floorScanLimit; id -= 1) {
      const m = _chatList[id];
      if (!m || m.is_system) continue;
      scanned += 1;
      if (!m.is_user) {
        end = id - 1;
        break;
      }
    }
  }
  // 定位当前基线之前最近一条可见 AI 楼
  let latestAiId = -1;
  let scannedAi = 0;
  for (let id = end; id >= 0 && scannedAi < _cfg.floorScanLimit; id -= 1) {
    const m = _chatList[id];
    if (!m || m.is_system) continue;
    scannedAi += 1;
    if (!m.is_user) {
      latestAiId = id;
      break;
    }
  }
  // 寻找当前轮快照：仅在最新可见 AI 楼及其后的可见楼层内读取，绝不越过无快照新 AI 楼借用旧历史快照
  let current = null;
  if (latestAiId >= 0) {
    for (let id = end; id >= latestAiId; id -= 1) {
      const m = _chatList[id];
      if (!m || m.is_system) continue;
      const st = _readFloorState(id);
      if (st) {
        current = { id, state: st };
        break;
      }
    }
  }
  if (!current) {
    return { current: null, currentId: -1, previous: null, prevId: -1 };
  }
  // 寻找上一轮快照：允许读取被总结插件标为 is_system 的前一条带快照楼层（仅读变量，免疫滚动隐藏）
  let prev = null;
  let prevSteps = 0;
  const maxPrevScan = _cfg.floorScanLimit * 3;
  for (let id = latestAiId - 1; id >= 0 && prevSteps < maxPrevScan; id -= 1) {
    const m = _chatList[id];
    if (!m) continue;
    prevSteps += 1;
    const st = _readFloorState(id);
    if (st) {
      prev = { id, state: st };
      break;
    }
  }
  return {
    current: current.state,
    currentId: current.id,
    previous: prev ? prev.state : null,
    prevId: prev ? prev.id : -1,
  };
})();

// swipe / 未移除尾楼的 regenerate 原地重生成时，将整份 _sd 统一对齐至重 roll 前基线快照（防止读到已被作废的旧草稿状态）
if (_isReplaceLastAiGen && _floorPair.current) {
  _sd = _floorPair.current;
}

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
const _extractPublicSnippet = (raw, maxLen, headTail = false) => {
  const cleaned = _stripHiddenBlocks(raw)
    .replace(/<(style|script|scene_info|item_info|char_info|task_info|action_info|recorder_timeplace|recorder_summary|recorder_options)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return headTail ? _clipHeadTail(cleaned, maxLen) : _clip(cleaned, maxLen);
};

// 严格跳过 is_system 隐藏用户楼；非 replace 的空发 AI 连推轮不复用旧用户话（防重复触发历史召回与被动同步）
let _lastUserIdx = -1;
for (let i = _chatList.length - 1; i >= 0; i -= 1) {
  if (_chatList[i] && _chatList[i].is_user === true && !_chatList[i].is_system) {
    _lastUserIdx = i;
    break;
  }
}
const _lastUserText = _isUserTriggeredTurn
  ? (_lastUserIdx >= 0
    ? _stripHiddenBlocks(_chatList[_lastUserIdx].mes).trim()
    : (_nonSysMsgs.length === 1 ? _stripHiddenBlocks(_nonSysMsgs[0].mes).trim() : ''))
  : '';

// === 地理路径归一化底座（复用原卡 runtime_geo_compact_data 三层读取 + 单循环零依赖降级） ===
const _geoData = (() => {
  const isValid = (d) => !!(d && Array.isArray(d.places) && d.places.length > 0);
  try {
    if (typeof getLocalVar === 'function') {
      const d = _parseJsonObj(getLocalVar('runtime_geo_compact_data', { defaults: {} }));
      if (isValid(d)) return d;
    }
  } catch (e) {
    // 忽略并走兼容读取
  }
  try {
    if (typeof getvar === 'function') {
      const d = _parseJsonObj(getvar('runtime_geo_compact_data', { scope: 'local', defaults: {} }));
      if (isValid(d)) return d;
    }
  } catch (e) {
    // 忽略并走 chatMetadata 第三层回退
  }
  try {
    if (typeof SillyTavern === 'object' && SillyTavern && typeof SillyTavern.getContext === 'function') {
      const ctx = SillyTavern.getContext();
      const vars = _obj(_obj(ctx && ctx.chatMetadata)['variables']);
      const d = _parseJsonObj(vars['runtime_geo_compact_data']);
      if (isValid(d)) return d;
    }
  } catch (e) {
    // 忽略
  }
  return {};
})();

const _normalizeGeoText = (v) => _txt(v).trim().toLowerCase().replace(/\s+/g, '');
const _splitLocationPath = (v) => _txt(v)
  .replace(/[（(][^（）()]*[）)]/g, '')
  .split(/[-－—>＞\/／,，、;；\n]+/)
  .map((seg) => seg.trim())
  .filter(Boolean);

const _isContinentRoot = (p, rawRef = '') => {
  const id = _normalizeGeoText(p ? (p.id || p.key) : rawRef);
  const name = _normalizeGeoText(p ? p.name : rawRef);
  return id === 'continent' || name === '大陆' || name === '主世界大陆';
};

const _regionSuffixRe = /(?:大陆|帝国|王国|公国|行省|联邦|海域|省|州|郡)$/;
const _corridorOrWildRe = /(?:大道|官道|驿道|公路|山道|土路|林带|森林|山脉|峡谷|荒原|平原|草原|沙漠|湿地|沼泽|海域|湖|河)$/;
const _subSpotSuffixRe = /(?:酒馆|旅店|旅馆|客栈|公会|行会|店铺|商铺|商街|商业街|街区|城区|上城区|下城区|铁匠铺|铁匠街|药铺|药剂铺|武器铺|防具铺|裁缝铺|面包房|书店|杂货铺|工坊|茶馆|酒楼|饭庄|餐馆|食堂|马厩|大巴扎|巴扎|市政厅|城主府|领主府|领主宅|议会厅|图书馆|房间|卧室|客房|大厅|大堂|后院|庭院|走廊|车厢|营地|帐篷|路口|岔口|缓坡|坡道|小径|山路|土路|码头|港口|广场|广场前|广场边|街道|长街|主街|小巷|街角|巷口|集市|市集|市场|夜市|城门|镇口|村口|门口|门口处|门前|后门|正门|侧门|岗哨|哨卡|林务所|驿站|神殿|教堂|仓库|地窖|地下室|阁楼|一楼|一层|二楼|三楼|边段|边缘|入口|出口|附近|内部|外侧|内侧|水井|井边|井旁|桥头|树下|屋前|河畔|溪边|山脚|崖边|空地|前厅|后厨|柜台|吧台|镇心|镇东|镇西|镇南|镇北|城东|城西|城南|城北|村东|村西|村南|村北)$/;
const _settlementSuffixRe = /(?:城|城邦|镇|村|堡|港|庄|屯|寨|乡|坊|岛|谷|林|林带|林带东段|林带西段|林带南段|林带北段|山脉|峡谷|遗迹|废墟|要塞|关隘)$/;
const _townLabelRe = /(?:城镇|城邦|巨型城邦|首都|村|聚落|营地|要塞|港口|据点)/;
const _regionLabelRe = /(?:行省|帝国|王国|公国|联邦|大区|区域|海域|大陆)/;
const _quietSpaceRe = /(?:雪下小屋|向日葵之居|神国|神域|虚海|系统空间|梦境空间|精神世界|异空间|秘境空间)$/;

const _geoById = Object.create(null);
const _geoByKey = Object.create(null);
const _geoParentRefs = new Set();
const _nonGeoKeys = new Set();
if (Array.isArray(_geoData.places)) {
  // 第一遍：收集非地理点、ID、父级引用与精确 name（确保精确 name 永不被其他节点 keywords 遮蔽）
  for (const p of _geoData.places) {
    if (!p || typeof p !== 'object') continue;
    if (p.is_geographic === false) {
      for (const c of [p.name, ...(Array.isArray(p.keywords) ? p.keywords : [])]) {
        const nk = _normalizeGeoText(c);
        if (nk) _nonGeoKeys.add(nk);
      }
      continue;
    }
    if (_isContinentRoot(p)) continue;
    const pid = _txt(p.id || p.key || p.name).trim();
    if (pid && !_unsafeKeys.has(pid)) _geoById[pid] = p;
    const pref = _txt(p.parent || p.parentId || p.region).trim();
    if (pref && !_isContinentRoot(null, pref)) {
      _geoParentRefs.add(pref);
      _geoParentRefs.add(_normalizeGeoText(pref));
    }
    const nameKey = _normalizeGeoText(p.name);
    if (nameKey && !_unsafeKeys.has(nameKey) && !_geoByKey[nameKey]) _geoByKey[nameKey] = p;
  }
  // 第二遍：仅向空位补注册 keywords
  for (const p of _geoData.places) {
    if (!p || typeof p !== 'object' || p.is_geographic === false || _isContinentRoot(p)) continue;
    if (!Array.isArray(p.keywords)) continue;
    for (const kw of p.keywords) {
      const nk = _normalizeGeoText(kw);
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

const _isGeoContainerNode = (place, hitId, hitName, normHitName, ancestors) => {
  const labels = Array.isArray(place.labels) ? place.labels.map((x) => _txt(x).trim()).filter(Boolean) : [];
  if (labels.some((l) => _townLabelRe.test(l))) return false;
  if (labels.some((l) => _regionLabelRe.test(l))) return true;
  if (_regionSuffixRe.test(hitName)) return true;
  // 含子节点的城镇/城邦（如白石镇下挂修道院、风信子城下挂湖泊）与无父级独立城邦均不视作纯大区容器
  if (_settlementSuffixRe.test(hitName)) return false;
  const hasChildren = (!!hitId && _geoParentRefs.has(hitId)) || _geoParentRefs.has(normHitName);
  return hasChildren;
};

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
      isRegionOnly: false,
      isQuietSpace: false,
    };
  }
  const segs = _splitLocationPath(raw);
  const normSegs = segs.map(_normalizeGeoText).filter(Boolean);
  if (!segs.length) {
    return {
      raw,
      region: '',
      landmark: '',
      canonical: '',
      normRegion: '',
      normRegions: [],
      normLandmark: '',
      normSegs: [],
      isRegionOnly: false,
      isQuietSpace: false,
    };
  }
  const isQuietSpace = segs.some((seg, i) => _quietSpaceRe.test(seg) || _nonGeoKeys.has(normSegs[i]));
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
    const isContainerNode = _isGeoContainerNode(hit, hitId, hitName, normHitName, ancestors);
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

    // 命中具体聚落或道路/地貌节点：最贴近的直属父大区作为 region
    region = ancestors[0] || '';
    for (const a of ancestors) ancestorList.push(a);
    // 仅广域道路/地貌节点允许向尾部下钻更细地标；具体城镇/聚落一律锁定城镇名（防主城 4~8 层街区/建筑路径被切碎）
    const canDrillDown = _corridorOrWildRe.test(hitName) && tailSegs.some((s) => !_subSpotSuffixRe.test(s));
    if (!canDrillDown) {
      landmark = hitName;
    } else {
      fallbackSegs = tailSegs;
    }
    break;
  }

  // 2) 无图谱命中或道路下钻时的单循环启发式剥离降级（绝不覆盖图谱已查出的 region，且支持多级子点与无省名 2 段城-店）
  if (!landmark) {
    const f = fallbackSegs;
    if (f.length === 1) {
      landmark = f[0];
      if (!region && _regionSuffixRe.test(f[0])) {
        region = f[0];
        isRegionOnly = true;
      }
    } else {
      let endIdx = f.length - 1;
      while (endIdx > 0) {
        const curSeg = f[endIdx];
        const prevSeg = f[endIdx - 1];
        // 前一段是行政大区（如 帝国-红丘省-北境驿站）时停止剥离，防止把行省当成地标
        if (_regionSuffixRe.test(prevSeg)) break;
        const shouldStrip = _subSpotSuffixRe.test(curSeg)
          || (_settlementSuffixRe.test(prevSeg) && !_settlementSuffixRe.test(curSeg));
        if (!shouldStrip) break;
        endIdx -= 1;
      }
      landmark = f[endIdx];
      if (!region && endIdx > 0) {
        // 优先取距离地标最近的行政大区段；若没有则取首段（前提不是被剥光后的纯聚落）
        let bestRegion = '';
        for (let r = endIdx - 1; r >= 0; r -= 1) {
          if (_regionSuffixRe.test(f[r])) {
            bestRegion = f[r];
            break;
          }
        }
        region = bestRegion || f[0];
        // 把更外层行政大区一并纳入祖先链，兼容同国不同写法
        for (let r = endIdx - 1; r >= 0; r -= 1) {
          if (_regionSuffixRe.test(f[r]) && f[r] !== region) ancestorList.push(f[r]);
        }
      }
    }
  }

  if (!region && segs.length >= 2) {
    for (let r = segs.length - 2; r >= 0; r -= 1) {
      if (_regionSuffixRe.test(segs[r]) && _normalizeGeoText(segs[r]) !== _normalizeGeoText(landmark)) {
        region = segs[r];
        break;
      }
    }
  }

  const normLandmark = _normalizeGeoText(landmark);
  const regionSet = new Set();
  const normRegion = _normalizeGeoText(region);
  if (normRegion && normRegion !== normLandmark) regionSet.add(normRegion);
  for (const a of ancestorList) {
    const na = _normalizeGeoText(a);
    if (na && na !== normLandmark) regionSet.add(na);
  }
  const normRegions = Array.from(regionSet);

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
    isRegionOnly,
    isQuietSpace,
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
  if (a.isQuietSpace || b.isQuietSpace) return false;
  if (a.normRegion && b.normRegion && !_isSameRegion(a, b)) return false;
  return a.normLandmark === b.normLandmark;
};

const _world = _obj(_sd['世界']);
const _currentDay = _normalizeDay(_world['时间']);
const _worldLoc = _txt(_world['地点']).trim();

const _pairPrevLoc = _floorPair.previous ? _txt(_obj(_floorPair.previous['世界'])['地点']).trim() : '';
const _prevDayRaw = _floorPair.previous ? _normalizeDay(_obj(_floorPair.previous['世界'])['时间']) : '';
const _prevDay = (_prevDayRaw && (!_currentDay || (_diffDays(_prevDayRaw, _currentDay) ?? 0) >= 0)) ? _prevDayRaw : '';

const _currentLocInfo = _parsePlace(_worldLoc);
const _prevLocInfo = _parsePlace(_pairPrevLoc);
const _stripParenGeo = (raw) => _normalizeGeoText(_txt(raw).replace(/[（(][^（）()]*[）)]/g, ''));
const _rawLocChanged = !!(
  _prevLocInfo.normLandmark
  && _currentLocInfo.normLandmark
  && _stripParenGeo(_pairPrevLoc) !== _stripParenGeo(_worldLoc)
);
const _justLeftCity = !!(
  !_isContinueGen
  && !_isBlockedGenType
  && _isUserTriggeredTurn
  && _prevLocInfo.normLandmark
  && !_prevLocInfo.isRegionOnly
  && !_prevLocInfo.isQuietSpace
  && _currentLocInfo.normLandmark
  && !_currentLocInfo.isQuietSpace
  && !_isSameLandmark(_prevLocInfo, _currentLocInfo)
);
const _justLeftSubSpot = !!(
  !_isContinueGen
  && !_isBlockedGenType
  && _isUserTriggeredTurn
  && _prevLocInfo.normLandmark
  && !_prevLocInfo.isRegionOnly
  && !_prevLocInfo.isQuietSpace
  && _currentLocInfo.normLandmark
  && !_currentLocInfo.isRegionOnly
  && !_currentLocInfo.isQuietSpace
  && _isSameLandmark(_prevLocInfo, _currentLocInfo)
  && _rawLocChanged
);
const _justLeftLandmark = _justLeftCity || _justLeftSubSpot;
// 仅对无歧义纯私密起居/谈心房间软延后外部事件显现/续写（绝不含书房/地窖/地下室/阁楼/马车等探案潜行场景；排除“汤池镇”等聚落/行政名防误杀）
const _privateLivingRoomRe = /客房|卧室|寝室|卧房|浴室|浴池|汤池|床榻|睡房|包厢|雅间/;
const _privateRoomExcludeAdminRe = /(?:省|州|郡|领|国|城|镇|村|乡|县|港|市|街|路|道|区|广场|驿站|门外|走廊|大厅|大堂)$|原客房/;
const _inPrivateLivingRoom = (() => {
  if (!_worldLoc) return false;
  const tailSeg = _txt(_worldLoc).split(/[-－—>＞/／,，、;；\n]+/).map((s) => s.trim()).filter(Boolean).pop() || '';
  if (!tailSeg) return false;
  const baseTail = tailSeg.replace(/[（(][^（）()]*[）)]/g, '').trim();
  if (baseTail && _privateLivingRoomRe.test(baseTail) && !_privateRoomExcludeAdminRe.test(baseTail)) return true;
  const parenMatches = tailSeg.match(/[（(]([^（）()]+)[）)]/g) || [];
  for (const pm of parenMatches) {
    const inner = pm.slice(1, -1).trim();
    if (inner && _privateLivingRoomRe.test(inner) && !_privateRoomExcludeAdminRe.test(inner)) return true;
  }
  return false;
})();

// 同地标原地单轮日历跳天数（用于捕捉“同城惹完事原地睡几天”场景）
const _sameLocJumpDays = (
  !_justLeftCity
  && _prevDay
  && _currentDay
  && _prevLocInfo.normLandmark
  && _isSameLandmark(_prevLocInfo, _currentLocInfo)
) ? (_diffDays(_prevDay, _currentDay) ?? 0) : 0;

// 仅在跨城离地标当轮提取结构化公开摘录（同城子地点离场紧邻前两楼已在聊天记录中，不再末尾重复灌入原文诱发正文重播）
const _prevLocSnippet = (() => {
  if (!_justLeftCity || _floorPair.prevId < 0) return '';
  const prevMsg = _chatList[_floorPair.prevId];
  let aiPart = '';
  let userPart = '';
  if (prevMsg && prevMsg.is_user) {
    userPart = !prevMsg.is_system ? _extractPublicSnippet(prevMsg.mes, 100) : '';
    for (let id = _floorPair.prevId - 1; id >= Math.max(0, _floorPair.prevId - 6); id -= 1) {
      if (_isAssistantMsg(_chatList[id])) {
        aiPart = _extractPublicSnippet(_chatList[id].mes, 220, true);
        break;
      }
    }
  } else {
    aiPart = prevMsg && !prevMsg.is_system ? _extractPublicSnippet(prevMsg.mes, 220, true) : '';
    const scanEnd = _floorPair.currentId > _floorPair.prevId ? _floorPair.currentId : _chatList.length;
    for (let id = _floorPair.prevId + 1; id < scanEnd && id <= _floorPair.prevId + 4; id += 1) {
      const m = _chatList[id];
      if (!m || m.is_system) continue;
      if (m.is_user) {
        userPart = _extractPublicSnippet(m.mes, 100);
        break;
      }
    }
  }
  let transPart = '';
  if (
    _floorPair.currentId >= 0
    && _floorPair.currentId !== _floorPair.prevId
    && _isAssistantMsg(_chatList[_floorPair.currentId])
  ) {
    transPart = _extractPublicSnippet(_chatList[_floorPair.currentId].mes, 100, true);
  }
  const chunks = [];
  if (aiPart) chunks.push(`[离开前] ${aiPart}`);
  if (userPart) chunks.push(`[<user>动向] ${userPart}`);
  if (transPart) chunks.push(`[移动后] ${transPart}`);
  return chunks.join(' / ');
})();

// 同城同日并案专用极简 1 行锚点（100+60 字），防止 12 万字重型上下文下遗忘刚离开的升级现场，绝不向普通同城离场倒灌长摘录
const _mergeSnippet = (() => {
  if (!_justLeftSubSpot || _floorPair.prevId < 0) return '';
  const prevMsg = _chatList[_floorPair.prevId];
  let aiPart = '';
  let userPart = '';
  if (prevMsg && prevMsg.is_user) {
    userPart = !prevMsg.is_system ? _extractPublicSnippet(prevMsg.mes, 60) : '';
    for (let id = _floorPair.prevId - 1; id >= Math.max(0, _floorPair.prevId - 6); id -= 1) {
      if (_isAssistantMsg(_chatList[id])) {
        aiPart = _extractPublicSnippet(_chatList[id].mes, 100, true);
        break;
      }
    }
  } else {
    aiPart = prevMsg && !prevMsg.is_system ? _extractPublicSnippet(prevMsg.mes, 100, true) : '';
    const scanEnd = _floorPair.currentId > _floorPair.prevId ? _floorPair.currentId : _chatList.length;
    for (let id = _floorPair.prevId + 1; id < scanEnd && id <= _floorPair.prevId + 4; id += 1) {
      const m = _chatList[id];
      if (!m || m.is_system) continue;
      if (m.is_user) {
        userPart = _extractPublicSnippet(m.mes, 60);
        break;
      }
    }
  }
  const chunks = [];
  if (aiPart) chunks.push(`[离开前] ${aiPart}`);
  if (userPart) chunks.push(`[<user>动向] ${userPart}`);
  return chunks.join(' / ');
})();

const _evRoot = _obj(_sd['事件']);
const _mainEventActive = _evRoot['开启'] === true && _evRoot['结束'] !== true;

// 战斗态识别（对齐原卡战斗协议含 {战意判定}，剔除战后 {资源总结} 防结算误锁）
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

const _combatPanelTokens = ['{战前资源推演}', '{战况总览}', '{行动顺序}', '{战术动作}', '{攻击行动}', '{战意判定}'];
const _priorVisibleAi = (() => {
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
const _lastPriorAiPublicText = _priorVisibleAi.length
  ? _extractPublicSnippet(_priorVisibleAi[_priorVisibleAi.length - 1].mes, 400, true)
  : '';

const _inCombat = (() => {
  const playerObj = _obj(_sd['主角']);
  if (_hasPartnerCombatStatus || _hasCombatStatusEffect(playerObj['状态效果'])) return true;
  if (!_lastPriorAiCombatText) return false;
  const startIdx = _lastIndexOfAny(_lastPriorAiCombatText, _combatPanelTokens);
  const endIdx = _lastPriorAiCombatText.lastIndexOf('{战斗结算}');
  return startIdx !== -1 && startIdx > endIdx;
})();
