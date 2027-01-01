// === 15-upstream-yield.js：防御性只读礼让原卡主线、封闭信号与事件链显式钩子 ===
let _upstreamYield = _mainEventActive;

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

    // 1) 事件链显式钩子礼让（qa_event_hooks / 事件链配置，兼容对象与数组、quietZone、noCache 与三层回退）
    if (!_upstreamYield) {
      const qb = _obj(_evRoot['任务情报板']);
      const parseHookEntries = (rawHooks) => {
        let parsed = rawHooks;
        if (typeof parsed === 'string') {
          const trimmed = parsed.trim();
          if (!trimmed) return [];
          try {
            parsed = JSON.parse(trimmed);
          } catch (e) {
            return [];
          }
        }
        if (Array.isArray(parsed)) return parsed;
        if (parsed && typeof parsed === 'object') {
          const list = [];
          for (const [hid, rawCfg] of Object.entries(parsed)) {
            if (!hid || _unsafeKeys.has(hid)) continue;
            list.push(rawCfg);
          }
          return list;
        }
        return [];
      };
      const hasYieldHook = (rawHooks) => {
        for (const rawCfg of parseHookEntries(rawHooks)) {
          const cfg = _obj(rawCfg);
          if (cfg.active !== true) continue;
          if (cfg.yieldMainBoard === true || cfg.quietZone === true) return true;
          const st = _obj(cfg.story);
          if (st.yield === true) return true;
        }
        return false;
      };
      const isPresentRaw = (v) => v !== undefined && v !== null && v !== '';
      let localHooks = null;
      let hasFreshLocalHooks = false;
      try {
        if (typeof getvar === 'function') {
          const v = getvar('qa_event_hooks', { noCache: true, scope: 'local' });
          if (isPresentRaw(v)) {
            localHooks = v;
            hasFreshLocalHooks = true;
          }
        }
      } catch (e) {
        localHooks = null;
      }
      if (!hasFreshLocalHooks) {
        try {
          if (typeof getLocalVar === 'function') {
            const v = getLocalVar('qa_event_hooks', { defaults: null });
            if (isPresentRaw(v)) {
              localHooks = v;
              hasFreshLocalHooks = true;
            }
          }
        } catch (e) {
          localHooks = null;
        }
      }
      if (!hasFreshLocalHooks) {
        try {
          if (typeof SillyTavern === 'object' && SillyTavern && typeof SillyTavern.getContext === 'function') {
            const ctx = SillyTavern.getContext();
            const vars = _obj(_obj(ctx && ctx.chatMetadata)['variables']);
            if (isPresentRaw(vars['qa_event_hooks'])) localHooks = vars['qa_event_hooks'];
          }
        } catch (e) {
          localHooks = null;
        }
      }
      if (hasYieldHook(localHooks) || hasYieldHook(qb['事件链配置'])) {
        _upstreamYield = true;
      }

      // 2) 对齐《群像助手》极短高潮护航：只读礼让《任务助手》100 档羁绊进行中与剧情终局（非分道）
      if (!_upstreamYield) {
        const bond = _obj(qb['羁绊']);
        const bondAct = _obj(bond['进行中']);
        const bondChar = _txt(bondAct['角色']).trim();
        const bondTierNum = Number(_txt(bondAct['档位']).replace(/[^\d]/g, ''));
        const done100Raw = Array.isArray(bond['完成100']) ? bond['完成100'] : [];
        const done100Set = new Set(done100Raw.map((x) => _txt(x).trim()).filter(Boolean));
        if (bondChar && bondTierNum === 100 && !done100Set.has(bondChar)) {
          _upstreamYield = true;
        }
      }
      if (!_upstreamYield) {
        const story = _obj(qb['剧情']);
        const sAct = _obj(story['进行中']);
        const sHeroObj = _obj(sAct['主角']);
        const sHasBody = !!(
          _txt(sAct['标题']).trim()
          || _txt(sHeroObj['姓名']).trim()
          || _txt(sHeroObj['名字']).trim()
          || _txt(sAct['主角名']).trim()
        );
        const sStage = _txt(sAct['阶段']).trim();
        if (sHasBody && /终局/.test(sStage) && sAct['分道'] !== true) {
          _upstreamYield = true;
        }
      }
    }
  } catch (e) {
    // 上游结构缺失或变更时静默降级
  }
}
