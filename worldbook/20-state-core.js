// === 20-state-core.js：3 态地标事件状态机、三档节奏、单城双槽分类互斥、100 条历史沉淀与双层语义抓回 ===
const _hasOwn = (o, k) => !!(o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k));

const _hasRootProp = _hasOwn(_evRoot, '事件助手');
const _rawRoot = _evRoot['事件助手'];
const _hasRoot = !!(_rawRoot && typeof _rawRoot === 'object' && !Array.isArray(_rawRoot));
const _eaRoot = _hasRoot ? _rawRoot : {};

const _hasActiveProp = _hasOwn(_eaRoot, '活跃');
const _rawActive = _eaRoot['活跃'];
const _hasActiveObj = !!(_rawActive && typeof _rawActive === 'object' && !Array.isArray(_rawActive));
const _activeObj = _hasActiveObj ? _rawActive : {};

const _hasCooldownProp = _hasOwn(_eaRoot, '冷却');
const _rawCooldown = _eaRoot['冷却'];
const _hasCooldownObj = !!(_rawCooldown && typeof _rawCooldown === 'object' && !Array.isArray(_rawCooldown));
const _cooldownObj = _hasCooldownObj ? _rawCooldown : {};

const _hasArchiveProp = _hasOwn(_eaRoot, '历史');
const _rawArchive = _eaRoot['历史'];
const _hasArchiveArr = Array.isArray(_rawArchive);
const _archiveArr = _hasArchiveArr ? _rawArchive : [];

const _needInitRoot = !_hasRoot;
const _needInitActive = _hasRoot && !_hasActiveObj;
const _rootInitOp = _hasRootProp ? 'replace' : 'insert';
const _activeInitOp = _hasActiveProp ? 'replace' : 'insert';
const _cooldownInitOp = _hasCooldownProp ? 'replace' : 'insert';
const _archiveInitOp = _hasArchiveProp ? 'replace' : 'insert';

// 容错归一化：兼容旧存档与模型偶发近义词，杜绝「收尾→萌芽」死循环与自创分类穿透去重
const _normState = (raw) => {
  const s = _txt(raw).trim();
  if (s === '余波' || s === '发展' || s === '萌芽') return s;
  if (/余波|收尾|完结|结案|落定|平息|结束|余韵/.test(s)) return '余波';
  if (/发展|显化|爆发|发酵|扩散|显现|进行/.test(s)) return '发展';
  return '萌芽';
};
const _normTempo = (raw) => {
  const s = _txt(raw).trim();
  if (s === '快' || s === '慢' || s === '中') return s;
  if (/[急速快短]/.test(s)) return '快';
  if (/[缓慢长久]/.test(s)) return '慢';
  return '中';
};
const _normTag = (raw) => {
  const s = _txt(raw).trim();
  if (!s) return '';
  if (_cfg.tags.includes(s)) return s;
  if (/治安|犯罪|盗|窃|偷|警|巡|案|匪|袭|捕|狱|纠/.test(s)) return '治安';
  if (/商贸|经济|商|货|价|贸|税|运|市|摊|船/.test(s)) return '商贸';
  if (/日常|民生|生计|农|粮|疫|水|桥|路|修|灾|民|居/.test(s)) return '日常';
  if (/势力|派系|政|法|令|领主|教会|公会|帮|军|贵族/.test(s)) return '势力';
  if (/异象|魔|灵|遗迹|怪|异|秘|光|雾|诅咒|脉/.test(s)) return '异象';
  return '';
};
const _stateRank = (s) => (s === '余波' ? 3 : (s === '发展' ? 2 : 1));
const _cmpElapsedDesc = (a, b) => {
  const ae = a.elapsedDays === null ? -Infinity : a.elapsedDays;
  const be = b.elapsedDays === null ? -Infinity : b.elapsedDays;
  if (ae === be) return 0;
  return be > ae ? 1 : -1;
};
const _isBoolTrue = (v) => v === true || _txt(v).trim().toLowerCase() === 'true';
const _wildValleyExcludeRe = /(?:河谷|山谷|高地|盆地|丘陵|半岛)$/;
const _isPlaceContainedIn = (targetPlace, containerLoc) => !!(
  targetPlace
  && containerLoc
  && !containerLoc.isRegionOnly
  && !containerLoc.isQuietSpace
  && !targetPlace.isRegionOnly
  && !targetPlace.isQuietSpace
  && targetPlace.normLandmark.length >= 2
  && !_subSpotSuffixRe.test(targetPlace.landmark)
  && !_regionSuffixRe.test(targetPlace.landmark)
  && !_corridorOrWildRe.test(targetPlace.landmark)
  && !_wildValleyExcludeRe.test(targetPlace.landmark)
  && (!targetPlace.normRegion || !containerLoc.normRegion || _isSameRegion(targetPlace, containerLoc))
  && Array.isArray(containerLoc.tailNormSegs)
  && containerLoc.tailNormSegs.includes(targetPlace.normLandmark)
);

// 1) 解析活跃条目（仅认标准新键；萌芽态及缺省已显现统一视作 true 防反刍与演化死锁）
const _activeEntries = [];
const _dirtyActiveKeys = [];
const _usedActiveKeys = new Set();
for (const [rawKey, rawVal] of Object.entries(_activeObj)) {
  if (!rawKey || _unsafeKeys.has(rawKey)) continue;
  _usedActiveKeys.add(rawKey);
  if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) {
    _dirtyActiveKeys.push(rawKey);
    continue;
  }
  const landmark = _txt(rawVal['地标']).trim();
  const arc = _clip(rawVal['主题'], 40);
  const status = _clip(rawVal['现状'], 240);
  const hasTrendKey = _hasOwn(rawVal, '动向');
  const trend = hasTrendKey ? _clip(rawVal['动向'], 80) : '';
  const placeInfo = _parsePlace(landmark);
  if (!placeInfo.normLandmark || placeInfo.isRegionOnly || placeInfo.isQuietSpace || (!arc && !status)) {
    _dirtyActiveKeys.push(rawKey);
    continue;
  }
  const state = _normState(_txt(rawVal['状态']).trim());
  const tempo = _normTempo(_txt(rawVal['节奏']).trim());
  const tempoCfg = _cfg.tempoMap[tempo];
  const rawTagText = _txt(rawVal['类别']).trim();
  const tag = _normTag(rawTagText);
  const rawLastDay = _txt(rawVal['上次推进日']).trim();
  const lastDay = _normalizeDay(rawLastDay);
  const elapsedDays = lastDay && _currentDay ? _diffDays(lastDay, _currentDay) : null;
  const missingLastDay = !rawLastDay;
  const dateReversed = elapsedDays !== null && elapsedDays < 0;
  const dateCorrupt = !!_currentDay && !missingLastDay && elapsedDays === null;
  const hasRevealedKey = _hasOwn(rawVal, '已显现');
  const revealed = state === '萌芽' ? true : (hasRevealedKey ? _isBoolTrue(rawVal['已显现']) : false);
  const isLocal = _isSameLandmark(placeInfo, _currentLocInfo) || _isPlaceContainedIn(placeInfo, _currentLocInfo);
  const isSameRegionOffstage = !isLocal && _isSameRegion(placeInfo, _currentLocInfo);
  const isStale = !dateReversed && elapsedDays !== null && elapsedDays >= tempoCfg.staleExpireDays;
  const isOffstageAftermathDue = !isLocal && state === '余波' && !dateReversed && (
    dateCorrupt || (elapsedDays !== null && elapsedDays >= tempoCfg.aftermathArchiveDays)
  );
  _activeEntries.push({
    rawKey,
    landmark: placeInfo.canonical || landmark,
    placeInfo,
    state,
    tempo,
    tempoCfg,
    tag,
    rawTagText,
    arc,
    status,
    hasTrendKey,
    trend,
    lastDay,
    elapsedDays,
    missingLastDay,
    dateReversed,
    dateCorrupt,
    revealed,
    isLocal,
    isSameRegionOffstage,
    isStale,
    isOffstageAftermathDue,
    hasRevealedKey,
    hasArcKey: _hasOwn(rawVal, '主题'),
    hasStateKey: _hasOwn(rawVal, '状态'),
    hasStatusKey: _hasOwn(rawVal, '现状'),
    hasLastDayKey: _hasOwn(rawVal, '上次推进日'),
  });
}

// 2) 解析冷却容器（非法月日、跨纪元或过期冷却统一清理，绝不永久锁城）
const _activeCooldownPlaces = [];
let _cooldownCleanList = [];
for (const [rawKey, rawVal] of Object.entries(_cooldownObj)) {
  if (!rawKey || _unsafeKeys.has(rawKey)) continue;
  const day = _normalizeDay(
    typeof rawVal === 'object' && rawVal
      ? _txt(rawVal['日期']).trim()
      : rawVal,
  );
  if (!day) {
    _cooldownCleanList.push(rawKey);
    continue;
  }
  const elapsed = _currentDay ? _diffDays(day, _currentDay) : null;
  if (_currentDay && (elapsed === null || elapsed >= _cfg.cooldownDays || elapsed < 0)) {
    _cooldownCleanList.push(rawKey);
  } else {
    _activeCooldownPlaces.push(_parsePlace(rawKey));
  }
}
const _isOnCooldown = (placeInfo) => _activeCooldownPlaces.some((p) => _isSameLandmark(p, placeInfo));

// 3) 解析历史沉淀列表（上限 100 条；记录脏元素裁剪索引）
const _archiveEntries = [];
const _archiveDirtyIndices = [];
const _archiveDedupSet = new Set();
for (let idx = 0; idx < _archiveArr.length; idx += 1) {
  const item = _archiveArr[idx];
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    _archiveDirtyIndices.push(idx);
    continue;
  }
  const landmark = _txt(item['地标']).trim();
  const summary = _clip(item['摘要'], 120);
  if (!landmark || !summary) {
    _archiveDirtyIndices.push(idx);
    continue;
  }
  const placeInfo = _parsePlace(landmark);
  const day = _normalizeDay(item['日期']);
  const elapsedDays = day && _currentDay ? _diffDays(day, _currentDay) : null;
  _archiveDedupSet.add(`${placeInfo.normLandmark}|${summary}`);
  _archiveEntries.push({
    idx,
    landmark: placeInfo.canonical || landmark,
    placeInfo,
    summary,
    day,
    elapsedDays,
    unseen: _isBoolTrue(item['未目击']),
  });
}

// 实体词根提取（按原始连续词分组去重计分，单次词组至多计 1 分，避免 4 字词叠刷 4 分与日常泛词击穿 +0 Token）
const _stopTokens = new Set([
  '地方', '区域', '附近', '周边', '这里', '那里', '事情', '情况', '问题', '目前',
  '现在', '已经', '之前', '之后', '以前', '后来', '没有', '还是', '不过', '以及',
  '当地', '一个', '一些', '继续', '保持', '平静', '如常', '暂时', '发现',
  '酒馆', '旅店', '旅馆', '客栈', '商铺', '商街', '集市', '市集', '市场', '城门',
  '街道', '广场', '码头', '港口', '卫兵', '守卫', '巡逻', '盘查', '商队', '马车',
  '老板', '掌柜', '伙计', '居民', '百姓', '人们', '路人', '客人', '大家', '恢复',
  '重新', '正常', '通行', '开张', '平息', '稳定', '结束', '处理', '解决', '开始',
  '渐渐', '许多', '夜里', '清晨', '傍晚', '今天', '明天', '昨天', '离开', '抵达',
  '镇上', '城里', '村里', '外面', '里头', '东西', '消息', '听说', '最近', '如今',
]);
const _extractTokenGroups = (raw) => {
  const text = _txt(raw);
  if (!text) return [];
  const tokens = text.match(/[\u4e00-\u9fa5]{2,}|[a-zA-Z0-9]{3,}/g) || [];
  const groups = [];
  const seenGroup = new Set();
  for (const tok of tokens) {
    const clean = tok.toLowerCase();
    if (clean.length < _cfg.minEntityGramLen || _stopTokens.has(clean)) continue;
    if (seenGroup.has(clean)) continue;
    seenGroup.add(clean);
    if (/^[a-z0-9]+$/.test(clean) || clean.length === 2) {
      groups.push([clean]);
      continue;
    }
    const grams = new Set();
    if (clean.length <= 4) grams.add(clean);
    for (let i = 0; i <= clean.length - 2; i += 1) {
      const bi = clean.slice(i, i + 2);
      if (!_stopTokens.has(bi)) grams.add(bi);
    }
    if (grams.size > 0) groups.push(Array.from(grams));
  }
  return groups;
};
const _countGroupHits = (textLower, groups) => {
  if (!textLower || !groups.length) return 0;
  let hits = 0;
  for (const g of groups) {
    if (g.some((sub) => textLower.includes(sub))) hits += 1;
  }
  return hits;
};
// 主题精准命中：短中文主题直接包含；中文长主题须命中 >=2 个不重叠非停用词锚点；英文主题按词边界匹配防子串误撞
const _isArcStrongHit = (textLower, rawArc) => {
  const arc = _txt(rawArc).trim().toLowerCase();
  if (!textLower || arc.length < _cfg.minEntityGramLen) return false;
  const hasCjk = /[\u4e00-\u9fa5]/.test(arc);
  if (!hasCjk) {
    const enTokens = arc.match(/[a-z0-9]{3,}/g) || [];
    for (const tok of enTokens) {
      const re = new RegExp(`(?:^|[^a-z0-9])${tok}(?:$|[^a-z0-9])`);
      if (re.test(textLower)) return true;
    }
    return false;
  }
  if (!_stopTokens.has(arc) && textLower.includes(arc)) return true;
  const hitStarts = [];
  for (let i = 0; i <= arc.length - 2; i += 1) {
    const bi = arc.slice(i, i + 2);
    if (!/^[\u4e00-\u9fa5]{2}$/.test(bi) || _stopTokens.has(bi)) continue;
    if (textLower.includes(bi)) {
      if (hitStarts.some((prev) => i - prev >= 2)) return true;
      hitStarts.push(i);
    }
  }
  return false;
};

const _buildDecayHint = (elapsedDays) => {
  if (elapsedDays !== null && elapsedDays < _cfg.recallRecentDays) {
    return '近期刚结束，当地不少人还有印象，被问起时可以自然说出结果';
  }
  if (elapsedDays === null || elapsedDays <= _cfg.recallMidDays) {
    return '热度已经过去，临时措施早就撤销了，外地人和旅客大多不知道或已经忘了，只有本地常住居民、相关行业的人或当事人被问起时才会提起当时的结果';
  }
  return '已经过去很久，是时间冲淡后的自然遗忘，不是故意隐瞒；绝大多数人没有印象，只有极少数亲眼见过的人被明确问起时才会零星提起，环境里最多只剩没人在意的旧痕迹';
};

const _buildUnfreezeHint = (elapsedDays) => {
  if (elapsedDays !== null && elapsedDays <= 20) {
    return '刚过去不久，新情况和善后留下的痕迹依然明显';
  }
  if (elapsedDays === null || elapsedDays <= 90) {
    return '已过去一段时间，临时措施大多已撤除或转为常态，只剩逐渐陈旧的痕迹与新的本地秩序';
  }
  return '已过去很久，当时的痕迹大多已自然消退、被掩盖或被新事物取代，不要强行引出新冲突';
};

// 移除裸问号 [?？]，仅保留明确回顾/追问/怀旧语义词，防止日常问价问路误捞历史
const _recallIntentRe = /之前|上次|以前|先前|早先|早年|当年|当初|那次|那个|那件|那桩|那条|那处|历史|过往|往事|旧事|后来|怎么样|怎样|怎么了|结果|收场|处理完|解决了吗|还记得|记得吗|回忆|想起|记起|听说|打听|问起|提到|提起|如今|现在如何/;

// 4) 仅在非战斗、非阻塞生成类型且非上游礼让期运行状态机决策
const _retireList = [];
const _archiveAddList = [];
const _cooldownAddList = [];
const _dateRepairList = [];
const _localRevealList = [];
const _conditionalRevealList = [];
const _localSyncList = [];
let _localEvolveItem = null;
let _regionEvolveItem = null;
let _captureCandidate = null;
let _mergeCandidate = null;
let _stayScanCandidate = null;
let _unfreezeArchiveItem = null;
const _archiveRemoveIndices = [];
const _matchedArchiveList = [];

const _canRun = !_inCombat && !_upstreamYield && !_isBlockedGenType;

if (_canRun) {
  const tempRetained = [];
  const retainedEntries = [];
  const cooldownSeen = new Set();

  const _buildArchiveSummary = (entry, isStaleDevelop) => {
    const arc = _txt(entry.arc).trim();
    const status = _txt(entry.status).trim();
    const tail = isStaleDevelop ? '（时间推移后已自然平息）' : '';
    const maxBody = tail ? Math.max(20, 120 - Array.from(tail).length) : 120;
    if (!status) return `${_clip(arc, maxBody)}${tail}`;
    if (!arc) return `${_clip(status, maxBody)}${tail}`;
    const head = Array.from(arc).slice(0, 4).join('');
    const merged = status.includes(head) ? status : `${arc}：${status}`;
    return `${_clip(merged, maxBody)}${tail}`;
  };
  const _pushArchive = (entry, isStaleDevelop = false) => {
    const summary = _buildArchiveSummary(entry, isStaleDevelop);
    if (!summary) return;
    const dedupKey = `${entry.placeInfo.normLandmark}|${summary}`;
    if (_archiveDedupSet.has(dedupKey)) return;
    _archiveDedupSet.add(dedupKey);
    _archiveAddList.push({
      rawKey: entry.rawKey,
      landmark: entry.landmark,
      summary,
      unseen: isStaleDevelop || !entry.revealed,
    });
  };

  // 4.1 清理脏键与常规退池（正常结案、离地余波满 7/15/30 天直接转入历史冷冻室腾槽、或超期翻篇；当地未显现的发展/余波项豁免当轮超期给 1 轮显现机会）
  for (const dk of _dirtyActiveKeys) {
    _retireList.push({ rawKey: dk, reason: 'dirty' });
  }
  for (const e of _activeEntries) {
    const normalClose = e.state === '余波' && e.revealed === true;
    const exemptLocalStale = e.isLocal && !e.revealed && (e.state === '发展' || e.state === '余波');
    const offstageAftermathDue = e.isOffstageAftermathDue;
    if (normalClose || offstageAftermathDue || (e.isStale && !exemptLocalStale)) {
      _retireList.push({
        rawKey: e.rawKey,
        landmark: e.landmark,
        reason: normalClose ? 'closed' : (offstageAftermathDue ? 'aftermath' : 'stale'),
      });
      if (e.state === '余波') {
        _pushArchive(e, false);
      } else if (e.state === '发展' && e.isStale) {
        _pushArchive(e, true);
      }
      if (normalClose && e.landmark && !_unsafeKeys.has(e.landmark)) {
        const cdKey = `${e.placeInfo.normRegion || ''}|${e.placeInfo.normLandmark}`;
        if (!cooldownSeen.has(cdKey)) {
          cooldownSeen.add(cdKey);
          _cooldownAddList.push(e.landmark);
        }
      }
    } else {
      tempRetained.push(e);
    }
  }

  // 4.1b 同地标重复类去重与同地标超 2 槽兜底裁剪（不归档不写冷却）
  const dedupSorted = tempRetained.slice().sort((a, b) => (
    (_stateRank(b.state) - _stateRank(a.state))
    || _cmpElapsedDesc(a, b)
    || (a.rawKey < b.rawKey ? -1 : 1)
  ));
  for (const e of dedupSorted) {
    const sameLandItems = retainedEntries.filter((k) => _isSameLandmark(k.placeInfo, e.placeInfo));
    const dupTag = sameLandItems.some((k) => (
      (e.tag && k.tag === e.tag) || (!e.tag && e.rawTagText && k.rawTagText === e.rawTagText)
    ));
    if (dupTag || sameLandItems.length >= _cfg.maxPerLandmark) {
      _retireList.push({ rawKey: e.rawKey, landmark: e.landmark, reason: 'dup' });
    } else {
      retainedEntries.push(e);
    }
  }

  // 防止同轮对同一冷却键先 replace 后 remove 抹除新写入的 4 天冷却
  if (_cooldownAddList.length > 0 && _cooldownCleanList.length > 0) {
    const addKeySet = new Set(_cooldownAddList);
    _cooldownCleanList = _cooldownCleanList.filter((k) => !addKeySet.has(k));
  }
  // 计算历史裁剪索引：优先移除脏元素（倒序安全删除），不足再补删 /0
  if (_archiveAddList.length > 0) {
    const trimNeed = Math.max(0, _archiveArr.length + _archiveAddList.length - _cfg.maxArchive);
    if (trimNeed > 0) {
      const dirtyDesc = _archiveDirtyIndices.slice().sort((a, b) => b - a);
      for (let i = 0; i < dirtyDesc.length && _archiveRemoveIndices.length < trimNeed; i += 1) {
        _archiveRemoveIndices.push(dirtyDesc[i]);
      }
      while (_archiveRemoveIndices.length < trimNeed) {
        _archiveRemoveIndices.push(0);
      }
    }
  }

  // 4.2 留存条目：缺日期只补锚点不跳态；本城既有未显现重返目击、主动介入被动同步、以及按需懒加载到期续写（仅本城或同省邻镇）
  const lastUserLower = _lastUserText.toLowerCase();
  const lastAiLower = _lastPriorAiPublicText.toLowerCase();
  const hasValidPublicTown = !!(
    _currentLocInfo.normLandmark
    && !_currentLocInfo.isRegionOnly
    && !_currentLocInfo.isQuietSpace
  );

  for (const e of retainedEntries) {
    if (e.missingLastDay && _currentDay) {
      _dateRepairList.push(e);
    }
  }

  // 本城未显现的既有变化（如先在邻镇听过风声推至发展/余波，尚未满下一周期便重返本城）：在非私密起居房时优先直接显现
  const localUnrevealed = _inPrivateLivingRoom
    ? []
    : retainedEntries.filter((e) => (
      e.isLocal
      && !e.revealed
      && e.state !== '萌芽'
      && !!(e.status || e.arc)
    ));
  let revealedNowItem = null;
  if (localUnrevealed.length > 0) {
    localUnrevealed.sort((a, b) => (
      (_stateRank(b.state) - _stateRank(a.state))
      || _cmpElapsedDesc(a, b)
      || (a.rawKey < b.rawKey ? -1 : 1)
    ));
    revealedNowItem = localUnrevealed[0];
    _localRevealList.push(revealedNowItem);
    _conditionalRevealList.push(revealedNowItem);
  }

  const localEvolveCandidates = [];
  const regionEvolveCandidates = [];
  for (const e of retainedEntries) {
    if (e.isLocal) {
      const canSync = e.revealed === true || e === revealedNowItem;
      const arcGroups = canSync ? _extractTokenGroups(e.arc) : [];
      const groups = canSync ? _extractTokenGroups(`${e.arc} ${e.status}`) : [];
      const arcHits = arcGroups.length > 0 ? _countGroupHits(lastUserLower, arcGroups) : 0;
      const userHits = groups.length > 0 ? _countGroupHits(lastUserLower, groups) : 0;
      const arcStrongHit = canSync && _isArcStrongHit(lastUserLower, e.arc);
      const hasValidArc = _txt(e.arc).trim().length >= _cfg.minEntityGramLen;
      const userMatched = e.state === '萌芽'
        ? (hasValidArc ? arcStrongHit : userHits >= 2)
        : (arcHits > 0 || userHits >= (groups.length >= 4 ? 2 : 1));
      const aiContinue = e.revealed === true
        && e.state !== '萌芽'
        && _isUserTriggeredTurn
        && groups.length >= 2
        && _countGroupHits(lastAiLower, groups) >= 2;
      if (canSync && (userMatched || aiContinue) && (e.state !== '余波' || e.revealed)) {
        _localSyncList.push(e);
      } else if (
        e.revealed === true
        && !e.missingLastDay
        && !e.dateReversed
        && (e.state === '萌芽' || e.state === '发展')
        && (e.dateCorrupt || (e.elapsedDays !== null && e.elapsedDays >= e.tempoCfg.advanceDays))
      ) {
        const cycleDays = e.tempoCfg.advanceDays;
        const effDays = e.dateCorrupt ? cycleDays : e.elapsedDays;
        localEvolveCandidates.push({
          ...e,
          cycleDays,
          effDays,
          jumpToAftermath: e.state === '萌芽' && !e.dateCorrupt && effDays >= Math.max(cycleDays * 3, 10),
          overdueRatio: effDays / cycleDays,
        });
      }
    } else if (
      hasValidPublicTown
      && e.isSameRegionOffstage
      && !e.missingLastDay
      && !e.dateReversed
      && (e.state === '萌芽' || e.state === '发展')
      && (e.dateCorrupt || (e.elapsedDays !== null && e.elapsedDays >= e.tempoCfg.advanceDays))
    ) {
      const cycleDays = e.tempoCfg.advanceDays;
      const effDays = e.dateCorrupt ? cycleDays : e.elapsedDays;
      regionEvolveCandidates.push({
        ...e,
        cycleDays,
        effDays,
        jumpToAftermath: e.state === '萌芽' && !e.dateCorrupt && effDays >= Math.max(cycleDays * 3, 10),
        overdueRatio: effDays / cycleDays,
      });
    }
  }

  const _cmpEvolve = (a, b) => {
    const ratioDiff = b.overdueRatio - a.overdueRatio;
    if (Math.abs(ratioDiff) > 1e-6) return ratioDiff;
    return (b.effDays - a.effDays) || (a.rawKey < b.rawKey ? -1 : 1);
  };
  localEvolveCandidates.sort(_cmpEvolve);
  regionEvolveCandidates.sort(_cmpEvolve);

  const _pickNextEventKey = () => {
    let nextNum = 1;
    while (_usedActiveKeys.has(`evt_${String(nextNum).padStart(2, '0')}`)) {
      nextNum += 1;
    }
    return `evt_${String(nextNum).padStart(2, '0')}`;
  };
  const _buildSlotMeta = (placeInfo) => {
    const existing = retainedEntries.filter((e) => _isSameLandmark(e.placeInfo, placeInfo));
    const otherActiveItems = retainedEntries
      .filter((e) => !_isSameLandmark(e.placeInfo, placeInfo))
      .sort((a, b) => (
        (_isSameRegion(b.placeInfo, placeInfo) ? 1 : 0) - (_isSameRegion(a.placeInfo, placeInfo) ? 1 : 0)
        || (a.rawKey < b.rawKey ? -1 : 1)
      ));
    const usedTags = Array.from(new Set(existing.map((e) => e.tag).filter(Boolean)));
    const allowedTags = _cfg.tags.filter((t) => !usedTags.includes(t));
    return { existing, otherActiveItems, usedTags, allowedTags };
  };

  // 4.3a 跨城离开捕获（唯一离城窗口，优先于非本城显现/邻镇续写，但绝不抢本城既有显现；同城单日限开 1 槽，当日已有萌芽项转并案检视）
  const prevMeta = _justLeftLandmark ? _buildSlotMeta(_prevLocInfo) : null;
  const prevClosingNow = _justLeftLandmark && _retireList.some((r) => {
    if ((r.reason !== 'closed' && r.reason !== 'aftermath') || !r.landmark) return false;
    const rp = _parsePlace(r.landmark);
    return _isSameLandmark(rp, _prevLocInfo) || _isPlaceContainedIn(rp, _prevLocInfo);
  });
  const _leaveBaseDay = _currentDay || _prevDay || '<当前世界日期>';
  const _sameDaySprout = (_justLeftLandmark && prevMeta && _currentDay)
    ? (prevMeta.existing.find((e) => (
      e.state === '萌芽'
      && !e.missingLastDay
      && !e.dateReversed
      && e.lastDay === _currentDay
    )) || null)
    : null;
  const _canCapturePrev = !!(
    _justLeftLandmark
    && !_sameDaySprout
    && retainedEntries.length < _cfg.maxActive
    && prevMeta.existing.length < _cfg.maxPerLandmark
    && prevMeta.allowedTags.length > 0
    && !_isOnCooldown(_prevLocInfo)
    && !prevClosingNow
  );
  if (_justLeftCity && _canCapturePrev) {
    _captureCandidate = {
      nextKey: _pickNextEventKey(),
      landmark: _prevLocInfo.canonical || _prevLocInfo.landmark,
      rawLandmark: _prevLocInfo.landmark,
      baseDay: _leaveBaseDay,
      existingItems: prevMeta.existing,
      otherActiveItems: prevMeta.otherActiveItems,
      usedTags: prevMeta.usedTags,
      allowedTags: prevMeta.allowedTags,
      isSubSpotLeave: false,
      fromRawLoc: '',
      toRawLoc: '',
    };
  } else if (_justLeftCity && _sameDaySprout && !prevClosingNow) {
    _mergeCandidate = {
      entry: _sameDaySprout,
      landmark: _prevLocInfo.canonical || _prevLocInfo.landmark,
      isSubSpotLeave: false,
      fromRawLoc: _clip(_pairPrevLoc, 40),
      toRawLoc: _clip(_worldLoc, 40),
    };
  }

  // 4.3b 按需懒加载当轮续写（单轮前台至多 1 条动态，避免喧宾夺主；纯私密起居房暂缓；优先本城，再同省邻镇；外省彻底屏蔽 0 Token）
  if (!_inPrivateLivingRoom && _localRevealList.length === 0 && !_captureCandidate && !_mergeCandidate && _retireList.length < 2) {
    if (localEvolveCandidates.length > 0) {
      const top = localEvolveCandidates[0];
      const nextState = (top.state === '发展' || top.jumpToAftermath) ? '余波' : '发展';
      _localEvolveItem = {
        ...top,
        nextState,
        isClosing: nextState === '余波',
      };
    } else if (regionEvolveCandidates.length > 0) {
      const top = regionEvolveCandidates[0];
      const nextState = (top.state === '发展' || top.jumpToAftermath) ? '余波' : '发展';
      _regionEvolveItem = {
        ...top,
        nextState,
        isClosing: nextState === '余波',
      };
    }
  }

  // 4.3c 历史物理痕迹重返解冻（排在 4.3d/4.3e 之前防镇内走动连续饿死；允许与跨城 4.3a 并行，与退池/数组增删/主动同步/既有显现/续写互斥保下标零错位）
  if (
    !_inPrivateLivingRoom
    && hasValidPublicTown
    && _retireList.length === 0
    && _archiveAddList.length === 0
    && _archiveRemoveIndices.length === 0
    && _localRevealList.length === 0
    && _localSyncList.length === 0
    && !_localEvolveItem
    && !_regionEvolveItem
    && _archiveEntries.length > 0
  ) {
    const unfreezePool = _archiveEntries.filter((a) => (
      a.unseen
      && (a.elapsedDays === null || a.elapsedDays >= 0)
      && (_isSameLandmark(a.placeInfo, _currentLocInfo) || _isPlaceContainedIn(a.placeInfo, _currentLocInfo))
    ));
    if (unfreezePool.length > 0) {
      unfreezePool.sort((a, b) => {
        const ae = a.elapsedDays === null ? Infinity : a.elapsedDays;
        const be = b.elapsedDays === null ? Infinity : b.elapsedDays;
        if (ae !== be) return ae - be;
        return b.idx - a.idx;
      });
      const picked = unfreezePool[0];
      _unfreezeArchiveItem = {
        ...picked,
        unfreezeHint: _buildUnfreezeHint(picked.elapsedDays),
      };
    }
  }

  // 4.3d 同城子地点离场分岔捕获或同日萌芽并案（优先级低于本城/邻镇到期续写与故地重返解冻，且不与退池/显现/同步撞车，建档地标仍归并锁定城镇名）
  if (
    !_captureCandidate
    && !_mergeCandidate
    && !_localEvolveItem
    && !_regionEvolveItem
    && !_unfreezeArchiveItem
    && _justLeftSubSpot
    && !prevClosingNow
    && _retireList.length === 0
    && _localRevealList.length === 0
    && _localSyncList.length === 0
  ) {
    if (_sameDaySprout) {
      _mergeCandidate = {
        entry: _sameDaySprout,
        landmark: _prevLocInfo.canonical || _prevLocInfo.landmark,
        isSubSpotLeave: true,
        fromRawLoc: _clip(_pairPrevLoc, 40),
        toRawLoc: _clip(_worldLoc, 40),
      };
    } else if (_canCapturePrev) {
      _captureCandidate = {
        nextKey: _pickNextEventKey(),
        landmark: _prevLocInfo.canonical || _prevLocInfo.landmark,
        rawLandmark: _prevLocInfo.landmark,
        baseDay: _leaveBaseDay,
        existingItems: prevMeta.existing,
        otherActiveItems: prevMeta.otherActiveItems,
        usedTags: prevMeta.usedTags,
        allowedTags: prevMeta.allowedTags,
        isSubSpotLeave: true,
        fromRawLoc: _clip(_pairPrevLoc, 40),
        toRawLoc: _clip(_worldLoc, 40),
      };
    }
  }

  // 4.3e 同地标原地跳天轻扫（仅在同城原地跳 >=2 天时触发，免除闲聊每 5 轮噪音；采集至多 3 条同地标 AI 摘录）
  const curMeta = hasValidPublicTown ? _buildSlotMeta(_currentLocInfo) : null;
  if (
    !_captureCandidate
    && !_mergeCandidate
    && !_localEvolveItem
    && !_regionEvolveItem
    && !_unfreezeArchiveItem
    && !_isContinueGen
    && !_justLeftLandmark
    && _isUserTriggeredTurn
    && _retireList.length === 0
    && _localRevealList.length === 0
    && _localSyncList.length === 0
    && !!curMeta
    && retainedEntries.length < _cfg.maxActive
    && curMeta.existing.length < _cfg.maxPerLandmark
    && curMeta.allowedTags.length > 0
    && !_isOnCooldown(_currentLocInfo)
    && _sameLocJumpDays >= _cfg.stayScanJumpDays
  ) {
    _stayScanCandidate = {
      nextKey: _pickNextEventKey(),
      landmark: _currentLocInfo.canonical || _currentLocInfo.landmark,
      rawLandmark: _currentLocInfo.landmark,
      baseDay: _currentDay || '<当前世界日期>',
      existingItems: curMeta.existing,
      otherActiveItems: curMeta.otherActiveItems,
      usedTags: curMeta.usedTags,
      allowedTags: curMeta.allowedTags,
      recentSnippets: (() => {
        const parts = [];
        let skipTailAi = _isReplaceLastAiGen;
        let scannedNonSys = 0;
        for (let id = _chatList.length - 1; id >= 0 && scannedNonSys < _cfg.floorScanLimit && parts.length < 3; id -= 1) {
          const msg = _chatList[id];
          if (!msg || msg.is_system) continue;
          scannedNonSys += 1;
          if (msg.is_user) continue;
          if (skipTailAi) {
            skipTailAi = false;
            continue;
          }
          const st = _readFloorState(id);
          if (st) {
            const locText = _txt(_obj(st['世界'])['地点']).trim();
            if (locText && !_isSameLandmark(_parsePlace(locText), _currentLocInfo)) break;
          }
          const snip = _extractPublicSnippet(msg.mes, 180, true);
          if (snip) parts.unshift(snip);
        }
        return parts;
      })(),
    };
  }

  // 4.4 历史双层语义抓回（拆分地标精准命中与正文词组命中，100 条规模下守住常态 +0 Token，绝不漏指名外省 2 字地标）
  if (_archiveEntries.length > 0 && lastUserLower) {
    const hasRecallIntent = _recallIntentRe.test(_lastUserText);
    const sameRegionPool = [];
    const crossRegionPool = [];

    for (const a of _archiveEntries) {
      if (_unfreezeArchiveItem && a.idx === _unfreezeArchiveItem.idx) continue;
      const lmNorm = a.placeInfo.normLandmark;
      const landmarkHit = !!(lmNorm && lmNorm.length >= 2 && lastUserLower.includes(lmNorm));
      const summaryGroups = _extractTokenGroups(a.summary);
      const summaryHits = _countGroupHits(lastUserLower, summaryGroups);
      const sameRegion = _isSameRegion(a.placeInfo, _currentLocInfo);
      const sameLandmark = _isSameLandmark(a.placeInfo, _currentLocInfo);

      if (sameRegion || sameLandmark) {
        if (hasRecallIntent || landmarkHit || summaryHits > 0) {
          const score = (landmarkHit ? 200 : 0) + summaryHits * 100 + (sameLandmark ? 20 : 0);
          sameRegionPool.push({ item: a, landmarkHit, summaryHits, hitScore: (landmarkHit ? 2 : 0) + summaryHits, score });
        }
      } else if (landmarkHit || (hasRecallIntent && summaryHits >= 2)) {
        const score = (landmarkHit ? 200 : 0) + summaryHits * 100;
        crossRegionPool.push({ item: a, landmarkHit, summaryHits, hitScore: (landmarkHit ? 2 : 0) + summaryHits, score });
      }
    }

    sameRegionPool.sort((x, y) => (y.score - x.score) || (y.item.idx - x.item.idx));
    crossRegionPool.sort((x, y) => (y.score - x.score) || (y.item.idx - x.item.idx));

    const bestSame = sameRegionPool.length ? sameRegionPool[0] : null;
    const bestCross = crossRegionPool.length ? crossRegionPool[0] : null;

    let picked = [];
    if (bestCross && (!bestSame || (bestCross.landmarkHit && !bestSame.landmarkHit && bestSame.summaryHits === 0) || bestSame.hitScore === 0)) {
      picked = crossRegionPool.slice(0, _cfg.maxCrossRegionRecall);
    } else if (bestSame) {
      picked = sameRegionPool.slice(0, _cfg.maxSameRegionRecall);
      if (bestCross && (bestCross.hitScore > bestSame.hitScore || (bestCross.landmarkHit && !bestSame.landmarkHit))) {
        picked = [bestCross, ...sameRegionPool.slice(0, Math.max(0, _cfg.maxSameRegionRecall - 1))];
      }
    }

    for (const entry of picked) {
      _matchedArchiveList.push({
        ...entry.item,
        decayHint: _buildDecayHint(entry.item.elapsedDays),
      });
    }
  }
}

// 合并：若 _conditionalRevealList 条目已进入 _localSyncList，则同块联更，避免两处拆分漏写 已显现: true
const _syncKeySet = new Set(_localSyncList.map((e) => e.rawKey));
const _standaloneRevealList = _conditionalRevealList.filter((e) => !_syncKeySet.has(e.rawKey));

// 仅在建档/同日合并/原地跳天轻扫轮按需提取上游任务与本区词条短标签排重（常态零遍历 +0 Token）
const _dedupTargetPlace = (_captureCandidate || _mergeCandidate)
  ? _prevLocInfo
  : (_stayScanCandidate ? _currentLocInfo : null);
const _upstreamDedup = (_canRun && _emitUpdate && _dedupTargetPlace)
  ? _collectUpstreamDedup(_dedupTargetPlace)
  : { quests: [], regionTags: [] };

const _existingSubContainers = [];
if (_hasActiveObj) _existingSubContainers.push('`/事件/事件助手/活跃`');
if (_hasCooldownObj) _existingSubContainers.push('`/事件/事件助手/冷却`');
if (_hasArchiveArr) _existingSubContainers.push('`/事件/事件助手/历史`');

const _activeKeySummary = _activeEntries.map((e) => e.rawKey).join('、');
const _isPureCreateTurn = !!((_captureCandidate || _stayScanCandidate)
  && !_needInitActive
  && !_localEvolveItem
  && !_regionEvolveItem
  && !_unfreezeArchiveItem
  && _dateRepairList.length === 0
  && _localSyncList.length === 0
  && _retireList.length === 0
  && _standaloneRevealList.length === 0
  && _cooldownCleanList.length === 0);
const _hasAdvanceOrSync = !!(_localEvolveItem || _regionEvolveItem || _localSyncList.length);
const _hasPlotOutput = _canRun && _emitPlot && (
  _localRevealList.length > 0
  || !!_localEvolveItem
  || !!_regionEvolveItem
  || !!_unfreezeArchiveItem
  || _matchedArchiveList.length > 0
);
const _hasCoreUpdateWork = (
  _retireList.length > 0
  || _dateRepairList.length > 0
  || _conditionalRevealList.length > 0
  || !!_localEvolveItem
  || !!_regionEvolveItem
  || !!_unfreezeArchiveItem
  || !!_captureCandidate
  || !!_mergeCandidate
  || !!_stayScanCandidate
  || _localSyncList.length > 0
);
const _hasUpdateOutput = _canRun && _emitUpdate && _hasCoreUpdateWork;
_%>
