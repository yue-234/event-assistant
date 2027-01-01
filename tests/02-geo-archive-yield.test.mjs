import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFloorMsg, renderWorldbook } from './helpers.mjs';

function makeState(day, loc, ea = {}, extra = {}) {
  return {
    世界: { 时间: day, 地点: loc },
    事件: { 事件助手: ea, ...(extra.事件 || {}) },
    主角: extra.主角 || { 状态效果: {} },
    关系列表: extra.关系列表 || {},
  };
}

test('真实原卡 4 层地理树（含 continent 根与 is_geographic:false）不坍塌，大道保留更细地标且单段大区不误判同地标', () => {
  const realGeo = {
    places: [
      { id: 'continent', name: '大陆', parent: null },
      { id: 'non_geo', name: '某虚拟节点', parent: 'continent', is_geographic: false },
      { id: 'augustium_empire', name: '奥古斯提姆帝国', parent: 'continent' },
      { id: 'solentis_kingdom', name: '索伦蒂斯王国', parent: 'continent' },
      { id: 'redhill_province', name: '红丘省', parent: 'augustium_empire', keywords: ['红丘'] },
      { id: 'silverfrost_province', name: '银霜省', parent: 'augustium_empire' },
      { id: 'road_ne', name: '东北大道', parent: 'redhill_province' },
      { id: 'windmill_town', name: '风车镇', parent: 'redhill_province', keywords: ['风车'] },
      { id: 'frostport_town', name: '霜港镇', parent: 'silverfrost_province' },
      { id: 'seabreeze_port', name: '海风港', parent: 'solentis_kingdom' },
    ],
  };

  // 1) 同帝国不同省（银霜省霜港镇 vs 红丘省风车镇）与跨国（索伦蒂斯海风港）泛问均不跨省串戏
  const crossProvSd = makeState('复兴纪元488年-3月-10日', '银霜省-霜港镇-酒馆', {
    活跃: {},
    历史: [
      { 地标: '红丘省-风车镇', 摘要: '镇外水车修缮完毕恢复磨面', 日期: '复兴纪元488年-2月-1日' },
    ],
  });
  assert.equal(
    renderWorldbook({
      statData: crossProvSd,
      localVars: { runtime_geo_compact_data: realGeo },
      chat: [
        makeFloorMsg({ isUser: false, mes: '霜港镇海风凛冽。', statData: crossProvSd }),
        makeFloorMsg({ isUser: true, mes: '之前那件事后来怎么样了？' }),
      ],
    }).plot,
    '',
  );

  // 1b) 命中行省容器节点时：保留行省为 region，且不把带“驿站/码头”后缀的省下独立地标吞成省名
  const prevPostSd = makeState('复兴纪元488年-1月-2日', '红丘省-北境驿站', {});
  const curDockSd = makeState('复兴纪元488年-1月-2日', '红丘省-南境码头', {});
  const rPost = renderWorldbook({
    statData: curDockSd,
    localVars: { runtime_geo_compact_data: realGeo },
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开北境驿站。', statData: prevPostSd }),
      makeFloorMsg({ isUser: true, mes: '一路向南去南境码头。' }),
      makeFloorMsg({ isUser: false, mes: '抵达南境码头。', statData: curDockSd }),
      makeFloorMsg({ isUser: true, mes: '歇口气。' }),
    ],
  });
  assert.match(rPost.update, /红丘省-北境驿站/);
  assert.doesNotMatch(rPost.update, /奥古斯提姆帝国-红丘省/);

  // 1c) 身处索伦蒂斯王国海风港泛问“之前怎么样了？”：绝不因共享 continent 根而跨国捞出奥古斯提姆帝国风车镇的旧事
  const crossCountrySd = makeState('复兴纪元488年-3月-10日', '海风港-酒馆', {
    活跃: {},
    历史: [
      { 地标: '红丘省-风车镇', 摘要: '镇外水车修缮完毕恢复磨面', 日期: '复兴纪元488年-2月-1日' },
    ],
  });
  const rCross = renderWorldbook({
    statData: crossCountrySd,
    localVars: { runtime_geo_compact_data: realGeo },
    chat: [
      makeFloorMsg({ isUser: false, mes: '海风港海风微咸。', statData: crossCountrySd }),
      makeFloorMsg({ isUser: true, mes: '之前那件事后来怎么样了？' }),
    ],
  });
  assert.equal(rCross.plot, '');

  // 2) 省略省名“风车镇-酒馆”与无图谱时期存档“红丘省-风车镇”准确判为同地标
  const sameTownSd = makeState('复兴纪元488年-3月-10日', '风车镇-酒馆', {
    活跃: {
      evt_01: {
        地标: '红丘省-风车镇',
        状态: '发展',
        主题: '商街戒备',
        现状: '商街铺面加锁盘问生客',
        上次推进日: '复兴纪元488年-3月-5日',
        已显现: false,
      },
    },
  });
  const rSame = renderWorldbook({
    statData: sameTownSd,
    localVars: { runtime_geo_compact_data: realGeo },
    chat: [
      makeFloorMsg({ isUser: false, mes: '推门走进酒馆。', statData: sameTownSd }),
      makeFloorMsg({ isUser: true, mes: '点一杯麦酒。' }),
    ],
  });
  assert.match(rSame.plot, /商街铺面加锁盘问生客/);

  // 3) 省略省名的“东北大道-赤叶林带东段”离开后，图谱查出的红丘省绝不被“东北大道”覆盖，且保留更细地标“赤叶林带东段”
  const prevForestSd = makeState('复兴纪元488年-1月-2日', '东北大道-赤叶林带东段', {});
  const curTownSd = makeState('复兴纪元488年-1月-2日', '风车镇', {});
  const rForest = renderWorldbook({
    statData: curTownSd,
    localVars: { runtime_geo_compact_data: realGeo },
    chat: [
      makeFloorMsg({ isUser: false, mes: '在林带停下片刻。', statData: prevForestSd }),
      makeFloorMsg({ isUser: true, mes: '直接去风车镇。' }),
      makeFloorMsg({ isUser: false, mes: '来到风车镇。', statData: curTownSd }),
      makeFloorMsg({ isUser: true, mes: '找地方落脚。' }),
    ],
  });
  assert.match(rForest.update, /红丘省-赤叶林带东段/);
  assert.doesNotMatch(rForest.update, /东北大道-赤叶林带东段/);

  // 4) 单段大区“红丘省”不与 3 段路径“奥古斯提姆帝国-红丘省-风车镇”误判为同地标
  const regionOnlySd = makeState('复兴纪元488年-3月-10日', '红丘省', {
    活跃: {
      evt_01: {
        地标: '奥古斯提姆帝国-红丘省-风车镇',
        状态: '发展',
        主题: '商街戒备',
        现状: '商街铺面加锁盘问生客',
        上次推进日: '复兴纪元488年-3月-5日',
        已显现: false,
      },
    },
  });
  const rRegionOnly = renderWorldbook({
    statData: regionOnlySd,
    localVars: { runtime_geo_compact_data: realGeo },
    chat: [
      makeFloorMsg({ isUser: false, mes: '行进在红丘省境。', statData: regionOnlySd }),
      makeFloorMsg({ isUser: true, mes: '继续赶路。' }),
    ],
  });
  assert.equal(rRegionOnly.plot, '');

  // 5) 城镇内常见子点（市集、商街、药剂铺、地下室等）正确归属至所属城镇，不被误裁为独立地标
  for (const [subLoc, nextLoc, expectCity] of [
    ['红丘省-红叶镇-市集', '红丘省-风车镇-镇口', '红丘省-红叶镇'],
    ['红丘省-风车镇-商街', '红丘省-红叶镇-镇口', '红丘省-风车镇'],
    ['红丘省-红叶镇-药剂铺', '红丘省-风车镇-镇口', '红丘省-红叶镇'],
  ]) {
    const pSd = makeState('复兴纪元488年-1月-2日', subLoc, {});
    const cSd = makeState('复兴纪元488年-1月-2日', nextLoc, {});
    const subRes = renderWorldbook({
      statData: cSd,
      localVars: { runtime_geo_compact_data: realGeo },
      chat: [
        makeFloorMsg({ isUser: false, mes: '离开原地。', statData: pSd }),
        makeFloorMsg({ isUser: true, mes: '赶路去下个镇。' }),
        makeFloorMsg({ isUser: false, mes: '到达新镇。', statData: cSd }),
        makeFloorMsg({ isUser: true, mes: '歇脚。' }),
      ],
    });
    assert.ok(subRes.update.includes(`「${expectCity}」`), `预期归属 ${expectCity}，实际未命中：${subLoc}`);
  }
});

test('原卡每月固定 30 天历法（2月30日→3月1日 = 1天）不误清冷却、不输出负天数', () => {
  const sd = makeState('复兴纪元488年-3月-1日', '红丘省-红叶镇', {
    活跃: {
      evt_01: {
        地标: '红丘省-黑松谷',
        状态: '萌芽',
        主题: '矿脉异动',
        现状: '谷口有异常足迹',
        上次推进日: '复兴纪元488年-2月-27日',
        已显现: true,
      },
    },
    冷却: {
      '红丘省-白石村': '复兴纪元488年-2月-30日',
    },
    历史: [
      { 地标: '红丘省-红叶镇', 摘要: '昨日集市风波平息', 日期: '复兴纪元488年-2月-30日' },
    ],
  });
  // 2月27日 → 3月1日 按每月30天 = 4天（恰好到期推进）；2月30日 → 3月1日 = 1天（冷却不应过期被清理，旧事显示已过约1天）
  const res = renderWorldbook({
    statData: sd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '初春清晨。', statData: sd }),
      makeFloorMsg({ isUser: true, mes: '之前集市那事后来怎么样了？' }),
    ],
  });
  assert.match(res.plot, /周边城镇风声续写/);
  assert.match(res.update, /本轮周边风声续写条件同步/);
  assert.match(res.update, /已过 4 天/);
  assert.doesNotMatch(res.update, /过期冷却清理/);
  assert.match(res.plot, /已过约1天/);
  assert.doesNotMatch(res.plot, /已过约-/);
});

test('历史双层语义抓回：同大区口语最多 3 条；老家有历史时指名外省历史不被短路饿死；三级时间衰减准确', () => {
  const archive = [
    { 地标: '红丘省-赤叶林带东段', 摘要: '开春巡林队查封北岔私运点，盘查已撤，岔口留一废棚', 日期: '复兴纪元488年-1月-10日' },
    { 地标: '红丘省-红叶镇', 摘要: '商街失窃风波平息，铺面多添了门栓与巡夜', 日期: '复兴纪元488年-3月-20日' },
    { 地标: '红丘省-白石村', 摘要: '石桥修缮完毕，商车通行顺畅许多', 日期: '复兴纪元488年-4月-25日' },
    { 地标: '红丘省-黑松谷', 摘要: '早先矿道塌方已清理重开', 日期: '复兴纪元488年-4月-28日' },
    { 地标: '青风省-渡口镇', 摘要: '盐船冰封延误结束，盐价回落至常价', 日期: '复兴纪元488年-2月-1日' },
  ];

  // 1) 身处红丘省红叶镇口语泛问：同大区 4 条截断至多 3 条，且含 <30天 与 30~90天 衰减文案
  const sdLocal = makeState('复兴纪元488年-5月-5日', '红丘省-红叶镇-酒馆', { 活跃: {}, 历史: archive });
  const rAsk = renderWorldbook({
    statData: sdLocal,
    chat: [
      makeFloorMsg({ isUser: false, mes: '酒馆里三三两两坐着人。', statData: sdLocal }),
      makeFloorMsg({ isUser: true, mes: '老板，之前那个林子里的事情后来怎么样了？' }),
    ],
  });
  assert.match(rAsk.plot, /地方历史参考/);
  assert.equal(rAsk.plot.split('\n').filter((l) => l.trim().startsWith('- [')).length, 3);
  assert.doesNotMatch(rAsk.plot, /青风省-渡口镇/);
  assert.match(rAsk.plot, /外来者与过客大多不知情或已经淡忘/);
  assert.match(rAsk.plot, /近期刚落定/);

  // 2) 身处已有旧事的红丘省红叶镇，指名发问外省“渡口镇盐船”：跨大区精准命中绝不被同大区 0 命中短路饿死！
  const rAskOtherProv = renderWorldbook({
    statData: sdLocal,
    chat: [
      makeFloorMsg({ isUser: false, mes: '酒馆里三三两两坐着人。', statData: sdLocal }),
      makeFloorMsg({ isUser: true, mes: '听说青风省渡口镇那批盐船之前延误了，现在怎么样了？' }),
    ],
  });
  assert.match(rAskOtherProv.plot, /青风省-渡口镇/);
  assert.doesNotMatch(rAskOtherProv.plot, /红丘省-白石村/);
  assert.equal(rAskOtherProv.plot.split('\n').filter((l) => l.trim().startsWith('- [')).length, 1);

  // 3) >90 天陈年往事衰减文案（1月10日→5月5日 = 115天）
  const sdOld = makeState('复兴纪元488年-5月-5日', '红丘省-红叶镇-酒馆', {
    活跃: {},
    历史: [archive[0]],
  });
  const rOld = renderWorldbook({
    statData: sdOld,
    chat: [
      makeFloorMsg({ isUser: false, mes: '酒馆里很安静。', statData: sdOld }),
      makeFloorMsg({ isUser: true, mes: '老板，年初那个林子里的事还记得吗？' }),
    ],
  });
  assert.match(rOld.plot, /红丘省-赤叶林带东段/);
  assert.match(rOld.plot, /自然淡忘，而不是刻意隐瞒/);

  // 4) 同大区无询问/回顾信号且无词根命中（含裸问号日常问价）：+0 Token
  const rQuiet = renderWorldbook({
    statData: sdOld,
    chat: [
      makeFloorMsg({ isUser: false, mes: '酒馆里很安静。', statData: sdOld }),
      makeFloorMsg({ isUser: true, mes: '老板，这盘炖牛肉多少钱？' }),
    ],
  });
  assert.equal(rQuiet.plot, '');
});

test('历史满 100 条同轮退池 2 条时，精确生成 2 条 FIFO remove /0 并先删后插', () => {
  const hundred = Array.from({ length: 100 }, (_, i) => ({
    地标: `红丘省-地标${i + 1}`,
    摘要: `历史收场记录${i + 1}`,
    日期: '复兴纪元488年-1月-1日',
  }));
  const sd = makeState('复兴纪元488年-2月-1日', '红丘省-红叶镇', {
    活跃: {
      evt_01: {
        地标: '红丘省-红叶镇',
        状态: '余波',
        主题: '集市修缮',
        现状: '新摊位全部落成并恢复如常',
        上次推进日: '复兴纪元488年-1月-28日',
        已显现: true,
      },
      evt_02: {
        地标: '红丘省-白石村',
        状态: '余波',
        主题: '石桥翻新',
        现状: '新石桥通车如常',
        上次推进日: '复兴纪元488年-1月-28日',
        已显现: true,
      },
    },
    历史: hundred,
  });
  const res = renderWorldbook({
    statData: sd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '集市热闹非凡。', statData: sd }),
      makeFloorMsg({ isUser: true, mes: '四处看看。' }),
    ],
  });
  const removeMatches = res.update.match(/"op":"remove","path":"\/事件\/事件助手\/历史\/0"/g) || [];
  const insertMatches = res.update.match(/"op":"insert","path":"\/事件\/事件助手\/历史\/-"/g) || [];
  assert.equal(removeMatches.length, 2);
  assert.equal(insertMatches.length, 2);
  assert.ok(res.update.indexOf('/历史/0') < res.update.indexOf('/历史/-'));
});

test('硬避让：战斗态（含末尾 AI 战报）、原卡主线、封闭信号与事件链显式钩子双条目全静音 +0 Token', () => {
  const baseEa = {
    活跃: {
      evt_01: {
        地标: '红丘省-红叶镇',
        状态: '发展',
        主题: '商街戒备',
        现状: '铺面加锁盘查生客',
        上次推进日: '复兴纪元488年-1月-2日',
        已显现: false,
      },
    },
  };

  const normalSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa);
  const normalChat = [
    makeFloorMsg({ isUser: false, mes: '走进红叶镇。', statData: normalSd }),
    makeFloorMsg({ isUser: true, mes: '去街上看看。' }),
  ];
  assert.notEqual(renderWorldbook({ statData: normalSd, chat: normalChat }).plot, '');

  // 1) 战斗状态效果（直至战斗结束）→ 双静音；日常 3回合中毒不误锁
  const combatEffSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa, {
    主角: { 状态效果: { 肾上腺素: { 剩余时间: '直至战斗结束' } } },
  });
  assert.deepEqual(renderWorldbook({ statData: combatEffSd, chat: normalChat }), { plot: '', update: '' });

  const dailyPoisonSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa, {
    主角: { 状态效果: { 轻微腹痛: { 剩余时间: '3回合' } } },
  });
  assert.notEqual(renderWorldbook({ statData: dailyPoisonSd, chat: normalChat }).plot, '');

  // 2) 战报面板未结算（含末尾直接是 AI 战报楼续写）→ 双静音；已出 {战斗结算} → 恢复正常
  const tailAiCombatChat = [
    makeFloorMsg({ isUser: false, mes: '走进红叶镇。', statData: normalSd }),
    makeFloorMsg({ isUser: true, mes: '拔剑戒备。' }),
    makeFloorMsg({ isUser: false, mes: '{战况总览}\n正在交手', statData: normalSd }),
  ];
  assert.deepEqual(renderWorldbook({ statData: normalSd, chat: tailAiCombatChat }), { plot: '', update: '' });

  const postCombatChat = [
    makeFloorMsg({ isUser: false, mes: '{战况总览}\n交锋结束\n{战斗结算}\n胜利', statData: normalSd }),
    makeFloorMsg({ isUser: true, mes: '收剑进城。' }),
  ];
  assert.notEqual(renderWorldbook({ statData: normalSd, chat: postCombatChat }).plot, '');

  // 3) 原卡主线、封闭信号事件（数组/对象布尔均支持，completed 后恢复）、qa_event_hooks 与 事件链配置 显式钩子全静音
  const mainEvSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa, {
    事件: { 开启: true, 结束: false },
  });
  assert.deepEqual(renderWorldbook({ statData: mainEvSd, chat: normalChat }), { plot: '', update: '' });

  const sealedArrSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa, {
    事件: { 信号: ['密室_in_event'] },
  });
  assert.deepEqual(renderWorldbook({ statData: sealedArrSd, chat: normalChat }), { plot: '', update: '' });

  const sealedObjSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa, {
    事件: { 信号: { 密室_in_event: true } },
  });
  assert.deepEqual(renderWorldbook({ statData: sealedObjSd, chat: normalChat }), { plot: '', update: '' });

  const sealedDoneSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa, {
    事件: { 信号: { 密室_in_event: true, 密室_completed: true } },
  });
  assert.match(renderWorldbook({ statData: sealedDoneSd, chat: normalChat }).plot, /铺面加锁盘查生客/);

  // 对象、数组与 JSON 字符串格式的 qa_event_hooks 均生效；getvar 返回 {} 时绝不回退读取旧缓存 getLocalVar；两者缺失回退 chatMetadata
  assert.deepEqual(
    renderWorldbook({
      statData: normalSd,
      chat: normalChat,
      localVars: { qa_event_hooks: { red_leaf: { active: true, yieldMainBoard: true } } },
    }),
    { plot: '', update: '' },
  );
  assert.deepEqual(
    renderWorldbook({
      statData: normalSd,
      chat: normalChat,
      localVars: { qa_event_hooks: [{ active: true, yieldMainBoard: true }] },
    }),
    { plot: '', update: '' },
  );
  assert.deepEqual(
    renderWorldbook({
      statData: normalSd,
      chat: normalChat,
      localVars: { qa_event_hooks: JSON.stringify([{ active: true, quietZone: true }]) },
    }),
    { plot: '', update: '' },
  );
  assert.match(
    renderWorldbook({
      statData: normalSd,
      chat: normalChat,
      localVars: { qa_event_hooks: {} },
      localVarCache: { qa_event_hooks: { stale: { active: true, quietZone: true } } },
    }).plot,
    /铺面加锁盘查生客/,
  );
  assert.deepEqual(
    renderWorldbook({
      statData: normalSd,
      chat: normalChat,
      localVars: {},
      localVarCache: { qa_event_hooks: { fallback: { active: true, quietZone: true } } },
    }),
    { plot: '', update: '' },
  );
  assert.deepEqual(
    renderWorldbook({
      statData: normalSd,
      chat: normalChat,
      localVars: {},
      localVarCache: {},
      chatMetadataVars: { qa_event_hooks: { meta_arc: { active: true, story: { yield: true } } } },
    }),
    { plot: '', update: '' },
  );

  const hookCfgSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa, {
    事件: { 任务情报板: { 事件链配置: [{ active: true, story: { yield: true } }] } },
  });
  assert.deepEqual(renderWorldbook({ statData: hookCfgSd, chat: normalChat }), { plot: '', update: '' });

  const inactiveHookSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', baseEa, {
    事件: { 任务情报板: { 事件链配置: { dlc_arc: { active: false, quietZone: true } } } },
  });
  assert.match(renderWorldbook({ statData: inactiveHookSd, chat: normalChat }).plot, /铺面加锁盘查生客/);
});

test('三件套精准高潮礼让：100 档羁绊与剧情终局（非分道）静音护航，常态剧情/50档羁绊/竞速/切区与群像均放行', () => {
  const normalChat = [
    { is_user: false, is_system: false, mes: '日常到达镇上。' },
    { is_user: true, is_system: false, mes: '去街上转转。' },
  ];
  const sameProvEvt6d = {
    活跃: {
      evt_01: {
        地标: '红丘省-赤叶林带东段',
        状态: '发展',
        主题: '北岔私运盘查',
        现状: '林务巡逻设卡',
        上次推进日: '复兴纪元488年-1月-6日',
        已显现: false,
      },
    },
  };
  const localRevealEa = {
    活跃: {
      evt_01: {
        地标: '红丘省-红叶镇',
        状态: '发展',
        主题: '商街戒备',
        现状: '铺面加锁盘查生客',
        上次推进日: '复兴纪元488年-1月-2日',
        已显现: false,
      },
    },
  };
  const localChat = [
    makeFloorMsg({ isUser: false, mes: '走进红叶镇。', statData: makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa) }),
    makeFloorMsg({ isUser: true, mes: '去街上看看。' }),
  ];

  // 1) 《任务助手》常态剧情（非终局）、50 档羁绊、剧情终局分道与竞速暂存均正常放行；100 档羁绊与剧情终局（非分道）精准静音护航
  const storySd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 剧情: { 进行中: { 标题: '王都暗潮', 阶段: '展开', 主角: { 姓名: '莱拉' } } } } },
  });
  assert.match(renderWorldbook({ statData: storySd, chat: localChat }).plot, /铺面加锁盘查生客/);

  const storyClimaxSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 剧情: { 进行中: { 标题: '王都暗潮', 阶段: '终局', 主角: { 姓名: '莱拉' } } } } },
  });
  assert.deepEqual(renderWorldbook({ statData: storyClimaxSd, chat: localChat }), { plot: '', update: '' });

  const storyClimaxSplitSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 剧情: { 进行中: { 标题: '王都暗潮', 阶段: '终局', 分道: true, 主角: { 姓名: '莱拉' } } } } },
  });
  assert.match(renderWorldbook({ statData: storyClimaxSplitSd, chat: localChat }).plot, /铺面加锁盘查生客/);

  const bond50Sd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 羁绊: { 进行中: { 角色: '莱拉', 档位: 50 } } } },
  });
  assert.match(renderWorldbook({ statData: bond50Sd, chat: localChat }).plot, /铺面加锁盘查生客/);

  const bond100Sd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 羁绊: { 进行中: { 角色: '莱拉', 档位: 100 } } } },
  });
  assert.deepEqual(renderWorldbook({ statData: bond100Sd, chat: localChat }), { plot: '', update: '' });

  const bond100DoneSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 羁绊: { 进行中: { 角色: '莱拉', 档位: 100 }, 完成100: ['莱拉'] } } },
  });
  assert.match(renderWorldbook({ statData: bond100DoneSd, chat: localChat }).plot, /铺面加锁盘查生客/);

  const raceSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 竞速暂存: { q1: { 待揭晓风声: ['对手抢先抵达遗址'], 待失败结案: true } } } },
  });
  assert.match(renderWorldbook({ statData: raceSd, chat: localChat }).plot, /铺面加锁盘查生客/);

  // 2) 《任务助手》区域未对齐 / 待重扫 与 《群像助手》离场到期均不再阻断同省周边风声续写
  const qaUnalignedSd = makeState('复兴纪元488年-1月-12日', '红丘省-红叶镇-广场', sameProvEvt6d, {
    事件: { 任务情报板: { 版本: 1, 区域: '白石村', 待重扫: true, 列表: {} } },
  });
  const qaOut = renderWorldbook({ statData: qaUnalignedSd, chat: normalChat });
  assert.match(qaOut.plot, /周边城镇风声续写/);
  assert.match(qaOut.update, /本轮周边风声续写条件同步/);
  assert.match(qaOut.update, /`发展` → `余波`/);

  const enDueSd = makeState('复兴纪元488年-1月-12日', '红丘省-红叶镇-广场', sameProvEvt6d, {
    关系列表: {
      '米莉安·温德姆': { 在场: false, 好感度: 35 },
      '托马斯·格雷': { 在场: false, 好感度: 35 },
    },
    事件: {
      群像助手: {
        版本: 1,
        配置: { 推进: ['米莉安·温德姆'] },
        活跃: {
          '米莉安·温德姆': {
            类型: '定居', 地点: '风车镇', 阶段: 3, 目标: '整理账目',
            现状: '清点库存', 上次推进日: '复兴纪元488年-1月-6日', 已获知: true,
          },
          '托马斯·格雷': {
            类型: '流动', 地点: '北境驿站', 阶段: 1, 目标: '护送盐车',
            现状: '整备车轴', 上次推进日: '复兴纪元488年-1月-10日', 已获知: true,
          },
        },
      },
    },
  });
  assert.match(renderWorldbook({ statData: enDueSd, chat: normalChat }).update, /本轮周边风声续写条件同步/);

  // 3) 兄弟插件常态活跃时，前台重返显现、余波结案退池与离地标捕获建档全部正常放行
  const localRevealAndRetireSd = makeState('复兴纪元488年-1月-12日', '红丘省-东北大道-赤叶林带东段-缓坡', {
    活跃: {
      evt_01: { ...sameProvEvt6d.活跃.evt_01 },
      evt_02: { 地标: '红丘省-黑松谷', 状态: '余波', 主题: '谷口整顿', 现状: '盘查已撤', 上次推进日: '复兴纪元488年-1月-10日', 已显现: true },
    },
  }, {
    关系列表: { '米莉安·温德姆': { 在场: false, 好感度: 35 } },
    事件: {
      任务情报板: { 版本: 1, 区域: '红叶镇', 剧情: { 进行中: { 标题: '主线支篇', 阶段: '进行中' } } },
      群像助手: {
        版本: 1,
        活跃: {
          '米莉安·温德姆': {
            类型: '定居', 地点: '风车镇', 阶段: 1, 目标: '整理账目',
            现状: '清点库存', 上次推进日: '复兴纪元488年-1月-6日', 已获知: true,
          },
        },
      },
    },
  });
  const revealOut = renderWorldbook({ statData: localRevealAndRetireSd, chat: normalChat });
  assert.match(revealOut.plot, /林务巡逻设卡/);
  assert.match(revealOut.update, /现场显现条件同步/);
  assert.match(revealOut.update, /结案退池、历史沉淀与地标冷却/);
  assert.match(revealOut.update, /\/事件\/事件助手\/活跃\/evt_02/);

  const prevLeaveSd = makeState('复兴纪元488年-1月-12日', '红丘省-黑松谷-谷口', {});
  const curLeaveSd = makeState('复兴纪元488年-1月-12日', '索伦蒂斯王国-海风港-码头', {}, {
    事件: { 任务情报板: { 版本: 1, 区域: '红叶镇', 羁绊: { 进行中: { 角色: '莱拉', 档位: 50 } } } },
  });
  const leaveChat = [
    { is_user: false, is_system: false, mes: '离开黑松谷。', swipe_id: 0, variables: [{ stat_data: prevLeaveSd }] },
    { is_user: true, is_system: false, mes: '去海风港。' },
    { is_user: false, is_system: false, mes: '抵达海风港。', swipe_id: 0, variables: [{ stat_data: curLeaveSd }] },
    { is_user: true, is_system: false, mes: '逛逛码头。' },
  ];
  assert.match(renderWorldbook({ statData: curLeaveSd, chat: leaveChat }).update, /离地标线索检视/);
});
