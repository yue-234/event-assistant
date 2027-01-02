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
        const bondTierRaw = bondAct['档位'];
        const isBond100 = bondTierRaw === 100 || bondTierRaw === '100' || /100|终章|归宿/.test(_txt(bondTierRaw));
        const toNameSet = (...lists) => {
          const out = new Set();
          for (const arr of lists) {
            if (!Array.isArray(arr)) continue;
            for (const item of arr) {
              const name = _txt(item).trim();
              if (name && !_unsafeKeys.has(name)) out.add(name);
            }
          }
          return out;
        };
        const done100Set = toNameSet(bond['结案100'], bond['完成100']);
        const disabledSet = toNameSet(bond['已关闭']);
        const retiredSet = toNameSet(bond['已退场']);
        if (
          bondChar
          && isBond100
          && !done100Set.has(bondChar)
          && !disabledSet.has(bondChar)
          && !retiredSet.has(bondChar)
        ) {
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
        if (sHasBody && /终局|终幕|结局|收束|最终/.test(sStage) && sAct['分道'] !== true) {
          _upstreamYield = true;
        }
      }
    }
  } catch (e) {
    // 上游结构缺失或变更时静默降级
  }
}

// 仅在建档/同日合并/跳天轻扫轮按需调用：只读提取进行中任务纯标题（上限 6）与本区已有词条短标签（上限 5），常态零遍历 +0 Token
const _collectUpstreamDedup = (targetPlace) => {
  const result = { quests: [], regionTags: [] };
  if (!targetPlace || targetPlace.isQuietSpace) return result;
  try {
    const stripQuestTitle = (raw) => {
      const text = _txt(raw).replace(/[\r\n\t]+/g, ' ').trim();
      if (!text) return '';
      const stripped = text.replace(/[\[【][^\]】]*[\]】]/g, ' ').replace(/\s+/g, ' ').trim();
      const fallback = text.replace(/[\[【\]】]/g, ' ').replace(/\s+/g, ' ').trim();
      return _clip(stripped || fallback, 28);
    };
    const normTitleKey = (raw) => _txt(raw).toLowerCase().replace(/[\s·•・\-—–:：,，。!！?？]/g, '');
    const isTaskClosed = (rawStatus) => {
      const s = _txt(rawStatus).trim();
      if (!s) return false;
      const ratioMatch = s.match(/(?:^|[^\d])(\d{1,3})\s*\/\s*(\d{1,3})(?:$|[^\d])/);
      if (ratioMatch && Number(ratioMatch[1]) < Number(ratioMatch[2])) return false;
      if (/进行中|执行中|追踪中|调查中|探索中|推进中|待提交|待交付|待领奖|待回报|待处理|待查|尚未完成|未完成|未结案|改去|改道|另寻|继续|下一步|下一阶段/.test(s)) {
        return false;
      }
      if (/阶段完成|第一阶段|第二阶段|第三阶段|部分完成/.test(s) && !/全部完成|彻底完成|已结案|彻底失败/.test(s)) return false;
      if (/^(?:完成|完结|结案|结束|关闭|失败|放弃|取消|作废)$/.test(s)) return true;
      return /已完成|已完结|已结案|已结束|已关闭|已失败|已放弃|已取消|已中止|已失效|已过期|任务完成|任务失败|委托完成|委托失败|彻底失败|全线失败/.test(s);
    };
    // 分级匹配目标区域：3=精确同地标，2=直属省级大区键本身，1=同省其他具体地标，0=不匹配（绝不放行父级帝国/国家祖先链）
    const matchTargetAreaRank = (rawAreaText) => {
      const areaText = _txt(rawAreaText).trim();
      if (!areaText || areaText === '世界') return 0;
      const p = _parsePlace(areaText);
      if (p.isQuietSpace) return 0;
      if (_isSameLandmark(p, targetPlace)) return 3;
      const normRaw = _normalizeGeoText(areaText);
      if (targetPlace.normLandmark && normRaw === targetPlace.normLandmark) return 3;
      if (targetPlace.normRegion) {
        if (p.isRegionOnly && p.normLandmark && p.normLandmark === targetPlace.normRegion) return 2;
        if (normRaw && normRaw === targetPlace.normRegion) return 2;
        if (p.normRegion && p.normRegion === targetPlace.normRegion) return 1;
      }
      return 0;
    };

    const questSeen = new Set();
    const pushQuest = (rawTitle) => {
      if (result.quests.length >= 6) return;
      const clean = stripQuestTitle(rawTitle);
      const key = normTitleKey(clean);
      if (!clean || !key || questSeen.has(key)) return;
      questSeen.add(key);
      result.quests.push(clean);
    };

    const activeFormalNorms = new Set();
    const closedFormalNorms = new Set();
    const formalEntries = [];
    const formalTasksObj = _obj(_sd['任务列表']);
    for (const [rawKey, rawVal] of Object.entries(formalTasksObj)) {
      if (!rawKey || _unsafeKeys.has(rawKey)) continue;
      const val = _obj(rawVal);
      const clean = stripQuestTitle(rawKey);
      const normKey = normTitleKey(clean);
      if (isTaskClosed(val['状态'])) {
        if (normKey) closedFormalNorms.add(normKey);
        continue;
      }
      if (normKey) activeFormalNorms.add(normKey);
      formalEntries.push({ rawKey, clean, normKey, val });
    }

    const qb = _obj(_evRoot['任务情报板']);
    const storyAct = _obj(_obj(qb['剧情'])['进行中']);
    const storyTitle = _txt(storyAct['标题']).trim();

    const buildLookupSets = (arr) => {
      const rawSet = new Set();
      const normSet = new Set();
      if (Array.isArray(arr)) {
        for (const item of arr) {
          const s = _txt(item).trim();
          if (!s) continue;
          rawSet.add(s);
          const nk = normTitleKey(stripQuestTitle(s));
          if (nk) normSet.add(nk);
        }
      }
      return { rawSet, normSet };
    };
    const hitLookup = (sets, normKey, rawTitle, rawKey, itemId) => (
      sets.normSet.has(normKey)
      || sets.rawSet.has(rawTitle)
      || (!!rawKey && sets.rawSet.has(rawKey))
      || (!!itemId && sets.rawSet.has(itemId))
    );
    const intentSets = buildLookupSets(qb['意向']);
    const everSets = buildLookupSets(qb['曾接取']);
    const ignoredSets = buildLookupSets(qb['忽略']);
    const boardAreaText = _txt(qb['区域'] || qb['区域名'] || qb['区域键']).trim();
    const boardAreaRank = matchTargetAreaRank(boardAreaText);
    const rawBoardList = qb['列表'];
    const boardEntries = [];
    if (Array.isArray(rawBoardList)) {
      for (const item of rawBoardList) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          boardEntries.push({ rawKey: '', item });
        }
      }
    } else if (rawBoardList && typeof rawBoardList === 'object') {
      for (const [k, v] of Object.entries(rawBoardList)) {
        if (!k || _unsafeKeys.has(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
        boardEntries.push({ rawKey: _txt(k).trim(), item: v });
      }
    }

    // 任务分桶：剧情进行中 > 本城/本省已接正式任务 > 已锁定/本区已接 > 本城主线 > 本城支线 > 跨省/无地点进行中正式任务 > 本省主线/支线 > 同省邻镇
    const lockedOrLocalAcceptedTitles = [];
    const acceptedRemoteTitles = [];
    const exactMainTitles = [];
    const exactOtherTitles = [];
    const regionMainTitles = [];
    const provOtherTitles = [];
    const siblingOtherTitles = [];
    const boardLocalNormRanks = new Map();

    for (const { rawKey, item } of boardEntries) {
      const rawTitle = _txt(item['标题']).trim();
      if (!rawTitle) continue;
      if (isTaskClosed(item['状态'])) continue;
      const clean = stripQuestTitle(rawTitle);
      const normKey = normTitleKey(clean);
      if (!normKey || closedFormalNorms.has(normKey)) continue;
      const itemId = _txt(item['id'] || item['编号']).trim();
      const isAccepted = item['已接取'] === true
        || item.accepted === true
        || activeFormalNorms.has(normKey);
      // 过滤已结案移除残留（曾接取但不在当前任务列表）与玩家明确忽略的未接项
      if (!isAccepted && (
        hitLookup(everSets, normKey, rawTitle, rawKey, itemId)
        || hitLookup(ignoredSets, normKey, rawTitle, rawKey, itemId)
      )) {
        continue;
      }
      const itemAreaText = _txt(item['地点'] || item['地标'] || item['区域'] || item['区域名']).trim();
      const areaRank = itemAreaText ? matchTargetAreaRank(itemAreaText) : boardAreaRank;
      if (areaRank > 0) {
        const prevRank = boardLocalNormRanks.get(normKey) || 0;
        if (areaRank > prevRank) boardLocalNormRanks.set(normKey, areaRank);
      }
      const isLocked = item['已锁定'] === true
        || item.locked === true
        || item['意向'] === true
        || item.intent === true
        || hitLookup(intentSets, normKey, rawTitle, rawKey, itemId);
      if (isLocked || (isAccepted && areaRank > 0)) {
        lockedOrLocalAcceptedTitles.push(rawTitle);
        continue;
      }
      if (isAccepted) {
        acceptedRemoteTitles.push(rawTitle);
        continue;
      }
      if (areaRank <= 0) continue;
      const isMainCat = /主线|剧情/.test(_txt(item['类别']));
      if (areaRank === 3) {
        if (isMainCat) exactMainTitles.push(rawTitle);
        else exactOtherTitles.push(rawTitle);
      } else if (isMainCat) {
        regionMainTitles.push(rawTitle);
      } else if (areaRank === 2) {
        provOtherTitles.push(rawTitle);
      } else {
        siblingOtherTitles.push(rawTitle);
      }
    }

    const formalLocalExactTitles = [];
    const formalLocalRegionTitles = [];
    const formalOtherTitles = [];
    for (const fe of formalEntries) {
      const fAreaText = _txt(fe.val['地点'] || fe.val['地标'] || fe.val['区域'] || fe.val['区域名']).trim();
      let fRank = fAreaText ? matchTargetAreaRank(fAreaText) : 0;
      const bRank = boardLocalNormRanks.get(fe.normKey) || 0;
      if (bRank > fRank) fRank = bRank;
      if (fRank < 3 && targetPlace.normLandmark && targetPlace.normLandmark.length >= 2) {
        const normClean = _normalizeGeoText(fe.clean);
        if (normClean && normClean.includes(targetPlace.normLandmark)) fRank = 3;
      }
      if (fRank >= 3) formalLocalExactTitles.push(fe.rawKey);
      else if (fRank >= 1) formalLocalRegionTitles.push(fe.rawKey);
      else formalOtherTitles.push(fe.rawKey);
    }

    for (const bucket of [
      storyTitle ? [storyTitle] : [],
      formalLocalExactTitles,
      formalLocalRegionTitles,
      lockedOrLocalAcceptedTitles,
      exactMainTitles,
      exactOtherTitles,
      formalOtherTitles,
      acceptedRemoteTitles,
      regionMainTitles,
      provOtherTitles,
      siblingOtherTitles,
    ]) {
      for (const title of bucket) {
        if (result.quests.length >= 6) break;
        pushQuest(title);
      }
      if (result.quests.length >= 6) break;
    }

    // 区域词条短标签三档收集：精确同地标 > 直属省级大区键 > 同省其他城镇兜底，防止长局旧城词条挤爆本城名额
    const aftermathRoot = _obj(qb['余波']);
    const tagBuckets = { 3: [], 2: [], 1: [] };
    for (const [areaKey, rawItems] of Object.entries(aftermathRoot)) {
      if (!areaKey || _unsafeKeys.has(areaKey) || areaKey === '世界') continue;
      const rank = matchTargetAreaRank(areaKey);
      if (rank <= 0) continue;
      const arr = Array.isArray(rawItems) ? rawItems : (typeof rawItems === 'string' ? [rawItems] : []);
      for (const entry of arr) {
        const text = typeof entry === 'string'
          ? entry
          : _txt(_obj(entry)['标签'] || _obj(entry)['标题'] || _obj(entry)['文本'] || _obj(entry)['内容']);
        const m = text.match(/【([^】]{1,16})】/);
        if (!m) continue;
        const inner = m[1].trim();
        if (inner) tagBuckets[rank].push(`【${inner}】`);
      }
    }
    const tagSeen = new Set();
    for (const rank of [3, 2, 1]) {
      for (const shortTag of tagBuckets[rank]) {
        if (result.regionTags.length >= 5) break;
        if (tagSeen.has(shortTag)) continue;
        tagSeen.add(shortTag);
        result.regionTags.push(shortTag);
      }
      if (result.regionTags.length >= 5) break;
    }
  } catch (e) {
    return { quests: [], regionTags: [] };
  }
  return result;
};
