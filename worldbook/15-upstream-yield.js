// === 15-upstream-yield.js：防御性只读礼让原卡主线、事件链、《任务助手》高优期及兄弟重型写盘错峰 ===
let _upstreamYield = _mainEventActive;
let _deferOffstageAdvance = false;

if (!_upstreamYield) {
  try {
    const qb = _obj(_evRoot['任务情报板']);

    // 1) 事件链钩子礼让（qa_event_hooks / 事件链配置，兼容 noCache 与 getLocalVar）
    const hasYieldHook = (rawHooks) => {
      const hooks = _parseJsonObj(rawHooks);
      for (const [hid, rawCfg] of Object.entries(hooks)) {
        if (!hid || _unsafeKeys.has(hid)) continue;
        const cfg = _obj(rawCfg);
        if (cfg.active !== true) continue;
        if (cfg.yieldMainBoard === true) return true;
        const st = _obj(cfg.story);
        if (st.yield === true) return true;
      }
      return false;
    };
    let localHooks = null;
    try {
      if (typeof getvar === 'function') {
        localHooks = getvar('qa_event_hooks', { noCache: true, scope: 'local' });
      }
    } catch (e) {
      localHooks = null;
    }
    if (!localHooks) {
      try {
        if (typeof getLocalVar === 'function') {
          localHooks = getLocalVar('qa_event_hooks', { defaults: null });
        }
      } catch (e) {
        localHooks = null;
      }
    }
    if (hasYieldHook(localHooks) || hasYieldHook(qb['事件链配置'])) {
      _upstreamYield = true;
    }

    // 2) 《任务助手》剧情篇章进行中（兼容标题、编号与主角字段）
    if (!_upstreamYield) {
      const story = _obj(qb['剧情']);
      const storyActive = _obj(story['进行中']);
      const storyHeroObj = _obj(storyActive['主角']);
      const storyHasActive = !!(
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

    // 3) 《任务助手》高阶羁绊进行中（50 / 100 档，排除已关闭、已退场与 100 档已结案）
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
        && !disabledSet.has(bondChar)
        && !retiredSet.has(bondChar)
        && !(tier === 100 && done100Set.has(bondChar))
      ) {
        _upstreamYield = true;
      }
    }

    // 4) 《任务助手》多方竞速暂存待揭晓轮（排除空字符串脏元素，避免同轮抢写 Patch）
    if (!_upstreamYield) {
      const racePool = _obj(qb['竞速暂存']);
      for (const [rk, rv] of Object.entries(racePool)) {
        if (!rk || _unsafeKeys.has(rk)) continue;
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

    // 5) 兄弟插件重型后台写盘错峰（顺延静默演化与驻留轻扫 1 轮，不影响显现/建档/退池/旧事，且带防饿死上限）
    if (!_upstreamYield && !_deferOffstageAdvance) {
      // 5a) 《任务助手》跨入新区域待整板刷新（仅当任务情报板已写入有效 区域/区域名 且与当前地点不对齐时错峰，空壳/仅配置对象不误触发）
      const qaAreaRaw = _txt(qb['区域'] || qb['区域名']).trim();
      if (qaAreaRaw && _currentLocInfo.normLandmark) {
        const qaAreaNorm = _normalizeGeoText(qaAreaRaw);
        const curRawNorm = _normalizeGeoText(_currentLocInfo.raw);
        const curCanNorm = _normalizeGeoText(_currentLocInfo.canonical);
        const curLmNorm = _normalizeGeoText(_currentLocInfo.landmark);
        const areaAligned = !!qaAreaNorm && (
          _isSameLandmark(_parsePlace(qaAreaRaw), _currentLocInfo)
          || curRawNorm.includes(qaAreaNorm)
          || curCanNorm.includes(qaAreaNorm)
          || (!_currentLocInfo.isRegionOnly && curLmNorm.length >= 2 && qaAreaNorm.includes(curLmNorm))
        );
        if (!areaAligned) _deferOffstageAdvance = true;
      }

      // 5b) 《群像助手》本轮有离场活跃角色到期推进（对齐其 4 阶段状态机、屏蔽名单与隐藏过滤，避开双后台撞车）
      if (!_deferOffstageAdvance && _currentDay) {
        const enRoot = _obj(_evRoot['群像助手']);
        const enActive = _obj(enRoot['活跃']);
        const enCfg = _obj(enRoot['配置']);
        const enBlockedSet = new Set(
          Array.isArray(enCfg['屏蔽']) ? enCfg['屏蔽'].map((x) => _txt(x).trim()).filter(Boolean) : [],
        );
        const rels = _obj(_sd['关系列表']);
        const hasAnyRels = Object.keys(rels).length > 0;
        for (const [ck, cv] of Object.entries(enActive)) {
          if (!ck || _unsafeKeys.has(ck) || !cv || typeof cv !== 'object' || Array.isArray(cv)) continue;
          if (enBlockedSet.has(ck)) continue;
          const hasRel = Object.prototype.hasOwnProperty.call(rels, ck);
          if (hasAnyRels && !hasRel) continue;
          const rel = hasRel ? _obj(rels[ck]) : {};
          if (rel['在场'] === true || rel['_隐藏'] === true) continue;
          const stage = Number(cv['阶段']) || 1;
          if (stage >= 4) continue;
          const lastDay = _normalizeDay(cv['上次推进日']);
          if (!lastDay) continue;
          const kind = _txt(cv['类型']).trim();
          const cycle = kind === '流动' ? 2 : (kind === '远征' ? 5 : 4);
          const diff = _diffDays(lastDay, _currentDay);
          if (diff !== null && diff >= cycle) {
            _deferOffstageAdvance = true;
            break;
          }
        }
      }
    }
  } catch (e) {
    // 未安装《任务助手》/《群像助手》或上游结构变更时静默降级
  }
}
