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
  const lastDay = _normalizeDay(rawVal['上次推进日']);
  const elapsedDays = lastDay && _currentDay ? _diffDays(lastDay, _currentDay) : null;
  const revealed = _isBoolTrue(rawVal['已显现']);
  const isLocal = _isSameLandmark(placeInfo, _currentLocInfo);
  const isStale = elapsedDays !== null && elapsedDays >= _cfg.staleExpireDays;
  _activeEntries.push({
    rawKey,
    landmark: placeInfo.canonical || landmark,
    placeInfo,
    state,
    arc,
    status,
    lastDay,
    elapsedDays,
    revealed,
    isLocal,
    isStale,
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
  const retainedEntries = [];
  const cooldownSeen = new Set();

  // 4.1 清理脏键与判定退池
  for (const dk of _dirtyActiveKeys) {
    _retireList.push({ rawKey: dk, reason: 'dirty' });
  }
  for (const e of _activeEntries) {
    const normalClose = e.state === '余波' && e.revealed === true;
    if (normalClose || e.isStale) {
      _retireList.push({ rawKey: e.rawKey, landmark: e.landmark, reason: normalClose ? 'closed' : 'stale' });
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
      if (normalClose && e.landmark && !cooldownSeen.has(e.placeInfo.normLandmark)) {
        cooldownSeen.add(e.placeInfo.normLandmark);
        _cooldownAddList.push(e.landmark);
      }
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

  // 4.2 留存条目：本地显现、本地被动按需同步与离地到期演化
  const lastUserLower = _lastUserText.toLowerCase();
  const dueCandidates = [];
  for (const e of retainedEntries) {
    if (e.isLocal) {
      let revealedNow = false;
      if (!e.revealed) {
        _localRevealList.push(e);
        _conditionalRevealList.push(e);
        revealedNow = true;
      }
      const grams = _extractEntityGrams(`${e.placeInfo.landmark} ${e.arc} ${e.status}`);
      const mentioned = _countGramHits(lastUserLower, grams) > 0;
      // 仅当玩家消息确实在追查或提及该事态时才放行被动同步，避免重返首次目击轮与条件显现规则互相干扰
      if (mentioned && (e.state !== '余波' || e.revealed)) {
        _localSyncList.push(e);
      }
    } else if (
      (e.state === '潜伏' || e.state === '显化')
      && e.elapsedDays !== null
      && e.elapsedDays >= _cfg.advanceCycleDays
    ) {
      dueCandidates.push(e);
    }
  }

  if (dueCandidates.length > 0) {
    dueCandidates.sort((a, b) => (b.elapsedDays - a.elapsedDays) || (a.rawKey < b.rawKey ? -1 : 1));
    const pick = dueCandidates[0];
    // 兄弟插件本轮重型后台写盘时错峰顺延 1 轮；但已超 2 个周期（8 天）强制推进防永久饿死
    if (!_deferOffstageAdvance || pick.elapsedDays >= _cfg.advanceCycleDays * 2) {
      _dueAdvanceItem = {
        ...pick,
        nextState: pick.state === '潜伏' ? '显化' : '余波',
      };
    }
  }

  // 4.3 离地标当轮纯伏笔与手尾捕获（与离地推进单轮互斥）
  const _pickNextEventKey = () => {
    let nextNum = 1;
    while (nextNum < 99) {
      const cand = `evt_${String(nextNum).padStart(2, '0')}`;
      if (!_usedActiveKeys.has(cand)) return cand;
      nextNum += 1;
    }
    return 'evt_99';
  };
  const hasPrevInActiveOrRetire = _activeEntries.some((e) => _isSameLandmark(e.placeInfo, _prevLocInfo));
  if (
    !_dueAdvanceItem
    && _justLeftLandmark
    && retainedEntries.length < _cfg.maxActive
    && !hasPrevInActiveOrRetire
    && !_isOnCooldown(_prevLocInfo)
  ) {
    _captureCandidate = {
      nextKey: _pickNextEventKey(),
      landmark: _prevLocInfo.canonical || _prevLocInfo.landmark,
      rawLandmark: _prevLocInfo.landmark,
    };
  }

  // 4.3b 同地标驻留期每 5 轮轻扫（免疫滚动隐藏楼层，趁早期伏笔被隐藏前锁进潜伏槽；与其余重型更新及兄弟写盘错峰严格互斥）
  const hasCurInActiveOrRetire = _activeEntries.some((e) => _isSameLandmark(e.placeInfo, _currentLocInfo));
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
    && _currentLocInfo.normLandmark
    && !_currentLocInfo.isRegionOnly
    && retainedEntries.length < _cfg.maxActive
    && !hasCurInActiveOrRetire
    && !_isOnCooldown(_currentLocInfo)
    && _totalUserTurns >= _cfg.stayScanIntervalTurns
    && (_totalUserTurns % _cfg.stayScanIntervalTurns === 0)
  ) {
    _stayScanCandidate = {
      nextKey: _pickNextEventKey(),
      landmark: _currentLocInfo.canonical || _currentLocInfo.landmark,
      rawLandmark: _currentLocInfo.landmark,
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
