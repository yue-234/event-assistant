// === 15-upstream-yield.js：防御性只读礼让原卡主线、封闭信号、事件链、《任务助手》高优期及兄弟重型写盘错峰 ===
let _upstreamYield = _mainEventActive;
let _deferOffstageAdvance = false;

const _sameUpstreamChar = (name, set) => {
  if (!name || !set || !set.size) return false;
  if (set.has(name)) return true;
  const shortName = name.split(/[·•・\s]/)[0];
  if (shortName && set.has(shortName)) return true;
  for (const item of set) {
    if (item.split(/[·•・\s]/)[0] === shortName && shortName.length >= 2) return true;
  }
  return false;
};

const _isRelationDead = (rel) => {
  if (!rel || typeof rel !== 'object') return false;
  const rawHp = rel['生命值'] ?? rel['HP'] ?? rel['hp'];
  if (rawHp === undefined || rawHp === null || rawHp === '') return false;
  let hpNum = NaN;
  if (typeof rawHp === 'number') {
    hpNum = rawHp;
  } else {
    const m = _txt(rawHp).trim().match(/^(-?\d+(?:\.\d+)?)/);
    if (m) hpNum = Number(m[1]);
  }
  if (!Number.isFinite(hpNum) || hpNum > 0) return false;
  const eff = _obj(rel['状态效果']);
  for (const k of Object.keys(eff)) {
    if (/昏迷|濒死|假死|休克/.test(k)) return false;
  }
  return true;
};

if (!_upstreamYield) {
  try {
    // 0) 原卡封闭信号事件（如《瓷化密室》进行中，未占 事件.开启 但玩家被困密室）
    const sigRaw = _evRoot['信号'];
    if (Array.isArray(sigRaw)) {
      const sigSet = new Set(sigRaw.map((x) => _txt(x).trim()).filter(Boolean));
      if (sigSet.has('密室_in_event') && !sigSet.has('密室_completed')) {
        _upstreamYield = true;
      }
    } else if (sigRaw && typeof sigRaw === 'object') {
      if (sigRaw['密室_in_event'] === true && sigRaw['密室_completed'] !== true) {
        _upstreamYield = true;
      }
    }

    const qb = _obj(_evRoot['任务情报板']);

    // 1) 事件链钩子礼让（qa_event_hooks / 事件链配置，兼容 quietZone、noCache 与空对象回退）
    const hasYieldHook = (rawHooks) => {
      const hooks = _parseJsonObj(rawHooks);
      for (const [hid, rawCfg] of Object.entries(hooks)) {
        if (!hid || _unsafeKeys.has(hid)) continue;
        const cfg = _obj(rawCfg);
        if (cfg.active !== true) continue;
        if (cfg.yieldMainBoard === true || cfg.quietZone === true) return true;
        const st = _obj(cfg.story);
        if (st.yield === true) return true;
      }
      return false;
    };
    let localHooks = null;
    try {
      if (typeof getvar === 'function') {
        const v = _parseJsonObj(getvar('qa_event_hooks', { noCache: true, scope: 'local' }));
        if (Object.keys(v).length) localHooks = v;
      }
    } catch (e) {
      localHooks = null;
    }
    if (!localHooks) {
      try {
        if (typeof getLocalVar === 'function') {
          const v = _parseJsonObj(getLocalVar('qa_event_hooks', { defaults: null }));
          if (Object.keys(v).length) localHooks = v;
        }
      } catch (e) {
        localHooks = null;
      }
    }
    if (hasYieldHook(localHooks) || hasYieldHook(qb['事件链配置'])) {
      _upstreamYield = true;
    }

    // 2) 《任务助手》剧情篇章进行中（排除 分道: true 玩家分头游历期，避免长期瘫痪）
    if (!_upstreamYield) {
      const story = _obj(qb['剧情']);
      const storyActive = _obj(story['进行中']);
      const storyHeroObj = _obj(storyActive['主角']);
      const storyHasActive = storyActive['分道'] !== true && !!(
        _txt(storyActive['标题']).trim()
        || _txt(storyActive['id']).trim()
        || _txt(storyActive['编号']).trim()
        || _txt(storyActive['主角名']).trim()
        || _txt(storyActive['主角']).trim()
        || _txt(storyHeroObj['姓名']).trim()
        || _txt(storyHeroObj['名字']).trim()
      );
      if (storyHasActive) _upstreamYield = true;
    }

    // 3) 《任务助手》高阶羁绊进行中（50 / 100 档，兼容简称匹配已关闭/已退场/结案100）
    if (!_upstreamYield) {
      const bond = _obj(qb['羁绊']);
      const bondAct = _obj(bond['进行中']);
      const bondChar = _txt(bondAct['角色']).trim();
      const tierRaw = _txt(bondAct['档位']).trim();
      const tier = (bondAct['档位'] === 100 || /100|终章|归宿/.test(tierRaw))
        ? 100
        : ((bondAct['档位'] === 50 || /50|破冰|溯心/.test(tierRaw)) ? 50 : 0);
      const toSet = (arr) => new Set(Array.isArray(arr) ? arr.map((x) => _txt(x).trim()).filter(Boolean) : []);
      const disabledSet = toSet(bond['已关闭']);
      const retiredSet = toSet(bond['已退场']);
      const done100Set = toSet(bond['结案100']);
      if (
        bondChar
        && tier > 0
        && !_sameUpstreamChar(bondChar, disabledSet)
        && !_sameUpstreamChar(bondChar, retiredSet)
        && !(tier === 100 && _sameUpstreamChar(bondChar, done100Set))
      ) {
        _upstreamYield = true;
      }
    }

    // 4) 《任务助手》多方竞速暂存待揭晓轮（排除野外/隔绝暂存期与不在 /任务列表 的孤儿残留键）
    const isWildOrQuiet = _currentLocInfo.isQuietSpace
      || (_currentLocInfo.landmark && _corridorOrWildRe.test(_currentLocInfo.landmark));
    if (!_upstreamYield && !isWildOrQuiet) {
      const racePool = _obj(qb['竞速暂存']);
      const taskList = _obj(_sd['任务列表']);
      const hasTaskList = Object.keys(taskList).length > 0;
      for (const [rk, rv] of Object.entries(racePool)) {
        if (!rk || _unsafeKeys.has(rk)) continue;
        if (hasTaskList && !Object.prototype.hasOwnProperty.call(taskList, rk)) continue;
        const item = _obj(rv);
        const lostRaw = item['待失效'];
        const hasLost = Array.isArray(lostRaw)
          ? lostRaw.some((x) => !!_txt(x).trim())
          : !!_txt(lostRaw).trim();
        const rumorRaw = item['待揭晓风声'];
        const hasRumor = Array.isArray(rumorRaw)
          ? rumorRaw.some((x) => !!_txt(x).trim())
          : !!_txt(rumorRaw).trim();
        if (hasLost || hasRumor || item['待失败结案'] === true) {
          _upstreamYield = true;
          break;
        }
      }
    }

    // 5) 兄弟插件重型后台写盘错峰（顺延静默演化与驻留轻扫 1 轮，不影响显现/建档/退池/旧事，且绝不在野外或挂起角色下永久锁死）
    if (!_upstreamYield && !_deferOffstageAdvance) {
      // 5a) 《任务助手》城镇新区域待整板刷新或待重扫（野外/道路/静默空间因任务板故意冻结旧区而不触发错峰）
      if (!isWildOrQuiet && _currentLocInfo.normLandmark && !_currentLocInfo.isRegionOnly) {
        if (qb['待重扫'] === true) {
          _deferOffstageAdvance = true;
        } else {
          const qaAreaRaw = _txt(qb['区域'] || qb['区域名'] || qb['区域键']).trim();
          if (qaAreaRaw) {
            const qaAreaNorm = _normalizeGeoText(qaAreaRaw);
            const curRawNorm = _normalizeGeoText(_currentLocInfo.raw);
            const curCanNorm = _normalizeGeoText(_currentLocInfo.canonical);
            const curLmNorm = _normalizeGeoText(_currentLocInfo.landmark);
            const areaAligned = !!qaAreaNorm && (
              _isSameLandmark(_parsePlace(qaAreaRaw), _currentLocInfo)
              || curRawNorm.includes(qaAreaNorm)
              || curCanNorm.includes(qaAreaNorm)
              || (curLmNorm.length >= 2 && qaAreaNorm.includes(curLmNorm))
            );
            if (!areaAligned) _deferOffstageAdvance = true;
          }
        }
      }

      // 5b) 《群像助手》本轮有离场活跃角色到期推进（过滤已死亡角色、容忍 360/365 历法 ±1 天差，超 3 倍周期自动放手防挂起永久锁死）
      if (!_deferOffstageAdvance && _currentDay) {
        const enRoot = _obj(_evRoot['群像助手']);
        const enActive = _obj(enRoot['活跃']);
        const enCfg = _obj(enRoot['配置']);
        const enBlockedSet = new Set(
          Array.isArray(enCfg['屏蔽']) ? enCfg['屏蔽'].map((x) => _txt(x).trim()).filter(Boolean) : [],
        );
        const enForceAdvance = Array.isArray(enCfg['推进']) ? enCfg['推进'].map((x) => _txt(x).trim()).filter(Boolean) : [];
        const rels = _obj(_sd['关系列表']);
        const hasAnyRels = Object.keys(rels).length > 0;
        if (enForceAdvance.length > 0) {
          _deferOffstageAdvance = true;
        } else {
          for (const [ck, cv] of Object.entries(enActive)) {
            if (!ck || _unsafeKeys.has(ck) || !cv || typeof cv !== 'object' || Array.isArray(cv)) continue;
            if (enBlockedSet.has(ck)) continue;
            const hasRel = Object.prototype.hasOwnProperty.call(rels, ck);
            if (hasAnyRels && !hasRel) continue;
            const rel = hasRel ? _obj(rels[ck]) : {};
            if (rel['在场'] === true || rel['_隐藏'] === true || _isRelationDead(rel)) continue;
            const stage = Number(cv['阶段']) || 1;
            if (stage >= 4) continue;
            const lastDay = _normalizeDay(cv['上次推进日']);
            if (!lastDay) continue;
            const kind = _txt(cv['类型']).trim();
            const cycle = kind === '流动' ? 2 : (kind === '远征' ? 5 : 4);
            const diff = _diffDays(lastDay, _currentDay);
            const sameMonth = lastDay.slice(0, lastDay.lastIndexOf('-')) === _currentDay.slice(0, _currentDay.lastIndexOf('-'));
            const minDiff = sameMonth ? cycle : Math.max(1, cycle - 1);
            if (diff !== null && diff >= minDiff && diff < cycle * 3) {
              _deferOffstageAdvance = true;
              break;
            }
          }
        }
      }
    }
  } catch (e) {
    // 未安装《任务助手》/《群像助手》或上游结构变更时静默降级
  }
}
