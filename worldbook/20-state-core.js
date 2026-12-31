// === 20-state-core.js：3 态地标事件状态机、三档节拍、单城双槽分类互斥、100 条旧事沉淀与双层语义抓回 ===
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

const _hasArchiveProp = _hasOwn(_eaRoot, '旧事');
const _rawArchive = _eaRoot['旧事'];
const _hasArchiveArr = Array.isArray(_rawArchive);
const _archiveArr = _hasArchiveArr ? _rawArchive : [];

const _needInitRoot = !_hasRoot;
const _needInitActive = _hasRoot && !_hasActiveObj;
const _rootInitOp = _hasRootProp ? 'replace' : 'insert';
const _activeInitOp = _hasActiveProp ? 'replace' : 'insert';
const _cooldownInitOp = _hasCooldownProp ? 'replace' : 'insert';
const _archiveInitOp = _hasArchiveProp ? 'replace' : 'insert';

// 容错归一化：兼容模型偶发近义词，杜绝「收尾→潜伏」死循环与自创分类穿透去重
const _normState = (raw) => {
  const s = _txt(raw).trim();
  if (s === '余波' || s === '显化' || s === '潜伏') return s;
  if (/余波|收尾|完结|结案|落定|平息|结束|余韵/.test(s)) return '余波';
  if (/显化|爆发|发酵|扩散|显现|进行/.test(s)) return '显化';
  return '潜伏';
};
const _normTempo = (raw) => {
  const s = _txt(raw).trim();
  if (s === '急' || s === '缓' || s === '常') return s;
  if (/[急速快短]/.test(s)) return '急';
  if (/[缓慢长久]/.test(s)) return '缓';
  return '常';
};
const _normTag = (raw) => {
  const s = _txt(raw).trim();
  if (!s) return '';
  if (_cfg.tags.includes(s)) return s;
  if (/治安|犯罪|盗|窃|偷|警|巡|案|匪|袭|捕|狱|纠/.test(s)) return '治安';
  if (/商贸|经济|商|货|价|贸|税|运|市|摊|船/.test(s)) return '商贸';
  if (/民生|生计|农|粮|疫|水|桥|路|修|灾|民|居/.test(s)) return '民生';
  if (/势力|派系|政|法|令|领主|教会|公会|帮|军|贵族/.test(s)) return '势力';
  if (/异象|魔|灵|遗迹|怪|异|秘|光|雾|诅咒|脉/.test(s)) return '异象';
  return '';
};
const _stateRank = (s) => (s === '余波' ? 3 : (s === '显化' ? 2 : 1));
const _cmpElapsedDesc = (a, b) => {
  const ae = a.elapsedDays === null ? -Infinity : a.elapsedDays;
  const be = b.elapsedDays === null ? -Infinity : b.elapsedDays;
  if (ae === be) return 0;
  return be > ae ? 1 : -1;
};
const _isBoolTrue = (v) => v === true || _txt(v).trim().toLowerCase() === 'true';

// 1) 解析活跃条目（兼容高频别名键；潜伏态及缺省已显现统一视作 true 防反刍与解冻死锁）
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
  const arc = _clip(rawVal['脉络'], 40);
  const status = _clip(rawVal['现状'], 80);
  const placeInfo = _parsePlace(landmark);
  if (!placeInfo.normLandmark || placeInfo.isRegionOnly || placeInfo.isQuietSpace || (!arc && !status)) {
    _dirtyActiveKeys.push(rawKey);
    continue;
  }
  const state = _normState(rawVal['态'] ?? rawVal['状态']);
  const tempo = _normTempo(rawVal['节拍']);
  const tempoCfg = _cfg.tempoMap[tempo];
  const rawTagText = _txt(rawVal['类'] ?? rawVal['类别'] ?? rawVal['类型']).trim();
  const tag = _normTag(rawTagText);
  const lastDay = _normalizeDay(rawVal['上次推进日'] ?? rawVal['更新日']);
  const elapsedDays = lastDay && _currentDay ? _diffDays(lastDay, _currentDay) : null;
  const dateCorrupt = !!_currentDay && (elapsedDays === null || elapsedDays < 0);
  const hasRevealedKey = _hasOwn(rawVal, '已显现');
  const revealed = state === '潜伏' ? true : (hasRevealedKey ? _isBoolTrue(rawVal['已显现']) : true);
  const isLocal = _isSameLandmark(placeInfo, _currentLocInfo);
  const isStale = elapsedDays !== null && elapsedDays >= tempoCfg.staleExpireDays;
  const isOffstageAftermathDue = !isLocal && state === '余波' && (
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
    lastDay,
    elapsedDays,
    dateCorrupt,
    revealed,
    isLocal,
    isStale,
    isOffstageAftermathDue,
    hasRevealedKey,
    hasStateKey: _hasOwn(rawVal, '态'),
    hasStatusKey: _hasOwn(rawVal, '现状'),
    hasLastDayKey: _hasOwn(rawVal, '上次推进日'),
  });
}

// 2) 解析冷却容器（非法月日、跨纪元或过期冷却统一清理，绝不永久锁城）
const _activeCooldownPlaces = [];
let _cooldownCleanList = [];
for (const [rawKey, rawVal] of Object.entries(_cooldownObj)) {
  if (!rawKey || _unsafeKeys.has(rawKey)) continue;
  const day = _normalizeDay(typeof rawVal === 'object' && rawVal ? rawVal['日'] : rawVal);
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

// 3) 解析旧事沉淀列表（上限 100 条；记录脏元素索引优先清理，并去重防半截退池重复写入）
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
  const summary = _clip(item['事'], 90);
  if (!landmark || !summary) {
    _archiveDirtyIndices.push(idx);
    continue;
  }
  const placeInfo = _parsePlace(landmark);
  const day = _normalizeDay(item['日']);
  const elapsedDays = day && _currentDay ? _diffDays(day, _currentDay) : null;
  _archiveDedupSet.add(`${placeInfo.normLandmark}|${summary}`);
  _archiveEntries.push({
    idx,
    landmark: placeInfo.canonical || landmark,
    placeInfo,
    summary,
    day,
    elapsedDays,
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

const _buildDecayHint = (elapsedDays) => {
  if (elapsedDays !== null && elapsedDays < _cfg.recallRecentDays) {
    return '近期刚落定，当地不少人仍留有印象，被问起时可以自然交代收场';
  }
  if (elapsedDays === null || elapsedDays <= _cfg.recallMidDays) {
    return '热度已经过去，临时措施早已撤销，外人与过客大多不知情或已经淡忘，只有当地老住户、相关行业人员或当事方被问起时才会回忆起收场';
  }
  return '早已成为陈年往事，这是时间冲淡后的自然淡忘而非刻意隐瞒，绝大多数人没有印象，只有极少数亲历者被明确问及时才会零星提起，当地环境中最多只剩无人在意的静物残痕';
};

// 移除裸问号 [?？]，仅保留明确回顾/追问/怀旧语义词，防止日常问价问路误捞旧事
const _recallIntentRe = /之前|上次|以前|先前|早先|早年|当年|当初|那次|那个|那件|那桩|那条|那处|往事|旧事|后来|怎么样|怎样|怎么了|结果|收场|处理完|解决了吗|还记得|记得吗|回忆|想起|记起|听说|打听|问起|提到|提起|如今|现在如何/;

// 4) 仅在非战斗、非阻塞生成类型且非上游礼让期运行状态机决策
const _retireList = [];
const _archiveAddList = [];
const _cooldownAddList = [];
const _localRevealList = [];
const _conditionalRevealList = [];
const _localSyncList = [];
let _dueAdvanceItem = null;
let _captureCandidate = null;
let _stayScanCandidate = null;
const _archiveRemoveIndices = [];
const _matchedArchiveList = [];

const _canRun = !_inCombat && !_upstreamYield && !_isBlockedGenType;

if (_canRun) {
  const preRetained = [];
  const tempRetained = [];
  const retainedEntries = [];
  const cooldownSeen = new Set();

  const _pushArchive = (entry, needCompose) => {
    const summary = entry.status || entry.arc;
    const dedupKey = `${entry.placeInfo.normLandmark}|${summary}`;
    if (!needCompose && _archiveDedupSet.has(dedupKey)) return;
    _archiveDedupSet.add(dedupKey);
    _archiveAddList.push({
      rawKey: entry.rawKey,
      landmark: entry.landmark,
      arc: entry.arc,
      status: entry.status,
      summary,
      needCompose,
    });
  };

  // 4.1 清理脏键与常规退池（正常结案、超期翻篇、或损坏日期的离地余波；当地未显现显化项豁免当轮超期给 1 轮显现机会）
  for (const dk of _dirtyActiveKeys) {
    _retireList.push({ rawKey: dk, reason: 'dirty' });
  }
  for (const e of _activeEntries) {
    const normalClose = e.state === '余波' && e.revealed === true;
    const exemptLocalStale = e.isLocal && !e.revealed && e.state === '显化';
    const corruptAftermath = !e.isLocal && e.state === '余波' && e.dateCorrupt;
    if (normalClose || corruptAftermath || (e.isStale && !exemptLocalStale)) {
      _retireList.push({
        rawKey: e.rawKey,
        landmark: e.landmark,
        reason: normalClose ? 'closed' : (corruptAftermath ? 'aftermath' : 'stale'),
      });
      if (e.state === '余波') {
        // 同时含起因脉络与收场现状且现状未覆盖起因时，让模型合并为含起因专名与收场的 ≤45 字旧事，防考据失忆
        const needMergeArc = !!(e.arc && e.status && !e.status.includes(e.arc.slice(0, Math.min(4, e.arc.length))));
        _pushArchive(e, !e.status || needMergeArc);
      } else if (e.state === '显化' && e.isStale) {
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
      preRetained.push(e);
    }
  }

  // 4.1a 池压弹性归档：仅当留存池位吃紧（>= 5 槽）时，提前无损归档到期离地余波腾槽；池空时留待重返撞见鲜活余波
  if (preRetained.length >= _cfg.aftermathEarlyArchiveThreshold) {
    const earlyDue = preRetained
      .filter((e) => e.isOffstageAftermathDue)
      .sort((a, b) => _cmpElapsedDesc(a, b) || (a.rawKey < b.rawKey ? -1 : 1));
    const earlyDropKeys = new Set();
    const dropQuota = Math.max(1, preRetained.length - (_cfg.aftermathEarlyArchiveThreshold - 1));
    for (let i = 0; i < earlyDue.length && i < dropQuota; i += 1) {
      const e = earlyDue[i];
      earlyDropKeys.add(e.rawKey);
      _retireList.push({ rawKey: e.rawKey, landmark: e.landmark, reason: 'aftermath' });
      const needMergeArc = !!(e.arc && e.status && !e.status.includes(e.arc.slice(0, Math.min(4, e.arc.length))));
      _pushArchive(e, !e.status || needMergeArc);
    }
    for (const e of preRetained) {
      if (!earlyDropKeys.has(e.rawKey)) tempRetained.push(e);
    }
  } else {
    for (const e of preRetained) tempRetained.push(e);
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
  // 计算旧事裁剪索引：优先移除脏元素（倒序安全删除），不足再补删 /0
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

  // 4.2 留存条目：本地显现（单城单轮限 1 条，绝不显现潜伏态）、被动按需同步（含上轮 AI 破案续链）、当地解冻与离地演化
  const lastUserLower = _lastUserText.toLowerCase();
  const lastAiLower = _lastPriorAiPublicText.toLowerCase();
  const localUnrevealed = retainedEntries.filter((e) => e.isLocal && !e.revealed && e.state !== '潜伏' && !!(e.status || e.arc));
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

  const dueCandidates = [];
  for (const e of retainedEntries) {
    if (e.isLocal) {
      const canSync = e.revealed === true || e === revealedNowItem;
      const groups = canSync ? _extractTokenGroups(`${e.arc} ${e.status}`) : [];
      const userHits = groups.length > 0 ? _countGroupHits(lastUserLower, groups) : 0;
      // 主动破案续链：当本轮玩家用代词收尾未复读原词根、但紧邻上轮 AI 刚围绕该事态展开（命中 >=2 词组）时保持同步开放
      const aiContinue = e.revealed === true && _isUserTriggeredTurn && groups.length >= 2 && _countGroupHits(lastAiLower, groups) >= 2;
      if (canSync && (userHits > 0 || aiContinue) && (e.state !== '余波' || e.revealed)) {
        _localSyncList.push(e);
      } else if (
        e.revealed === true
        && (e.state === '潜伏' || e.state === '显化')
        && (e.dateCorrupt || (e.elapsedDays !== null && e.elapsedDays >= e.tempoCfg.localUnfreezeDays))
      ) {
        const cycleDays = e.tempoCfg.localUnfreezeDays;
        const effDays = e.dateCorrupt ? cycleDays : e.elapsedDays;
        dueCandidates.push({
          ...e,
          advanceKind: 'local',
          cycleDays,
          effDays,
          forceAdvance: !e.dateCorrupt && effDays >= cycleDays * 2,
          overdueRatio: effDays / cycleDays,
        });
      }
    } else if (
      (e.state === '潜伏' || e.state === '显化')
      && (e.dateCorrupt || (e.elapsedDays !== null && e.elapsedDays >= e.tempoCfg.offstageAdvanceDays))
    ) {
      const cycleDays = e.tempoCfg.offstageAdvanceDays;
      const effDays = e.dateCorrupt ? cycleDays : e.elapsedDays;
      dueCandidates.push({
        ...e,
        advanceKind: 'offstage',
        cycleDays,
        effDays,
        forceAdvance: !e.dateCorrupt && effDays >= cycleDays * 2,
        overdueRatio: effDays / cycleDays,
      });
    }
  }

  const _pickNextEventKey = () => {
    let nextNum = 1;
    while (_usedActiveKeys.has(`evt_${String(nextNum).padStart(2, '0')}`)) {
      nextNum += 1;
    }
    return `evt_${String(nextNum).padStart(2, '0')}`;
  };
  const _buildSlotMeta = (placeInfo) => {
    const existing = retainedEntries.filter((e) => _isSameLandmark(e.placeInfo, placeInfo));
    const usedTags = Array.from(new Set(existing.map((e) => e.tag).filter(Boolean)));
    const allowedTags = _cfg.tags.filter((t) => !usedTags.includes(t));
    return { existing, usedTags, allowedTags };
  };

  // 先预排演化候选（识别是否存在必须优先放行的 2 倍周期防饿死强推项）
  const eligibleDue = dueCandidates.filter((c) => !(c.advanceKind === 'local' && !c.forceAdvance && _localRevealList.length > 0));
  eligibleDue.sort((a, b) => {
    if (a.forceAdvance !== b.forceAdvance) return a.forceAdvance ? -1 : 1;
    if (a.forceAdvance && b.forceAdvance) {
      return (b.effDays - a.effDays) || (a.rawKey < b.rawKey ? -1 : 1);
    }
    const ratioDiff = b.overdueRatio - a.overdueRatio;
    if (Math.abs(ratioDiff) > 1e-6) return ratioDiff;
    return (b.effDays - a.effDays) || (a.rawKey < b.rawKey ? -1 : 1);
  });
  const topDue = eligibleDue.length > 0 ? eligibleDue[0] : null;
  const hasForceDue = !!(topDue && topDue.forceAdvance);

  // 4.3 离地标捕获优先于非强推后台演化；但已有 2 倍周期防饿死强推项时先放行强推，杜绝连续跨城饿死远方事件
  const prevMeta = _justLeftLandmark ? _buildSlotMeta(_prevLocInfo) : null;
  const prevClosingNow = _justLeftLandmark && _retireList.some((r) => (
    (r.reason === 'closed' || r.reason === 'aftermath')
    && r.landmark
    && _isSameLandmark(_parsePlace(r.landmark), _prevLocInfo)
  ));
  if (
    !hasForceDue
    && _justLeftLandmark
    && retainedEntries.length < _cfg.maxActive
    && prevMeta.existing.length < _cfg.maxPerLandmark
    && prevMeta.allowedTags.length > 0
    && !_isOnCooldown(_prevLocInfo)
    && !prevClosingNow
  ) {
    _captureCandidate = {
      nextKey: _pickNextEventKey(),
      landmark: _prevLocInfo.canonical || _prevLocInfo.landmark,
      rawLandmark: _prevLocInfo.landmark,
      baseDay: _prevDay || _currentDay || '<当前世界日期>',
      existingItems: prevMeta.existing,
      usedTags: prevMeta.usedTags,
      allowedTags: prevMeta.allowedTags,
    };
  }

  // 4.3b 静默演化（重型退池轮 >=2 条时顺延非强推演化，降低单轮 Patch 过载）
  if (!_captureCandidate && topDue) {
    const heavyRetirePause = _retireList.length >= 2 && !topDue.forceAdvance;
    if (!heavyRetirePause && (!_deferOffstageAdvance || topDue.forceAdvance)) {
      _dueAdvanceItem = {
        ...topDue,
        nextState: topDue.state === '潜伏' ? '显化' : '余波',
      };
    }
  }

  // 4.3c 同地标驻留轻扫（按本城连续每 5 轮或原地跳 >=2 天触发；首尾截断采集至多 5 条同地标 AI 摘录，免疫隐藏楼索引截断）
  const curMeta = _currentLocInfo.normLandmark && !_currentLocInfo.isRegionOnly && !_currentLocInfo.isQuietSpace
    ? _buildSlotMeta(_currentLocInfo)
    : null;
  const hitStayTrigger = (
    (_stayTurns >= _cfg.stayScanIntervalTurns && (_stayTurns % _cfg.stayScanIntervalTurns === 0))
    || _sameLocJumpDays >= _cfg.stayScanJumpDays
  );
  if (
    !_captureCandidate
    && !_dueAdvanceItem
    && !_deferOffstageAdvance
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
    && hitStayTrigger
  ) {
    _stayScanCandidate = {
      nextKey: _pickNextEventKey(),
      landmark: _currentLocInfo.canonical || _currentLocInfo.landmark,
      rawLandmark: _currentLocInfo.landmark,
      baseDay: _currentDay || '<当前世界日期>',
      existingItems: curMeta.existing,
      usedTags: curMeta.usedTags,
      allowedTags: curMeta.allowedTags,
      recentSnippets: (() => {
        const parts = [];
        let skipTailAi = _isReplaceLastAiGen;
        let scannedNonSys = 0;
        for (let id = _chatList.length - 1; id >= 0 && scannedNonSys < _cfg.floorScanLimit && parts.length < _cfg.stayScanIntervalTurns; id -= 1) {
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
          const snip = _extractPublicSnippet(msg.mes, 120, true);
          if (snip) parts.unshift(snip);
        }
        return parts;
      })(),
    };
  }

  // 4.4 旧事双层语义抓回（拆分地标精准命中与正文词组命中，100 条规模下守住常态 +0 Token，绝不漏指名外省 2 字地标）
  if (_archiveEntries.length > 0 && lastUserLower) {
    const hasRecallIntent = _recallIntentRe.test(_lastUserText);
    const sameRegionPool = [];
    const crossRegionPool = [];

    for (const a of _archiveEntries) {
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

const _existingSubContainers = [];
if (_hasActiveObj) _existingSubContainers.push('`/事件/事件助手/活跃`');
if (_hasCooldownObj) _existingSubContainers.push('`/事件/事件助手/冷却`');
if (_hasArchiveArr) _existingSubContainers.push('`/事件/事件助手/旧事`');

const _activeKeySummary = _activeEntries.map((e) => e.rawKey).join('、');
const _isPureCreateTurn = !!((_captureCandidate || _stayScanCandidate)
  && !_dueAdvanceItem
  && _localSyncList.length === 0
  && _retireList.length === 0
  && _standaloneRevealList.length === 0
  && _cooldownCleanList.length === 0);
const _hasAdvanceOrSync = !!(_dueAdvanceItem || _localSyncList.length);
const _hasPlotOutput = _canRun && _emitPlot && (_localRevealList.length > 0 || _matchedArchiveList.length > 0);
const _hasCoreUpdateWork = (
  _retireList.length > 0
  || _conditionalRevealList.length > 0
  || !!_dueAdvanceItem
  || !!_captureCandidate
  || !!_stayScanCandidate
  || _localSyncList.length > 0
);
const _hasUpdateOutput = _canRun && _emitUpdate && _hasCoreUpdateWork;
_%>
