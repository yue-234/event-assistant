// === 20-state-core.js：3 态地标事件状态机、离地标捕获、100 条旧事沉淀与双层语义抓回 ===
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

const _normState = (raw) => {
  const s = _txt(raw).trim();
  if (s === '余波' || s === '显化' || s === '潜伏') return s;
  return '潜伏';
};
const _normTempo = (raw) => {
  const s = _txt(raw).trim();
  if (s === '急' || s === '缓' || s === '常') return s;
  return '常';
};
const _normTag = (raw) => {
  const s = _txt(raw).trim();
  return _cfg.tags.includes(s) ? s : '';
};
const _stateRank = (s) => (s === '余波' ? 3 : (s === '显化' ? 2 : 1));
const _cmpElapsedDesc = (a, b) => {
  const ae = a.elapsedDays === null ? -Infinity : a.elapsedDays;
  const be = b.elapsedDays === null ? -Infinity : b.elapsedDays;
  if (ae === be) return 0;
  return be > ae ? 1 : -1;
};
const _isBoolTrue = (v) => v === true || _txt(v).trim().toLowerCase() === 'true';

// 1) 解析活跃条目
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
  if (!landmark || (!arc && !status)) {
    _dirtyActiveKeys.push(rawKey);
    continue;
  }
  const placeInfo = _parsePlace(landmark);
  const state = _normState(rawVal['态']);
  const tempo = _normTempo(rawVal['节拍']);
  const tempoCfg = _cfg.tempoMap[tempo];
  const tag = _normTag(rawVal['类']);
  const lastDay = _normalizeDay(rawVal['上次推进日']);
  const elapsedDays = lastDay && _currentDay ? _diffDays(lastDay, _currentDay) : null;
  const revealed = _isBoolTrue(rawVal['已显现']);
  const isLocal = _isSameLandmark(placeInfo, _currentLocInfo);
  const isStale = elapsedDays !== null && elapsedDays >= tempoCfg.staleExpireDays;
  const isOffstageAftermathDue = !isLocal && state === '余波' && elapsedDays !== null && elapsedDays >= tempoCfg.aftermathArchiveDays;
  _activeEntries.push({
    rawKey,
    landmark: placeInfo.canonical || landmark,
    placeInfo,
    state,
    tempo,
    tempoCfg,
    tag,
    arc,
    status,
    lastDay,
    elapsedDays,
    revealed,
    isLocal,
    isStale,
    isOffstageAftermathDue,
    hasRevealedKey: _hasOwn(rawVal, '已显现'),
    hasStateKey: _hasOwn(rawVal, '态'),
    hasStatusKey: _hasOwn(rawVal, '现状'),
    hasLastDayKey: _hasOwn(rawVal, '上次推进日'),
  });
}

// 2) 解析冷却容器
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
  if (elapsed !== null && (elapsed >= _cfg.cooldownDays || elapsed < 0)) {
    _cooldownCleanList.push(rawKey);
  } else {
    _activeCooldownPlaces.push(_parsePlace(rawKey));
  }
}
const _isOnCooldown = (placeInfo) => _activeCooldownPlaces.some((p) => _isSameLandmark(p, placeInfo));

// 3) 解析旧事沉淀列表（上限 100 条）
const _archiveEntries = [];
for (let idx = 0; idx < _archiveArr.length; idx += 1) {
  const item = _archiveArr[idx];
  if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
  const landmark = _txt(item['地标']).trim();
  const summary = _clip(item['事'], 80);
  if (!landmark || !summary) continue;
  const placeInfo = _parsePlace(landmark);
  const day = _normalizeDay(item['日']);
  const elapsedDays = day && _currentDay ? _diffDays(day, _currentDay) : null;
  _archiveEntries.push({
    idx,
    landmark: placeInfo.canonical || landmark,
    placeInfo,
    summary,
    day,
    elapsedDays,
  });
}

// 实体词根提取（3~4 字中文词同步拆 2-gram，避免“商街失窃”漏匹配“商街…失窃”）
const _stopTokens = new Set([
  '地方', '区域', '附近', '周边', '这里', '那里', '事情', '情况', '问题', '目前',
  '现在', '已经', '之前', '之后', '以前', '后来', '没有', '还是', '不过', '以及',
  '当地', '一个', '一些', '继续', '保持', '平静', '如常', '暂时', '发现',
]);
const _extractEntityGrams = (raw) => {
  const text = _txt(raw);
  if (!text) return [];
  const tokens = text.match(/[\u4e00-\u9fa5]{2,}|[a-zA-Z0-9]{3,}/g) || [];
  const out = new Set();
  for (const tok of tokens) {
    const clean = tok.toLowerCase();
    if (clean.length < _cfg.minEntityGramLen || _stopTokens.has(clean)) continue;
    if (/^[a-z0-9]+$/.test(clean)) {
      out.add(clean);
      continue;
    }
    if (clean.length === 2) {
      out.add(clean);
    } else {
      if (clean.length <= 4) out.add(clean);
      for (let i = 0; i <= clean.length - 2; i += 1) {
        const bi = clean.slice(i, i + 2);
        if (!_stopTokens.has(bi)) out.add(bi);
      }
    }
  }
  return Array.from(out);
};
const _countGramHits = (msgLower, grams) => {
  if (!msgLower || !grams.length) return 0;
  let hits = 0;
  for (const g of grams) {
    if (msgLower.includes(g)) hits += 1;
  }
  return hits;
};

const _buildDecayHint = (elapsedDays) => {
  if (elapsedDays === null || elapsedDays < _cfg.recallRecentDays) {
    return '近期刚落定，当地不少人仍留有印象，被问起时可以自然交代收场';
  }
  if (elapsedDays <= _cfg.recallMidDays) {
    return '热度已经过去，临时措施早已撤销，外人与过客大多不知情或已经淡忘，只有当地老住户、相关行业人员或当事方被问起时才会回忆起收场';
  }
  return '早已成为陈年往事，绝大多数人没有印象，只有极少数亲历者被明确问及时才会零星提起，当地环境中最多只剩无人在意的静物残痕';
};

const _recallIntentRe = /[?？]|之前|上次|以前|先前|那次|那个|那件|那桩|那条|那处|后来|怎么样|怎样|怎么了|结果|收场|处理完|解决了吗|还记得|记得吗|听说|打听|问起|提到|提起|如今|现在如何/;

// 4) 仅在非战斗且非上游礼让期运行状态机决策
const _retireList = [];
const _archiveAddList = [];
const _cooldownAddList = [];
const _localRevealList = [];
const _conditionalRevealList = [];
const _localSyncList = [];
let _dueAdvanceItem = null;
let _captureCandidate = null;
let _stayScanCandidate = null;
let _archiveTrimCount = 0;
const _matchedArchiveList = [];

const _canRun = !_inCombat && !_upstreamYield;

if (_canRun) {
  const tempRetained = [];
  const retainedEntries = [];
  const cooldownSeen = new Set();

  // 4.1 清理脏键与判定退池（含离地余波分档提前无损归档）
  for (const dk of _dirtyActiveKeys) {
    _retireList.push({ rawKey: dk, reason: 'dirty' });
  }
  for (const e of _activeEntries) {
    const normalClose = e.state === '余波' && e.revealed === true;
    const earlyArchive = e.isOffstageAftermathDue;
    if (normalClose || earlyArchive || e.isStale) {
      _retireList.push({
        rawKey: e.rawKey,
        landmark: e.landmark,
        reason: normalClose ? 'closed' : (earlyArchive ? 'aftermath' : 'stale'),
      });
      if (e.state === '余波') {
        const hasStatus = !!e.status;
        _archiveAddList.push({
          rawKey: e.rawKey,
          landmark: e.landmark,
          arc: e.arc,
          summary: e.status || e.arc,
          needCompose: !hasStatus,
        });
      } else if (e.state === '显化' && e.isStale) {
        _archiveAddList.push({
          rawKey: e.rawKey,
          landmark: e.landmark,
          arc: e.arc,
          status: e.status,
          needCompose: true,
        });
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
  // 4.1b 同地标重复类去重（仅在留存条目中比对，避免因本轮将退池条目误删存活项；不归档不写冷却）
  const dedupSorted = tempRetained.slice().sort((a, b) => (
    (_stateRank(b.state) - _stateRank(a.state))
    || _cmpElapsedDesc(a, b)
    || (a.rawKey < b.rawKey ? -1 : 1)
  ));
  for (const e of dedupSorted) {
    if (e.tag && retainedEntries.some((k) => k.tag === e.tag && _isSameLandmark(k.placeInfo, e.placeInfo))) {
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
  // 使用原始 _archiveArr.length 计算裁剪数，防止残缺元素导致真实数组长度超过 100
  if (_archiveAddList.length > 0) {
    _archiveTrimCount = Math.max(0, _archiveArr.length + _archiveAddList.length - _cfg.maxArchive);
  }

  // 4.2 留存条目：先选出本地显现（单城单轮至多 1 条），再判被动按需同步、当地解冻与离地到期演化
  const lastUserLower = _lastUserText.toLowerCase();
  const localUnrevealed = retainedEntries.filter((e) => e.isLocal && !e.revealed);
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
      // 仅对已显现或本轮正被选入显现的条目开放被动同步，且词根只取脉络/现状，避免纯提地标名误触同步或泄露被限显的另一条目
      const canSync = e.revealed === true || e === revealedNowItem;
      const grams = canSync ? _extractEntityGrams(`${e.arc} ${e.status}`) : [];
      const mentioned = grams.length > 0 && _countGramHits(lastUserLower, grams) > 0;
      if (canSync && mentioned && (e.state !== '余波' || e.revealed)) {
        _localSyncList.push(e);
      } else if (
        e.revealed === true
        && (e.state === '潜伏' || e.state === '显化')
        && e.elapsedDays !== null
        && e.elapsedDays >= e.tempoCfg.localUnfreezeDays
      ) {
        // 住家户同地标解冻：仅推进已显现过且本轮未被玩家主动追查的条目，防止睡跳过中段高潮
        const cycleDays = e.tempoCfg.localUnfreezeDays;
        dueCandidates.push({
          ...e,
          advanceKind: 'local',
          cycleDays,
          forceAdvance: e.elapsedDays >= cycleDays * 2,
          overdueRatio: e.elapsedDays / cycleDays,
        });
      }
    } else if (
      (e.state === '潜伏' || e.state === '显化')
      && e.elapsedDays !== null
      && e.elapsedDays >= e.tempoCfg.offstageAdvanceDays
    ) {
      const cycleDays = e.tempoCfg.offstageAdvanceDays;
      dueCandidates.push({
        ...e,
        advanceKind: 'offstage',
        cycleDays,
        forceAdvance: e.elapsedDays >= cycleDays * 2,
        overdueRatio: e.elapsedDays / cycleDays,
      });
    }
  }

  const _pickNextEventKey = () => {
    let nextNum = 1;
    while (nextNum < 99) {
      const cand = `evt_${String(nextNum).padStart(2, '0')}`;
      if (!_usedActiveKeys.has(cand)) return cand;
      nextNum += 1;
    }
    return 'evt_99';
  };
  const _buildSlotMeta = (placeInfo) => {
    const existing = retainedEntries.filter((e) => _isSameLandmark(e.placeInfo, placeInfo));
    const usedTags = Array.from(new Set(existing.map((e) => e.tag).filter(Boolean)));
    const allowedTags = _cfg.tags.filter((t) => !usedTags.includes(t));
    return { existing, usedTags, allowedTags };
  };

  // 4.3 离地标当轮捕获优先于后台演化（防止 急 档跨城连跑挤掉唯一一次离城建档窗口）
  const prevMeta = _justLeftLandmark ? _buildSlotMeta(_prevLocInfo) : null;
  const prevClosingNow = _justLeftLandmark && _retireList.some((r) => (
    (r.reason === 'closed' || r.reason === 'aftermath')
    && r.landmark
    && _isSameLandmark(_parsePlace(r.landmark), _prevLocInfo)
  ));
  if (
    _justLeftLandmark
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
      existingItems: prevMeta.existing,
      usedTags: prevMeta.usedTags,
      allowedTags: prevMeta.allowedTags,
    };
  }

  // 4.3b 静默演化（离地到期与当地解冻共享单轮 1 条槽位，与离地标捕获互斥，防饿死优先且按超期倍率公平排序）
  if (!_captureCandidate && dueCandidates.length > 0) {
    const eligibleDue = dueCandidates.filter((c) => !(c.advanceKind === 'local' && !c.forceAdvance && _localRevealList.length > 0));
    if (eligibleDue.length > 0) {
      eligibleDue.sort((a, b) => {
        if (a.forceAdvance !== b.forceAdvance) return a.forceAdvance ? -1 : 1;
        // 同为强推项时按真实已等待天数优先，避免短周期事件长期反超饿死缓档
        if (a.forceAdvance && b.forceAdvance) {
          return _cmpElapsedDesc(a, b) || (a.rawKey < b.rawKey ? -1 : 1);
        }
        const ratioDiff = b.overdueRatio - a.overdueRatio;
        if (Math.abs(ratioDiff) > 1e-6) return ratioDiff;
        return _cmpElapsedDesc(a, b) || (a.rawKey < b.rawKey ? -1 : 1);
      });
      const pick = eligibleDue[0];
      // 兄弟插件本轮重型后台写盘时错峰顺延 1 轮；达到 2 个对应周期时强制推进防永久饿死
      if (!_deferOffstageAdvance || pick.forceAdvance) {
        _dueAdvanceItem = {
          ...pick,
          nextState: pick.state === '潜伏' ? '显化' : '余波',
        };
      }
    }
  }

  // 4.3c 同地标驻留期每 5 轮轻扫（单城上限 2 槽且同类互斥；免疫滚动隐藏楼层；与其余重型更新及兄弟写盘错峰严格互斥）
  const curMeta = _currentLocInfo.normLandmark && !_currentLocInfo.isRegionOnly
    ? _buildSlotMeta(_currentLocInfo)
    : null;
  if (
    !_captureCandidate
    && !_dueAdvanceItem
    && !_deferOffstageAdvance
    && !_isContinueGen
    && !_justLeftLandmark
    && ((_tailNonSys && _tailNonSys.is_user === true) || _isReplaceLastAiGen)
    && _retireList.length === 0
    && _localRevealList.length === 0
    && _localSyncList.length === 0
    && !!curMeta
    && retainedEntries.length < _cfg.maxActive
    && curMeta.existing.length < _cfg.maxPerLandmark
    && curMeta.allowedTags.length > 0
    && !_isOnCooldown(_currentLocInfo)
    && _totalUserTurns >= _cfg.stayScanIntervalTurns
    && (_totalUserTurns % _cfg.stayScanIntervalTurns === 0)
  ) {
    _stayScanCandidate = {
      nextKey: _pickNextEventKey(),
      landmark: _currentLocInfo.canonical || _currentLocInfo.landmark,
      rawLandmark: _currentLocInfo.landmark,
      existingItems: curMeta.existing,
      usedTags: curMeta.usedTags,
      allowedTags: curMeta.allowedTags,
      recentSnippet: (() => {
        // 仅在命中每 5 轮驻留轻扫当轮，提取最近 ≤3 条同地标未隐藏 AI 公开摘录（遇跨地标楼层立刻截断，防异地串味）
        const parts = [];
        let skipTailAi = _isReplaceLastAiGen;
        const lowerBound = Math.max(0, _chatList.length - _cfg.floorScanLimit);
        for (let id = _chatList.length - 1; id >= lowerBound && parts.length < 3; id -= 1) {
          const msg = _chatList[id];
          if (!msg || msg.is_system || msg.is_user) continue;
          if (skipTailAi) {
            skipTailAi = false;
            continue;
          }
          const st = _readFloorState(id);
          if (st) {
            const locText = _txt(_obj(st['世界'])['地点']).trim();
            if (locText && !_isSameLandmark(_parsePlace(locText), _currentLocInfo)) break;
          }
          const snip = _extractPublicSnippet(msg.mes, 100);
          if (snip) parts.unshift(snip);
        }
        return parts.map((p, idx) => `(${idx + 1}) ${p}`).join('；');
      })(),
    };
  }

  // 4.4 旧事双层语义抓回（仅 plot 侧消费；避免同大区 0 命中短路饿死跨大区精确词根命中）
  if (_archiveEntries.length > 0 && lastUserLower) {
    const hasRecallIntent = _recallIntentRe.test(_lastUserText);
    const sameRegionPool = [];
    const crossRegionPool = [];

    for (const a of _archiveEntries) {
      const grams = _extractEntityGrams(`${a.placeInfo.landmark} ${a.summary}`);
      const gramHits = _countGramHits(lastUserLower, grams);
      const sameRegion = _isSameRegion(a.placeInfo, _currentLocInfo);
      const sameLandmark = _isSameLandmark(a.placeInfo, _currentLocInfo);

      if (sameRegion || sameLandmark) {
        if (hasRecallIntent || gramHits > 0) {
          const score = gramHits * 100 + (sameLandmark ? 20 : 0);
          sameRegionPool.push({ item: a, gramHits, score });
        }
      } else if (gramHits > 0) {
        crossRegionPool.push({ item: a, gramHits, score: gramHits * 100 });
      }
    }

    sameRegionPool.sort((x, y) => (y.score - x.score) || (y.item.idx - x.item.idx));
    crossRegionPool.sort((x, y) => (y.score - x.score) || (y.item.idx - x.item.idx));

    const bestSameHits = sameRegionPool.length ? sameRegionPool[0].gramHits : 0;
    const bestCrossHits = crossRegionPool.length ? crossRegionPool[0].gramHits : 0;

    let picked = [];
    if (bestCrossHits > 0 && (sameRegionPool.length === 0 || bestSameHits === 0)) {
      // 同大区无任何词根命中时，优先返回玩家明确指名问及的外省旧事
      picked = crossRegionPool.slice(0, _cfg.maxCrossRegionRecall);
    } else if (sameRegionPool.length > 0) {
      picked = sameRegionPool.slice(0, _cfg.maxSameRegionRecall);
      if (bestCrossHits > bestSameHits) {
        picked = [crossRegionPool[0], ...sameRegionPool.slice(0, Math.max(0, _cfg.maxSameRegionRecall - 1))];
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

const _existingSubContainers = [];
if (_hasActiveObj) _existingSubContainers.push('`/事件/事件助手/活跃`');
if (_hasCooldownObj) _existingSubContainers.push('`/事件/事件助手/冷却`');
if (_hasArchiveArr) _existingSubContainers.push('`/事件/事件助手/旧事`');

const _activeKeySummary = _activeEntries.map((e) => e.rawKey).join('、');
const _hasCreateOrAdvance = !!(_captureCandidate || _stayScanCandidate || _dueAdvanceItem || _localSyncList.length);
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
