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
  assert.match(res.plot, /周边城镇消息续写/);
  assert.match(res.update, /本轮周边消息续写条件同步/);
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
  assert.match(rAsk.plot, /外地人和旅客大多不知道或已经忘了/);
  assert.match(rAsk.plot, /近期刚结束/);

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
  assert.match(rOld.plot, /自然遗忘，不是故意隐瞒/);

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

  // 1b) 100 档羁绊修正校验：结案100、已关闭、已退场均放行；中文档位（终章/归宿）与剧情终局近义阶段（终幕/结局/收束/最终）精准静音
  for (const field of ['结案100', '已关闭', '已退场']) {
    const releasedSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
      事件: { 任务情报板: { 羁绊: { 进行中: { 角色: '莱拉', 档位: 100 }, [field]: ['莱拉'] } } },
    });
    assert.match(
      renderWorldbook({ statData: releasedSd, chat: localChat }).plot,
      /铺面加锁盘查生客/,
      `羁绊.${field} 命中应放行不静音`,
    );
  }
  for (const tierVal of ['100', '终章', '归宿', '100档终章']) {
    const tierYieldSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
      事件: { 任务情报板: { 羁绊: { 进行中: { 角色: '莱拉', 档位: tierVal }, 结案100: ['其他人'] } } },
    });
    assert.deepEqual(
      renderWorldbook({ statData: tierYieldSd, chat: localChat }),
      { plot: '', update: '' },
      `羁绊档位 ${tierVal} 应精准静音`,
    );
  }
  for (const stageVal of ['终幕', '结局', '收束', '最终章']) {
    const stageYieldSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
      事件: { 任务情报板: { 剧情: { 进行中: { 标题: '王都暗潮', 阶段: stageVal, 主角: { 姓名: '莱拉' } } } } },
    });
    assert.deepEqual(
      renderWorldbook({ statData: stageYieldSd, chat: localChat }),
      { plot: '', update: '' },
      `剧情阶段 ${stageVal} 应精准静音`,
    );
  }
  const stageSplitSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 剧情: { 进行中: { 标题: '王都暗潮', 阶段: '收束', 分道: true, 主角: { 姓名: '莱拉' } } } } },
  });
  assert.match(renderWorldbook({ statData: stageSplitSd, chat: localChat }).plot, /铺面加锁盘查生客/);

  const raceSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇', localRevealEa, {
    事件: { 任务情报板: { 竞速暂存: { q1: { 待揭晓风声: ['对手抢先抵达遗址'], 待失败结案: true } } } },
  });
  assert.match(renderWorldbook({ statData: raceSd, chat: localChat }).plot, /铺面加锁盘查生客/);

  // 2) 《任务助手》区域未对齐 / 待重扫 与 《群像助手》离场到期均不再阻断同省周边风声续写
  const qaUnalignedSd = makeState('复兴纪元488年-1月-12日', '红丘省-红叶镇-广场', sameProvEvt6d, {
    事件: { 任务情报板: { 版本: 1, 区域: '白石村', 待重扫: true, 列表: {} } },
  });
  const qaOut = renderWorldbook({ statData: qaUnalignedSd, chat: normalChat });
  assert.match(qaOut.plot, /周边城镇消息续写/);
  assert.match(qaOut.update, /本轮周边消息续写条件同步/);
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
  assert.match(renderWorldbook({ statData: enDueSd, chat: normalChat }).update, /本轮周边消息续写条件同步/);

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
  assert.match(revealOut.update, /结束移出、写入历史与地标冷却/);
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
  assert.match(renderWorldbook({ statData: curLeaveSd, chat: leaveChat }).update, /离开地标后检查/);
});

test('建档/合并/跳天轮只读排重：剥离后台标签、过滤已结案、兼容数组/对象列表、禁泄后台字段、上限裁剪且空数据 +0 Token', () => {
  const prevSd = makeState('复兴纪元488年-1月-12日', '红丘省-红叶镇-市集', {});
  // 1) 数组列表 + /任务列表（含已结案过滤与阶段完成保留）+ 剧情进行中 + 区域词条短标签 + 上限裁剪（任务 6、词条 5）+ 绝不泄露真相/定调/阻力/词条正文
  const curRichSd = {
    ...makeState('复兴纪元488年-1月-12日', '索伦蒂斯王国-海风港-码头', {}, {
      事件: {
        任务情报板: {
          区域: '红丘省',
          意向: ['q_lock'],
          剧情: {
            进行中: {
              标题: '【多方竞速】矿区暗流',
              阶段: '展开',
              真相: '严禁泄露的幕后黑手真相文本',
              定调: '严禁泄露的定调文本',
              阻力: '严禁泄露的阻力文本',
            },
          },
          列表: [
            { id: 'q_done', 标题: '[悬赏] 已结案旧委托', 真相: '不应出现的旧真相' },
            { id: 'q_lock', 标题: '【假象余震】失踪的税吏', 地点: '青风省-渡口镇', 真相: '严禁泄露的税吏真相' },
            { id: 'q_local1', 标题: '[支线] 粮仓夜间异响', 地点: '红丘省-红叶镇', 定调: '严禁泄露的粮仓定调' },
            { id: 'q_local2', 标题: '修补北门石渠', 区域: '红丘省' },
            { id: 'q_local3', 标题: '清查码头假币' },
            { id: 'q_local4', 标题: '追回药草商货箱' },
            { id: 'q_other', 标题: '跨省无关悬赏', 地点: '银霜省-霜港镇' },
          ],
          余波: {
            红丘省: [
              '[黄]【税卡加严】红叶镇北门开始抽查过往货车，商队通行变慢。',
              '[红][至488年-2月-1日]【盐价波动】本省盐价连涨三日，商户惜售。',
              '[绿]【夜巡重整】镇卫队增加夜间巡逻班次。',
              '[黄]【矿道封禁】西麓旧矿临时封闭。',
              '[黄]【粮价微扬】集市麦价小幅上调。',
              '[绿]【第六词条应被裁剪】超出上限五条不显示。',
            ],
            世界: ['[红]【世界词条不混入】王国东境戒严。'],
            银霜省: ['[黄]【外省词条不混入】霜港封港。'],
          },
        },
      },
    }),
    任务列表: {
      '[主线] 护送药剂商队': { 状态: '进行中' },
      '调查南郊水井': { 状态: '第一阶段完成，待回报' },
      '已结案旧委托': { 状态: '已完成' },
      '失败的旧护送': { 状态: '已失败' },
    },
  };
  const leaveChat = [
    makeFloorMsg({ isUser: false, mes: '离开红叶镇。', statData: prevSd }),
    makeFloorMsg({ isUser: true, mes: '前往海风港。' }),
    makeFloorMsg({ isUser: false, mes: '抵达海风港。', statData: curRichSd }),
    makeFloorMsg({ isUser: true, mes: '在码头转转。' }),
  ];
  const rRich = renderWorldbook({ statData: curRichSd, chat: leaveChat });
  assert.match(rRich.update, /任务系统与区域词条只读排重/);
  assert.match(rRich.update, /进行中\/本区任务：矿区暗流、失踪的税吏、粮仓夜间异响、护送药剂商队、调查南郊水井、修补北门石渠/);
  // 超 6 条的本区列表项、已结案项与外省未接项均不出现
  assert.doesNotMatch(rRich.update, /已结案旧委托|失败的旧护送|清查码头假币|追回药草商货箱|跨省无关悬赏/);
  // 后台标签与后台字段、词条正文、世界/外省词条与第 6 条词条均严禁泄露
  assert.doesNotMatch(rRich.update, /【多方竞速】|【假象余震】|\[主线\]|\[支线\]/);
  assert.doesNotMatch(rRich.update, /严禁泄露|商队通行变慢|盐价连涨三日|第六词条应被裁剪|世界词条不混入|外省词条不混入/);
  assert.match(rRich.update, /本区已有词条：【税卡加严】、【盐价波动】、【夜巡重整】、【矿道封禁】、【粮价微扬】/);

  // 2) 对象形态列表 + 同日合并轮（_mergeCandidate）验证
  const mergePrevSd = makeState('复兴纪元488年-1月-12日', '红丘省-红叶镇-市集', {
    活跃: {
      evt_01: {
        地标: '红丘省-红叶镇',
        类别: '治安',
        节奏: '中',
        状态: '萌芽',
        主题: '夜巡增岗',
        现状: '市集收摊后巷口巡夜明显变密',
        上次推进日: '复兴纪元488年-1月-12日',
      },
    },
  });
  const mergeCurSd = makeState('复兴纪元488年-1月-12日', '红丘省-红叶镇-码头', mergePrevSd.事件.事件助手, {
    事件: {
      任务情报板: {
        列表: {
          q_obj1: { 标题: '[调查] 河堤异常渗水', 已锁定: true, 真相: '严禁泄露对象列表真相' },
          q_obj2: { 标题: '外地闲杂任务', 地点: '银霜省-霜港镇' },
        },
        余波: {
          红丘省: ['[黄]【堤坝加固】河岸开始垒沙袋。'],
        },
      },
    },
  });
  const mergeChat = [
    makeFloorMsg({ isUser: false, mes: '离开市集。', statData: mergePrevSd }),
    makeFloorMsg({ isUser: true, mes: '去镇上码头看看。' }),
    makeFloorMsg({ isUser: false, mes: '走到码头。', statData: mergeCurSd }),
    makeFloorMsg({ isUser: true, mes: '靠在栏杆边吹风。' }),
  ];
  const rMerge = renderWorldbook({ statData: mergeCurSd, chat: mergeChat });
  assert.match(rMerge.update, /同日事件合并检查/);
  assert.match(rMerge.update, /任务系统与区域词条只读排重/);
  assert.match(rMerge.update, /进行中\/本区任务：河堤异常渗水/);
  assert.match(rMerge.update, /本区已有词条：【堤坝加固】/);
  assert.doesNotMatch(rMerge.update, /外地闲杂任务|严禁泄露对象列表真相|河岸开始垒沙袋/);

  // 3) 原地跳天轻扫轮（_stayScanCandidate）验证 + 空数据时零输出排重行、常态轮保持 +0 Token
  const stayPrevSd = makeState('复兴纪元488年-1月-10日', '红丘省-红叶镇-酒馆', {});
  const stayCurSd = makeState('复兴纪元488年-1月-13日', '红丘省-红叶镇-酒馆', {}, {
    事件: {
      任务情报板: {
        区域: '红叶镇',
        列表: [{ 标题: '【悬赏】酒窖鼠患' }],
        余波: { '红丘省-红叶镇': ['[绿]【集市复业】南街摊位重新开张。'] },
      },
    },
  });
  const stayChat = [
    makeFloorMsg({ isUser: false, mes: '在酒馆住下。', statData: stayPrevSd }),
    makeFloorMsg({ isUser: true, mes: '一连休息三天。' }),
    makeFloorMsg({ isUser: false, mes: '三天过去，镇上如常。', statData: stayCurSd }),
    makeFloorMsg({ isUser: true, mes: '下楼吃早餐。' }),
  ];
  const rStay = renderWorldbook({ statData: stayCurSd, chat: stayChat });
  assert.match(rStay.update, /原地过几天检查/);
  assert.match(rStay.update, /进行中\/本区任务：酒窖鼠患/);
  assert.match(rStay.update, /本区已有词条：【集市复业】/);

  // 空任务/空词条的建档轮不输出排重行
  const curEmptySd = makeState('复兴纪元488年-1月-12日', '索伦蒂斯王国-海风港-码头', {});
  const emptyLeaveChat = [
    makeFloorMsg({ isUser: false, mes: '离开红叶镇。', statData: prevSd }),
    makeFloorMsg({ isUser: true, mes: '前往海风港。' }),
    makeFloorMsg({ isUser: false, mes: '抵达海风港。', statData: curEmptySd }),
    makeFloorMsg({ isUser: true, mes: '歇口气。' }),
  ];
  const rEmpty = renderWorldbook({ statData: curEmptySd, chat: emptyLeaveChat });
  assert.match(rEmpty.update, /离开地标后检查/);
  assert.doesNotMatch(rEmpty.update, /任务系统与区域词条只读排重/);

  // 常态非触发轮：即使上游任务列表与区域词条都满载，双条目仍严格 +0 Token
  const idleChat = [
    makeFloorMsg({ isUser: false, mes: '在海风港旅店休息。', statData: curRichSd }),
    makeFloorMsg({ isUser: true, mes: '喝杯麦酒。' }),
  ];
  assert.deepEqual(renderWorldbook({ statData: curRichSd, chat: idleChat }), { plot: '', update: '' });

  // 4) 4 层地理树边界（帝国键不顶掉本省词条、同帝国异省与帝国未收录边镇不误收）+ 曾接取僵尸/忽略过滤 + 复合进行中状态 + 板区切新城不污染旧城建档
  const realGeo4 = {
    places: [
      { id: 'continent', name: '大陆', parent: null },
      { id: 'augustium_empire', name: '奥古斯提姆帝国', parent: 'continent' },
      { id: 'solentis_kingdom', name: '索伦蒂斯王国', parent: 'continent' },
      { id: 'redhill_province', name: '红丘省', parent: 'augustium_empire', keywords: ['红丘'] },
      { id: 'silverfrost_province', name: '银霜省', parent: 'augustium_empire' },
      { id: 'windmill_town', name: '风车镇', parent: 'redhill_province' },
      { id: 'frostport_town', name: '霜港镇', parent: 'silverfrost_province' },
      { id: 'seabreeze_port', name: '海风港', parent: 'solentis_kingdom' },
    ],
  };
  const prevWindmillSd = makeState('复兴纪元488年-1月-15日', '风车镇-广场', {});
  const curPortCutSd = {
    ...makeState('复兴纪元488年-1月-15日', '海风港-码头', {}, {
      事件: {
        任务情报板: {
          // 模拟跨城后情报板已切到新城“海风港”，未标地点的列表项不应混入旧城“风车镇”排重
          区域: '海风港',
          曾接取: ['q_zombie', '老城墙巡查'],
          忽略: ['q_ignored'],
          列表: [
            { id: 'q_newcity', 标题: '海风港码头招工' },
            { id: 'q_zombie', 标题: '早年已删僵尸委托', 区域: '红丘省' },
            { id: 'q_ignored', 标题: '被玩家忽略的委托', 区域: '红丘省' },
            { id: 'q_emp_edge', 标题: '帝国边陲未收录镇巡逻', 地点: '奥古斯提姆帝国-无名边镇' },
            { id: 'q_same_prov', 标题: '红丘磨坊修缮', 区域: '红丘省' },
          ],
          余波: {
            // 父级帝国键放前面且满 5 条，严禁顶掉直属本省“红丘省”词条
            奥古斯提姆帝国: [
              '[黄]【帝国税改1】全境增税。',
              '[黄]【帝国税改2】军费调拨。',
              '[黄]【帝国税改3】驿路重整。',
              '[黄]【帝国税改4】边境戒备。',
              '[黄]【帝国税改5】粮仓盘点。',
            ],
            银霜省: ['[红]【银霜冰封】霜港结冰。'],
            红丘: ['[黄]【磨坊停转】风车镇南侧磨坊停工。'],
          },
        },
      },
    }),
    任务列表: {
      '酒馆打探线索': { 状态: '交涉失败，改去码头打听' },
      '收集三份药材': { 状态: '2/3，前两步已完成' },
      '彻底失败的委托': { 状态: '已失败' },
    },
  };
  const rGeoBound = renderWorldbook({
    statData: curPortCutSd,
    localVars: { runtime_geo_compact_data: realGeo4 },
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开风车镇。', statData: prevWindmillSd }),
      makeFloorMsg({ isUser: true, mes: '一路去海风港。' }),
      makeFloorMsg({ isUser: false, mes: '抵达海风港。', statData: curPortCutSd }),
      makeFloorMsg({ isUser: true, mes: '下船走走。' }),
    ],
  });
  assert.match(rGeoBound.update, /进行中\/本区任务：酒馆打探线索、收集三份药材、红丘磨坊修缮/);
  assert.doesNotMatch(
    rGeoBound.update,
    /海风港码头招工|早年已删僵尸委托|被玩家忽略的委托|帝国边陲未收录镇巡逻|彻底失败的委托/,
  );
  assert.match(rGeoBound.update, /本区已有词条：【磨坊停转】/);
  assert.doesNotMatch(rGeoBound.update, /帝国税改|银霜冰封/);

  // 5) 长局同省旧城挤爆防护 & 任务排重分桶优先：本城词条 > 直属省级词条 > 同省旧城兜底；已锁定/本城主线不被靠前的未接支线或同省邻镇挤出前 6
  const realGeoMultiTown = {
    places: [
      ...realGeo4.places,
      { id: 'redleaf_town', name: '红叶镇', parent: 'redhill_province' },
      { id: 'whitestone_village', name: '白石村', parent: 'redhill_province' },
    ],
  };
  const prevRedleafSd = makeState('复兴纪元488年-2月-10日', '红叶镇-市集', {});
  const curLongRunSd = makeState('复兴纪元488年-2月-10日', '海风港-码头', {}, {
    事件: {
      任务情报板: {
        区域: '红丘省',
        意向: ['q_tail_lock'],
        列表: [
          { id: 'q_sib1', 标题: '风车镇送货支线1', 类别: '支线任务', 地点: '风车镇' },
          { id: 'q_sib2', 标题: '风车镇送货支线2', 类别: '支线任务', 地点: '风车镇' },
          { id: 'q_sib3', 标题: '白石村采药支线3', 类别: '支线任务', 地点: '白石村' },
          { id: 'q_prov1', 标题: '红丘省商道护卫支线', 类别: '支线任务', 区域: '红丘省' },
          { id: 'q_cur_side', 标题: '红叶镇修屋顶支线', 类别: '支线任务', 地点: '红叶镇' },
          { id: 'q_cur_main', 标题: '红叶镇钟楼失窃案', 类别: '本地主线', 地点: '红叶镇' },
          { id: 'q_prov_main', 标题: '红丘省税赋风云', 类别: '本地主线', 区域: '红丘省' },
          { id: 'q_tail_lock', 标题: '末尾锁定追查委托', 类别: '支线任务', 地点: '银霜省-霜港镇' },
        ],
        余波: {
          // 同省两座旧城各占 3 条排在最前面，绝不可挤爆目标城“红叶镇”和直属省“红丘省”词条
          风车镇: [
            '[黄]【旧城风车1】旧城词条1。',
            '[黄]【旧城风车2】旧城词条2。',
            '[黄]【旧城风车3】旧城词条3。',
          ],
          白石村: [
            '[绿]【旧城石桥1】旧城词条4。',
            '[绿]【旧城石桥2】旧城词条5。',
            '[绿]【旧城石桥3】旧城词条6。',
          ],
          红丘省: [
            '[黄]【本省粮税】红丘省统一调整粮税。',
            '[绿]【本省驿路】红丘省官道重修通车。',
          ],
          红叶镇: [
            '[红]【本城北门戒严】红叶镇北门临时盘查。',
            '[黄]【本城水井干涸】红叶镇西井水位下降。',
          ],
        },
      },
    },
  });
  const rLongRun = renderWorldbook({
    statData: curLongRunSd,
    localVars: { runtime_geo_compact_data: realGeoMultiTown },
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开红叶镇。', statData: prevRedleafSd }),
      makeFloorMsg({ isUser: true, mes: '前往海风港。' }),
      makeFloorMsg({ isUser: false, mes: '抵达海风港。', statData: curLongRunSd }),
      makeFloorMsg({ isUser: true, mes: '歇脚。' }),
    ],
  });
  // 任务前 6 严格按分桶优先：锁定 > 本城主线 > 本城支线 > 本省主线 > 省级支线 > 同省邻镇支线
  assert.match(
    rLongRun.update,
    /进行中\/本区任务：末尾锁定追查委托、红叶镇钟楼失窃案、红叶镇修屋顶支线、红丘省税赋风云、红丘省商道护卫支线、风车镇送货支线1/,
  );
  assert.doesNotMatch(rLongRun.update, /风车镇送货支线2|白石村采药支线3/);
  // 余波前 5 严格按三档优先：本城 2 条 + 本省 2 条 + 同省旧城仅补 1 条空位
  assert.match(
    rLongRun.update,
    /本区已有词条：【本城北门戒严】、【本城水井干涸】、【本省粮税】、【本省驿路】、【旧城风车1】/,
  );
  assert.doesNotMatch(rLongRun.update, /旧城风车2|旧城石桥1/);

  // 6) 长局 /任务列表 挂满 7 条跨省长线任务时，绝不顶掉进行中剧情篇章、本城已接正式任务、本城锁定与本城主线/委托
  const curHeavyFormalSd = {
    ...makeState('复兴纪元488年-2月-12日', '海风港-码头', {}, {
      事件: {
        任务情报板: {
          区域: '红叶镇',
          剧情: { 进行中: { 标题: '【剧情】红叶暗潮', 阶段: '展开' } },
          意向: ['q_redleaf_lock'],
          列表: [
            { id: 'q_redleaf_lock', 标题: '锁定调查旧塔', 地点: '红叶镇' },
            { id: 'q_redleaf_main', 标题: '红叶镇钟楼秘案', 类别: '本地主线', 地点: '红叶镇' },
            { id: 'q_redleaf_side', 标题: '南街护送货箱', 类别: '支线任务', 地点: '红叶镇' },
          ],
        },
      },
    }),
    任务列表: {
      '跨省商路长线1': { 状态: '进行中' },
      '跨省商路长线2': { 状态: '进行中' },
      '跨省商路长线3': { 状态: '进行中' },
      '跨省商路长线4': { 状态: '进行中' },
      '跨省商路长线5': { 状态: '进行中' },
      '跨省商路长线6': { 状态: '进行中' },
      '跨省商路长线7': { 状态: '进行中' },
      '追查红叶镇失窃账本': { 状态: '进行中' },
    },
  };
  const rHeavyFormal = renderWorldbook({
    statData: curHeavyFormalSd,
    localVars: { runtime_geo_compact_data: realGeoMultiTown },
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开红叶镇。', statData: prevRedleafSd }),
      makeFloorMsg({ isUser: true, mes: '去海风港。' }),
      makeFloorMsg({ isUser: false, mes: '到海风港。', statData: curHeavyFormalSd }),
      makeFloorMsg({ isUser: true, mes: '逛逛。' }),
    ],
  });
  assert.match(
    rHeavyFormal.update,
    /进行中\/本区任务：红叶暗潮、追查红叶镇失窃账本、锁定调查旧塔、红叶镇钟楼秘案、南街护送货箱、跨省商路长线1/,
  );
  assert.doesNotMatch(rHeavyFormal.update, /跨省商路长线2|跨省商路长线7/);
});
