import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFloorMsg, renderWorldbook } from './helpers.mjs';

function makeSd(day, loc, ea = undefined, extra = {}) {
  const sd = {
    世界: { 时间: day, 地点: loc },
    事件: { ...(extra.事件 || {}) },
    主角: extra.主角 || { 状态效果: {} },
    关系列表: extra.关系列表 || {},
    任务列表: extra.任务列表 || {},
  };
  if (ea !== undefined) sd.事件.事件助手 = ea;
  return sd;
}

test('原卡真实多级地理路径：主城 6 层路径不切碎、含子点官方城镇不瘫痪、系统空间拦截、括号与无图谱 2~3 段准确归属', () => {
  const officialGeo = {
    places: [
      { id: 'continent', name: '大陆', parent: null },
      { id: 'snow_cabin', name: '雪下小屋', parent: 'continent', is_geographic: false },
      { id: 'augustium_empire', name: '奥古斯提姆帝国', parent: 'continent', labels: ['帝国'] },
      { id: 'aesnia_province', name: '艾瑟尼亚省', parent: 'augustium_empire', labels: ['行省'], keywords: ['白石'] },
      { id: 'aesgard', name: '艾瑟嘉德', parent: 'aesnia_province', labels: ['巨型城邦', '首都'] },
      { id: 'white_stone_town', name: '白石镇', parent: 'aesnia_province', labels: ['城镇'] },
      { id: 'white_stone_abbey', name: '白石修道院', parent: 'white_stone_town', labels: ['据点'] },
      { id: 'free_port', name: '自由港', parent: 'continent', labels: ['城邦'] },
    ],
  };

  // 1) 主城 6 层换街区/换店铺触发离场分岔线索检视，但建档地标严格锁定艾瑟嘉德，绝不切碎成街区或店铺名
  const sA = makeSd('复兴纪元488年-1月-2日', '阿斯塔利亚大陆东部-奥古斯提姆帝国-艾瑟尼亚省-艾瑟嘉德-上城区-白鸽酒馆');
  const sB = makeSd('复兴纪元488年-1月-2日', '阿斯塔利亚大陆东部-奥古斯提姆帝国-艾瑟尼亚省-艾瑟嘉德-铁匠街-红砧铁匠铺');
  const sameCityRes = renderWorldbook({
    statData: sB,
    localVars: { runtime_geo_compact_data: officialGeo },
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开酒馆。', statData: sA }),
      makeFloorMsg({ isUser: true, mes: '去铁匠街。' }),
      makeFloorMsg({ isUser: false, mes: '来到红砧铁匠铺。', statData: sB }),
      makeFloorMsg({ isUser: true, mes: '挑把匕首。' }),
    ],
  });
  assert.equal(sameCityRes.plot, '');
  assert.match(sameCityRes.update, /离场分岔线索检视/);
  assert.match(sameCityRes.update, /"地标":"艾瑟尼亚省-艾瑟嘉德"/);

  // 2) 含子节点的白石镇与无父级独立城邦自由港不瘫痪（离开白石镇去艾瑟嘉德正常捕获 艾瑟尼亚省-白石镇）
  const sWs = makeSd('复兴纪元488年-1月-2日', '奥古斯提姆帝国-艾瑟尼亚省-白石镇');
  const leaveWs = renderWorldbook({
    statData: sA,
    localVars: { runtime_geo_compact_data: officialGeo },
    chat: [
      makeFloorMsg({ isUser: false, mes: '在白石镇发现异常。', statData: sWs }),
      makeFloorMsg({ isUser: true, mes: '去首都。' }),
      makeFloorMsg({ isUser: false, mes: '抵达艾瑟嘉德。', statData: sA }),
      makeFloorMsg({ isUser: true, mes: '歇脚。' }),
    ],
  });
  assert.match(leaveWs.update, /离地标线索检视.*艾瑟尼亚省-白石镇/);

  const sFp = makeSd('复兴纪元488年-1月-2日', '自由港');
  const leaveFp = renderWorldbook({
    statData: sA,
    localVars: { runtime_geo_compact_data: officialGeo },
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开自由港。', statData: sFp }),
      makeFloorMsg({ isUser: true, mes: '坐船回首都。' }),
      makeFloorMsg({ isUser: false, mes: '抵达首都。', statData: sA }),
      makeFloorMsg({ isUser: true, mes: '进城。' }),
    ],
  });
  assert.match(leaveFp.update, /离地标线索检视.*自由港/);

  // 3) 系统空间 雪下小屋 / 向日葵之居 彻底拦截（离开或驻留不建档）
  for (const quietLoc of ['雪下小屋', '向日葵之居']) {
    const sQ = makeSd('复兴纪元488年-1月-2日', quietLoc);
    const leaveQuiet = renderWorldbook({
      statData: sA,
      localVars: { runtime_geo_compact_data: officialGeo },
      chat: [
        makeFloorMsg({ isUser: false, mes: '在静默空间。', statData: sQ }),
        makeFloorMsg({ isUser: true, mes: '返回主世界。' }),
        makeFloorMsg({ isUser: false, mes: '回到艾瑟嘉德。', statData: sA }),
        makeFloorMsg({ isUser: true, mes: '伸个懒腰。' }),
      ],
    });
    assert.deepEqual(leaveQuiet, { plot: '', update: '' });
  }

  // 4) 无图谱：2 段 红叶镇-酒馆 -> 红叶镇-铁匠铺触发同城离场分岔并锁定红叶镇；带括号 风车镇（酒馆）-> 风车镇 保持 +0 Token；3 段 帝国-红丘省-北境驿站
  const sNoGeo1 = makeSd('复兴纪元488年-1月-2日', '红叶镇-酒馆');
  const sNoGeo2 = makeSd('复兴纪元488年-1月-2日', '红叶镇-铁匠铺');
  const noGeoSubRes = renderWorldbook({
    statData: sNoGeo2,
    chat: [
      makeFloorMsg({ isUser: false, mes: '酒馆。', statData: sNoGeo1 }),
      makeFloorMsg({ isUser: true, mes: '去铁匠铺。' }),
      makeFloorMsg({ isUser: false, mes: '铁匠铺。', statData: sNoGeo2 }),
      makeFloorMsg({ isUser: true, mes: '看看。' }),
    ],
  });
  assert.equal(noGeoSubRes.plot, '');
  assert.match(noGeoSubRes.update, /离场分岔线索检视/);
  assert.match(noGeoSubRes.update, /"地标":"红叶镇"/);

  const sParen1 = makeSd('复兴纪元488年-1月-2日', '红丘省-风车镇（酒馆二楼）');
  const sParen2 = makeSd('复兴纪元488年-1月-2日', '红丘省-风车镇');
  assert.deepEqual(renderWorldbook({
    statData: sParen2,
    chat: [
      makeFloorMsg({ isUser: false, mes: '下楼。', statData: sParen1 }),
      makeFloorMsg({ isUser: true, mes: '出门。' }),
      makeFloorMsg({ isUser: false, mes: '镇街。', statData: sParen2 }),
      makeFloorMsg({ isUser: true, mes: '散步。' }),
    ],
  }), { plot: '', update: '' });

  const sPost3 = makeSd('复兴纪元488年-1月-2日', '奥古斯提姆帝国-红丘省-北境驿站');
  const sTown3 = makeSd('复兴纪元488年-1月-2日', '奥古斯提姆帝国-红丘省-红叶镇');
  const postRes = renderWorldbook({
    statData: sTown3,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开北境驿站。', statData: sPost3 }),
      makeFloorMsg({ isUser: true, mes: '进红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: sTown3 }),
      makeFloorMsg({ isUser: true, mes: '休息。' }),
    ],
  });
  assert.match(postRes.update, /红丘省-北境驿站/);
});

test('红队楼层与生成类型边界：无快照 AI 楼不重放旧离城、空发 AI 与 impersonate/quiet 拦截、隐藏楼超 24 条不失明', () => {
  const sA = makeSd('复兴纪元488年-1月-2日', '红丘省-白石村');
  const sB = makeSd('复兴纪元488年-1月-2日', '红丘省-红叶镇');

  // 1) 跨城后第 2 轮 AI 无 stat_data 快照：绝不越楼重放早已离开的白石村
  const noSnapChat = [
    makeFloorMsg({ isUser: false, mes: '在白石村。', statData: sA }),
    makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
    makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: sB }),
    makeFloorMsg({ isUser: true, mes: '逛逛。' }),
    makeFloorMsg({ isUser: false, mes: '无变量快照的一段纯描写。' }),
    makeFloorMsg({ isUser: true, mes: '继续逛。' }),
  ];
  assert.deepEqual(renderWorldbook({ statData: sB, chat: noSnapChat }), { plot: '', update: '' });

  // 2) 空发 AI 连推（尾楼 AI + normal）绝不重复离地标捕获；impersonate / quiet 彻底静音
  const leaveChat = [
    makeFloorMsg({ isUser: false, mes: '在白石村。', statData: sA }),
    makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
    makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: sB }),
  ];
  assert.deepEqual(renderWorldbook({ statData: sB, chat: leaveChat, generateType: 'normal' }), { plot: '', update: '' });
  const normalLeaveChat = [...leaveChat, makeFloorMsg({ isUser: true, mes: '歇脚。' })];
  assert.deepEqual(renderWorldbook({ statData: sB, chat: normalLeaveChat, generateType: 'impersonate' }), { plot: '', update: '' });
  assert.deepEqual(renderWorldbook({ statData: sB, chat: normalLeaveChat, generateType: 'quiet' }), { plot: '', update: '' });

  // 3) 夹有 30 条 is_system 隐藏楼（超出 floorScanLimit=24）与隐藏倒数第 2 AI 楼：仍准确读取跨地标基准且跳过隐藏用户楼
  const manyHiddenChat = [
    makeFloorMsg({ isUser: false, isSystem: true, mes: '在白石村发生异状。', statData: sA }),
    ...Array.from({ length: 30 }, (_, i) => makeFloorMsg({ isUser: i % 2 === 1, isSystem: true, mes: '之前怎么了？隐藏总结噪声' })),
    makeFloorMsg({ isUser: false, isSystem: false, mes: '抵达红叶镇。', statData: sB }),
    makeFloorMsg({ isUser: true, isSystem: false, mes: '去买面包。' }),
    makeFloorMsg({ isUser: true, isSystem: true, mes: '隐藏系统用户指令：之前那事怎么样了？' }),
  ];
  const hiddenLeaveRes = renderWorldbook({ statData: sB, chat: manyHiddenChat });
  assert.match(hiddenLeaveRes.update, /离地标线索检视.*红丘省-白石村/);
});

test('红队模型写歪字段自愈与防死循环：萌芽写 false 不反刍、状态近义词不回退、类别自创词归类去重、坏日期自愈与非法冷却清理', () => {
  // 1) 萌芽写已显现:false 在当地满周期直接走当轮当地续写，绝不反刍未发酵的萌芽原文
  const lurkFalseSd = makeSd('复兴纪元488年-1月-4日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '失窃', 现状: '尚无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  const lurkRes = renderWorldbook({
    statData: lurkFalseSd,
    chat: [makeFloorMsg({ isUser: false, mes: '城内日常。', statData: lurkFalseSd }), makeFloorMsg({ isUser: true, mes: '散步。' })],
  });
  assert.match(lurkRes.plot, /当地动态续写/);
  assert.doesNotMatch(lurkRes.plot, /当地已有变化/);
  assert.match(lurkRes.update, /本轮当地续写条件同步[\s\S]*`萌芽` → `发展`/);

  // 2) 状态写近义词 "收尾" 不回退萌芽（视为余波直接退池）；类别写自创词 "犯罪" 归入 治安 并触发同城同类去重；非法月日冷却被清理
  const messySd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 状态: '收尾', 主题: '旧案', 现状: '早已平息', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_02: { 地标: '青风省-渡口镇', 类别: '治安', 状态: '发展', 主题: '码头案一', 现状: '查问中', 上次推进日: '复兴纪元488年-1月-9日', 已显现: true },
      evt_03: { 地标: '青风省-渡口镇', 类别: '犯罪', 状态: '萌芽', 主题: '码头案二', 现状: '重复', 上次推进日: '复兴纪元488年-1月-9日', 已显现: true },
      evt_badloc: { 地标: '---', 状态: '萌芽', 主题: '脏地标', 现状: '应删' },
    },
    冷却: { '红丘省-黑松谷': '复兴纪元488年-13月-05日' },
  });
  const messyRes = renderWorldbook({
    statData: messySd,
    chat: [makeFloorMsg({ isUser: false, mes: '日常。', statData: messySd }), makeFloorMsg({ isUser: true, mes: '歇着。' })],
  });
  assert.match(messyRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.match(messyRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_03"/);
  assert.match(messyRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_badloc"/);
  assert.match(messyRes.update, /"op":"remove","path":"\/事件\/事件助手\/冷却\/红丘省-黑松谷"/);
  assert.doesNotMatch(messyRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);

  // 3) 损坏日期（"昨日"）纳入自愈覆写合法日期；ISO 紧跟中文与 1月31日→2月2日（2天）正确算差
  const badDateSd = makeSd('488-02-01清晨', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '坏日测试', 现状: '测试', 上次推进日: '昨日' },
    },
  });
  const badDateRes = renderWorldbook({
    statData: badDateSd,
    chat: [makeFloorMsg({ isUser: false, mes: '清晨。', statData: badDateSd }), makeFloorMsg({ isUser: true, mes: '出门。' })],
  });
  assert.match(badDateRes.plot, /周边城镇风声续写/);
  assert.match(badDateRes.update, /本轮周边风声续写条件同步/);
  assert.match(badDateRes.update, /"value":"488-02-01"/);

  const day31Sd = makeSd('复兴纪元488年-2月-2日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '跨31日', 现状: '测试', 上次推进日: '复兴纪元488年-1月-31日' },
    },
  });
  assert.match(renderWorldbook({
    statData: day31Sd,
    chat: [makeFloorMsg({ isUser: false, mes: '初春。', statData: day31Sd }), makeFloorMsg({ isUser: true, mes: '出门。' })],
  }).update, /本轮周边风声续写条件同步/);
});

test('100 条历史常态防击穿、指名外省 2 字地标不被吞、主动破案续链、同城跳天轻扫与三件套防死锁', () => {
  // 1) 50 条外省历史含高频日常词（酒馆/城门/卫兵/恢复等），玩家在红丘省说日常语句与日常问价必须 +0 Token；指名 2 字外省地标“黑港”精准召回
  const manyArchive = Array.from({ length: 49 }, (_, i) => ({
    地标: `青风省-外镇${i}`,
    摘要: `城门卫兵巡逻查问酒馆客人，集市商贩生意恢复正常`,
    日期: '复兴纪元488年-1月-1日',
  }));
  manyArchive.push({ 地标: '青风省-黑港', 摘要: '黑港船坞失火后已重建并恢复通航', 日期: '复兴纪元488年-1月-1日' });
  manyArchive.push({ 地标: '红丘省-白石村', 摘要: '石桥坍塌后已重修并恢复正常通车', 日期: '复兴纪元488年-1月-1日' });
  const archSd = makeSd('复兴纪元488年-2月-10日', '红丘省-红叶镇', { 活跃: {}, 历史: manyArchive });

  assert.equal(renderWorldbook({
    statData: archSd,
    chat: [makeFloorMsg({ isUser: false, mes: '晚间。', statData: archSd }), makeFloorMsg({ isUser: true, mes: '我去酒馆喝杯麦酒，老板多少钱？' })],
  }).plot, '');

  const askBlackPort = renderWorldbook({
    statData: archSd,
    chat: [makeFloorMsg({ isUser: false, mes: '晚间。', statData: archSd }), makeFloorMsg({ isUser: true, mes: '黑港那边现在恢复正常了吗？' })],
  });
  assert.match(askBlackPort.plot, /青风省-黑港/);

  // 2) 主动破案续链：玩家用代词收尾未复读原词根，但上轮 AI 刚围绕该事态展开，仍保持被动同步不诈尸
  const chaseSd = makeSd('复兴纪元488年-1月-5日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 状态: '发展', 主题: '假骑士拦截药材车队', 现状: '北道假骑士强收过路费', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const chaseRes = renderWorldbook({
    statData: chaseSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '你们在北道截住了那伙拦截药材车队的假骑士，对方举手投降。', statData: chaseSd }),
      makeFloorMsg({ isUser: true, mes: '我把这帮人全绑了交给镇口官兵，完事收工。' }),
    ],
  });
  assert.match(chaseRes.update, /当地事件被动按需同步/);

  // 3) 同城原地跳 >=2 天触发驻留跳天轻扫；跨城离去捕获优先于同省远方风声续写
  const stayDay1 = makeSd('复兴纪元488年-1月-1日', '红丘省-红叶镇');
  const stayDay3 = makeSd('复兴纪元488年-1月-3日', '红丘省-红叶镇');
  const jumpScanRes = renderWorldbook({
    statData: stayDay3,
    chat: [
      makeFloorMsg({ isUser: false, mes: '夜里顺手摸了钱袋。', statData: stayDay1 }),
      makeFloorMsg({ isUser: true, mes: '在旅店连睡两天。' }),
      makeFloorMsg({ isUser: false, mes: '两天后的清晨醒来。', statData: stayDay3 }),
      makeFloorMsg({ isUser: true, mes: '下楼吃早饭。' }),
    ],
  });
  assert.match(jumpScanRes.update, /驻留跳天线索检视/);

  const leaveOverRumorPrev = makeSd('复兴纪元488年-1月-10日', '红丘省-白石村', {
    活跃: { evt_01: { 地标: '红丘省-黑松谷', 类别: '商贸', 节奏: '中', 状态: '萌芽', 主题: '久憋商案', 现状: '货少', 上次推进日: '复兴纪元488年-1月-1日' } },
  });
  const leaveOverRumorCur = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', leaveOverRumorPrev.事件.事件助手);
  const leaveOverRes = renderWorldbook({
    statData: leaveOverRumorCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: leaveOverRumorPrev }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: leaveOverRumorCur }),
      makeFloorMsg({ isUser: true, mes: '歇脚。' }),
    ],
  });
  assert.match(leaveOverRes.update, /离地标线索检视/);
  assert.doesNotMatch(leaveOverRes.update, /本轮周边风声续写条件同步/);

  // 4) 硬避让边界与防误锁：常态任务剧情/群像不锁事件助手，战后 {资源总结} 解除战斗态，{战意判定}、密室信号与 quietZone 精准静音
  const splitStorySd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: { evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 状态: '发展', 主题: '查问', 现状: '街面盘查', 上次推进日: '复兴纪元488年-1月-5日', 已显现: false } },
  }, {
    事件: { 任务情报板: { 剧情: { 进行中: { 标题: '远行篇', 阶段: '进行中', 分道: false } } } },
  });
  assert.match(renderWorldbook({
    statData: splitStorySd,
    chat: [makeFloorMsg({ isUser: false, mes: '进城。', statData: splitStorySd }), makeFloorMsg({ isUser: true, mes: '走走。' })],
  }).plot, /街面盘查/);

  // 群像助手存在活跃条目时不阻塞同省周边风声续写
  const enActiveSd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: { evt_01: { 地标: '红丘省-黑松谷', 类别: '商贸', 节奏: '中', 状态: '萌芽', 主题: '盐船', 现状: '晚点', 上次推进日: '复兴纪元488年-1月-5日' } },
  }, {
    关系列表: { 角色甲: { 在场: false, 生命值: '100/100' } },
    事件: {
      群像助手: {
        活跃: {
          角色甲: { 类型: '定居', 阶段: 1, 上次推进日: '复兴纪元488年-1月-5日' },
        },
      },
    },
  });
  assert.match(renderWorldbook({
    statData: enActiveSd,
    chat: [makeFloorMsg({ isUser: false, mes: '日常。', statData: enActiveSd }), makeFloorMsg({ isUser: true, mes: '歇着。' })],
  }).update, /本轮周边风声续写条件同步/);

  // 战后附带 {资源总结} 解除战斗态；{战意判定} 锁定战斗态；密室封闭信号与 quietZone 静音
  const combatTargetSd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: { evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 状态: '发展', 主题: '查问', 现状: '街面盘查', 上次推进日: '复兴纪元488年-1月-5日', 已显现: false } },
  });
  assert.match(renderWorldbook({
    statData: combatTargetSd,
    chat: [makeFloorMsg({ isUser: false, mes: '{战况总览}\n结束\n{战斗结算}\n胜\n{资源总结}\nHP满', statData: combatTargetSd }), makeFloorMsg({ isUser: true, mes: '走吧。' })],
  }).plot, /街面盘查/);
  assert.deepEqual(renderWorldbook({
    statData: combatTargetSd,
    chat: [makeFloorMsg({ isUser: false, mes: '{战意判定}\n敌方溃散判定中', statData: combatTargetSd }), makeFloorMsg({ isUser: true, mes: '追击。' })],
  }), { plot: '', update: '' });

  const sealedRoomSd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', combatTargetSd.事件.事件助手, {
    事件: { 信号: ['密室_in_event'] },
  });
  assert.deepEqual(renderWorldbook({
    statData: sealedRoomSd,
    chat: [makeFloorMsg({ isUser: false, mes: '密室内。', statData: sealedRoomSd }), makeFloorMsg({ isUser: true, mes: '查看墙壁。' })],
  }), { plot: '', update: '' });
  assert.deepEqual(renderWorldbook({
    statData: combatTargetSd,
    localVars: { qa_event_hooks: { custom_hook: { active: true, quietZone: true } } },
    chat: [makeFloorMsg({ isUser: false, mes: '异空间。', statData: combatTargetSd }), makeFloorMsg({ isUser: true, mes: '张望。' })],
  }), { plot: '', update: '' });
});

test('懒加载当轮续写、一次性动向纸条、3处红队状态机硬修与分岔防饿死全链路回归', () => {
  // 1) 同城子地点离开（旧坑道 -> 银溪镇公会）：精准触发离场分岔检视，地标锁定银溪镇，上次推进日前置且附带一次性动向键
  const mineSd = makeSd('复兴纪元488年-1月-1日', '银霜省-银溪镇-废弃旧坑道');
  const guildSd = makeSd('复兴纪元488年-1月-1日', '银霜省-银溪镇-冒险者公会');
  const mineLeaveRes = renderWorldbook({
    statData: guildSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '废弃旧坑道里的运矿构装体冒出带硫磺味的腐蚀银灰粉，铁轨下沉，木栅底桩咯吱外斜。', statData: mineSd }),
      makeFloorMsg({ isUser: true, mes: '艾登拿到两件测绘仪，挥手拉上哲塔直接走河岸岔路回银溪镇公会交差。' }),
      makeFloorMsg({ isUser: false, mes: '你们回到银溪镇冒险者公会交了测绘仪并领到报酬。', statData: guildSd }),
      makeFloorMsg({ isUser: true, mes: '去酒馆点一杯麦酒歇脚。' }),
    ],
  });
  assert.equal(mineLeaveRes.plot, '');
  assert.match(mineLeaveRes.update, /离场分岔线索检视/);
  assert.match(mineLeaveRes.update, /同属「银霜省-银溪镇」生活圈/);
  assert.match(mineLeaveRes.update, /"地标":"银霜省-银溪镇".*"上次推进日":"复兴纪元488年-1月-1日".*"现状":.*"动向":/);
  // 同城子地点离场紧邻前两楼已在对话记录中，不再末尾重复灌入离开前长摘录诱发白熊重播
  assert.doesNotMatch(mineLeaveRes.update, /离开前后摘录/);

  // 1b) 跨城离开保留精简摘录，且 上次推进日 统一优先锚定当前世界日期
  const frostSd = makeSd('复兴纪元488年-1月-2日', '银霜省-霜港镇-驿站');
  const crossCityRes = renderWorldbook({
    statData: frostSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '旧坑道里的运矿构装体冒出腐蚀银灰粉。', statData: mineSd }),
      makeFloorMsg({ isUser: true, mes: '不管它，次日坐商队马车去霜港镇。' }),
      makeFloorMsg({ isUser: false, mes: '马车抵达霜港镇驿站。', statData: frostSd }),
      makeFloorMsg({ isUser: true, mes: '找家鱼汤馆吃饭。' }),
    ],
  });
  assert.equal(crossCityRes.plot, '');
  assert.match(crossCityRes.update, /离地标线索检视/);
  assert.match(crossCityRes.update, /"地标":"银霜省-银溪镇".*"上次推进日":"复兴纪元488年-1月-2日"/);
  assert.match(crossCityRes.update, /离开前后摘录：\[离开前\].*腐蚀银灰粉.*\[<user>动向\].*\[移动后\]/);

  // 1c) 纯私密起居房间（客房/卧室等）软延后到期续写与既有显现，走出房门或位于书房/地窖等探案场景则正常放行
  const privateRoomDue = makeSd('复兴纪元488年-1月-3日', '银霜省-银溪镇-白桦旅馆二楼客房', {
    活跃: {
      evt_01: {
        地标: '银霜省-银溪镇',
        类别: '异象',
        节奏: '快',
        状态: '萌芽',
        上次推进日: '复兴纪元488年-1月-1日',
        主题: '北郊旧坑道构装体异动',
        现状: '废弃旧坑道构装体渗出腐蚀银灰粉，底桩已外斜。',
      },
    },
  });
  assert.deepEqual(renderWorldbook({
    statData: privateRoomDue,
    chat: [
      makeFloorMsg({ isUser: false, mes: '客房门反锁着，室内安静。', statData: privateRoomDue }),
      makeFloorMsg({ isUser: true, mes: '轻声安慰她。' }),
    ],
  }), { plot: '', update: '' });
  const boothDue = makeSd('复兴纪元488年-1月-3日', '银霜省-银溪镇-老橡树酒馆二楼反锁包厢', privateRoomDue.事件.事件助手);
  assert.deepEqual(renderWorldbook({
    statData: boothDue,
    chat: [
      makeFloorMsg({ isUser: false, mes: '包厢门反锁着，昏黄油灯下两人低声交谈。', statData: boothDue }),
      makeFloorMsg({ isUser: true, mes: '轻声安慰她。' }),
    ],
  }), { plot: '', update: '' });
  const studyRoomDue = makeSd('复兴纪元488年-1月-3日', '银霜省-银溪镇-领主府书房', privateRoomDue.事件.事件助手);
  assert.match(renderWorldbook({
    statData: studyRoomDue,
    chat: [
      makeFloorMsg({ isUser: false, mes: '书房窗外传来街市动静。', statData: studyRoomDue }),
      makeFloorMsg({ isUser: true, mes: '翻看桌上的账册。' }),
    ],
  }).plot, /当地动态续写/);
  // 聚落名含“汤池镇”与房间外公共区“客房走廊”绝不误判为私密起居室；含行政/公共词前缀的真实私密房（领主府卧室/主街旅馆客房/北境驿站客房）正确软延后
  for (const privLoc of ['银霜省-银溪镇-领主府卧室', '银霜省-银溪镇-主街旅馆客房', '银霜省-银溪镇-北境驿站客房']) {
    const pSd = makeSd('复兴纪元488年-1月-3日', privLoc, privateRoomDue.事件.事件助手);
    assert.deepEqual(renderWorldbook({
      statData: pSd,
      chat: [makeFloorMsg({ isUser: false, mes: '房内安静。', statData: pSd }), makeFloorMsg({ isUser: true, mes: '歇会儿。' })],
    }), { plot: '', update: '' });
  }
  const hallOutside = makeSd('复兴纪元488年-1月-3日', '银霜省-银溪镇-白桦旅馆客房走廊', privateRoomDue.事件.事件助手);
  assert.match(renderWorldbook({
    statData: hallOutside,
    chat: [makeFloorMsg({ isUser: false, mes: '推门走出客房走廊。', statData: hallOutside }), makeFloorMsg({ isUser: true, mes: '准备下楼。' })],
  }).plot, /当地动态续写/);
  const springTownDue = makeSd('复兴纪元488年-1月-3日', '银霜省-汤池镇', {
    活跃: {
      evt_01: { 地标: '银霜省-汤池镇', 类别: '异象', 节奏: '快', 状态: '萌芽', 上次推进日: '复兴纪元488年-1月-1日', 主题: '泉眼水温骤降', 现状: '镇北温泉水温异常骤降并泛出硫磺气泡。' },
    },
  });
  assert.match(renderWorldbook({
    statData: springTownDue,
    chat: [
      makeFloorMsg({ isUser: false, mes: '汤池镇街面人来人往。', statData: springTownDue }),
      makeFloorMsg({ isUser: true, mes: '沿主街走走。' }),
    ],
  }).plot, /当地动态续写/);

  // 2) 同城换子地点优先级低于到期当轮续写；到期拆封一次性动向纸条并附带 remove .../动向；且动向中的词不误触发被动同步
  const dueMinePrev = makeSd('复兴纪元488年-1月-3日', '银霜省-银溪镇-旅馆', {
    活跃: {
      evt_01: {
        地标: '银霜省-银溪镇',
        类别: '异象',
        节奏: '快',
        状态: '萌芽',
        上次推进日: '复兴纪元488年-1月-1日',
        主题: '北郊旧坑道构装体异动',
        现状: '废弃旧坑道内抽空核心的运矿构装体自启卡在铁轨间，破口渗出带硫磺味的腐蚀银灰粉，底桩已外斜。',
        动向: '无人管则木栅倒塌外泄，逼迫锻造行会封道追查来源',
      },
    },
  });
  // 未到期时玩家仅聊到动向里的“封道追查”，因动向不进入关键词匹配，严禁误触发被动同步
  const day2Sd = makeSd('复兴纪元488年-1月-2日', '银霜省-银溪镇-旅馆', dueMinePrev.事件.事件助手);
  assert.deepEqual(renderWorldbook({
    statData: day2Sd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '旅馆里风平浪静。', statData: day2Sd }),
      makeFloorMsg({ isUser: true, mes: '听说别处最近流行封道追查商队。' }),
    ],
  }), { plot: '', update: '' });

  // 到期当轮（过 2 天）即使同城换子地点，依然优先触发当地动态续写，拆封后续趋势并随手 remove 动向
  const dueMineCur = makeSd('复兴纪元488年-1月-3日', '银霜省-银溪镇-冒险者公会', dueMinePrev.事件.事件助手);
  const dueOverSubRes = renderWorldbook({
    statData: dueMineCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开旅馆。', statData: dueMinePrev }),
      makeFloorMsg({ isUser: true, mes: '去公会大厅看看。' }),
      makeFloorMsg({ isUser: false, mes: '走进公会大厅。', statData: dueMineCur }),
      makeFloorMsg({ isUser: true, mes: '打听近况。' }),
    ],
  });
  assert.match(dueOverSubRes.plot, /当地动态续写/);
  assert.match(dueOverSubRes.plot, /后续趋势：无人管则木栅倒塌外泄/);
  assert.match(dueOverSubRes.update, /本轮当地续写条件同步/);
  assert.match(dueOverSubRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01\/动向"/);
  assert.doesNotMatch(dueOverSubRes.update, /离场分岔线索检视/);

  // 3) jumpToAftermath 门槛 >= Math.max(cycleDays*3, 10)：快档 4 天推 发展（不跳过中段），10 天一步收束至 余波
  const fast4dSd = makeSd('复兴纪元488年-1月-5日', '银霜省-银溪镇-主街', dueMinePrev.事件.事件助手);
  const fast4dRes = renderWorldbook({
    statData: fast4dSd,
    chat: [makeFloorMsg({ isUser: false, mes: '清晨。', statData: fast4dSd }), makeFloorMsg({ isUser: true, mes: '出门。' })],
  });
  assert.match(fast4dRes.update, /`萌芽` → `发展`/);

  const fast10dSd = makeSd('复兴纪元488年-1月-11日', '银霜省-银溪镇-主街', dueMinePrev.事件.事件助手);
  const fast10dRes = renderWorldbook({
    statData: fast10dSd,
    chat: [makeFloorMsg({ isUser: false, mes: '十天后回到主街。', statData: fast10dSd }), makeFloorMsg({ isUser: true, mes: '四处看看。' })],
  });
  assert.match(fast10dRes.update, /`萌芽` → `余波`/);

  // 4) 同省邻镇续写当轮更新状态并置 已显现:false、移除 动向；次轮留在同省邻镇保持 +0 Token 不重播
  const neighborSd = makeSd('复兴纪元488年-1月-3日', '银霜省-霜港镇-海风酒馆', dueMinePrev.事件.事件助手);
  const neighborRes = renderWorldbook({
    statData: neighborSd,
    chat: [makeFloorMsg({ isUser: false, mes: '霜港镇酒馆人声鼎沸。', statData: neighborSd }), makeFloorMsg({ isUser: true, mes: '喝杯麦酒。' })],
  });
  assert.match(neighborRes.plot, /周边城镇风声续写/);
  assert.match(neighborRes.plot, /后续趋势：无人管则木栅倒塌外泄/);
  assert.match(neighborRes.update, /本轮周边风声续写条件同步/);
  assert.match(neighborRes.update, /"op":"insert","path":"\/事件\/事件助手\/活跃\/evt_01\/已显现","value":false/);
  assert.match(neighborRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01\/动向"/);
  assert.doesNotMatch(neighborRes.update, /已传闻/);

  // 5) 3 处红队状态机硬修：
  // 5a) 缺 上次推进日 仅走静默补锚点，绝不当天秒推跳态
  const missingDaySd = makeSd('复兴纪元488年-1月-1日', '银霜省-银溪镇-主街', {
    活跃: {
      evt_01: { 地标: '银霜省-银溪镇', 类别: '异象', 节奏: '快', 状态: '萌芽', 主题: '旧坑道', 现状: '银灰粉漏出' },
    },
  });
  const missingDayRes = renderWorldbook({
    statData: missingDaySd,
    chat: [makeFloorMsg({ isUser: false, mes: '走在主街。', statData: missingDaySd }), makeFloorMsg({ isUser: true, mes: '逛逛。' })],
  });
  assert.equal(missingDayRes.plot, '');
  assert.match(missingDayRes.update, /缺失推进日期补写/);
  assert.match(missingDayRes.update, /"op":"insert","path":"\/事件\/事件助手\/活跃\/evt_01\/上次推进日","value":"复兴纪元488年-1月-1日"/);
  assert.doesNotMatch(missingDayRes.update, /本轮当地续写条件同步/);

  // 5b) 非萌芽态缺 已显现 键默认 false（邻镇余波漏写 已显现:false 不被秒蒸池）
  const missingRevAftermathSd = makeSd('复兴纪元488年-1月-5日', '银霜省-霜港镇-酒馆', {
    活跃: {
      evt_01: { 地标: '银霜省-银溪镇', 类别: '异象', 节奏: '快', 状态: '余波', 上次推进日: '复兴纪元488年-1月-4日', 主题: '旧坑道', 现状: '矿道已封锁' },
    },
  });
  assert.deepEqual(renderWorldbook({
    statData: missingRevAftermathSd,
    chat: [makeFloorMsg({ isUser: false, mes: '霜港镇清晨。', statData: missingRevAftermathSd }), makeFloorMsg({ isUser: true, mes: '吃早饭。' })],
  }), { plot: '', update: '' });

  // 5c) 本地未显现 余波 满 21 天超期线时豁免 1 轮给返城目击机会，绝不返城当轮直接蒸池
  const localStaleAftermathSd = makeSd('复兴纪元488年-1月-25日', '银霜省-银溪镇-主街', {
    活跃: {
      evt_01: { 地标: '银霜省-银溪镇', 类别: '异象', 节奏: '快', 状态: '余波', 上次推进日: '复兴纪元488年-1月-1日', 主题: '旧坑道', 现状: '北郊矿道已永久砌砖封死', 已显现: false },
    },
  });
  const localStaleAfterRes = renderWorldbook({
    statData: localStaleAftermathSd,
    chat: [makeFloorMsg({ isUser: false, mes: '重返银溪镇。', statData: localStaleAftermathSd }), makeFloorMsg({ isUser: true, mes: '去北郊看看。' })],
  });
  assert.match(localStaleAfterRes.plot, /当地已有变化[\s\S]*北郊矿道已永久砌砖封死/);
  assert.doesNotMatch(localStaleAfterRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);

  // 5d) 日历偶发倒流（elapsedDays < 0）：直接当 0 天跳过，不强推、不强杀、不改 上次推进日
  const reversedDaySd = makeSd('复兴纪元488年-1月-1日', '银霜省-银溪镇-主街', {
    活跃: {
      evt_01: { 地标: '银霜省-银溪镇', 类别: '异象', 节奏: '快', 状态: '萌芽', 上次推进日: '复兴纪元488年-3月-10日', 主题: '旧坑道', 现状: '银灰粉漏出' },
      evt_02: { 地标: '青风省-渡口镇', 类别: '商贸', 节奏: '快', 状态: '余波', 上次推进日: '复兴纪元488年-3月-10日', 主题: '盐船', 现状: '已通航', 已显现: false },
    },
  });
  assert.deepEqual(renderWorldbook({
    statData: reversedDaySd,
    chat: [makeFloorMsg({ isUser: false, mes: '日常。', statData: reversedDaySd }), makeFloorMsg({ isUser: true, mes: '散步。' })],
  }), { plot: '', update: '' });

  // 6) 历史满 100 条且含脏元素（下标 5、80）：仅倒序清理 历史 脏下标 80、5 再补删 0；对象冷却 { 日期 } 正常生效
  const dirty100 = Array.from({ length: 100 }, (_, i) => (
    i === 5 || i === 80
      ? null
      : { 地标: `红丘省-地标${i}`, 摘要: `收场${i}`, 日期: '复兴纪元488年-1月-1日' }
  ));
  const dirtyTrimSd = makeSd('复兴纪元488年-2月-10日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 状态: '余波', 主题: '甲', 现状: '甲收场', 上次推进日: '复兴纪元488年-2月-5日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 状态: '余波', 主题: '乙', 现状: '乙收场', 上次推进日: '复兴纪元488年-2月-5日', 已显现: true },
      evt_03: { 地标: '红丘省-风车镇', 状态: '余波', 主题: '丙', 现状: '丙收场', 上次推进日: '复兴纪元488年-2月-5日', 已显现: true },
    },
    历史: dirty100,
    冷却: { '红丘省-风车镇': { 日期: '复兴纪元488年-2月-9日' } },
  });
  const dirtyTrimRes = renderWorldbook({
    statData: dirtyTrimSd,
    chat: [makeFloorMsg({ isUser: false, mes: '晴天。', statData: dirtyTrimSd }), makeFloorMsg({ isUser: true, mes: '散步。' })],
  });
  const idx80 = dirtyTrimRes.update.indexOf('/事件/事件助手/历史/80');
  const idx5 = dirtyTrimRes.update.indexOf('/事件/事件助手/历史/5');
  const idx0 = dirtyTrimRes.update.indexOf('/事件/事件助手/历史/0');
  assert.ok(idx80 !== -1 && idx5 !== -1 && idx0 !== -1);
  assert.ok(idx80 < idx5 && idx5 < idx0);
  assert.doesNotMatch(dirtyTrimRes.update, /"op":"remove","path":"\/事件\/事件助手\/冷却\/红丘省-风车镇"/);

  // 7) 萌芽态被动同步门槛收紧：长现状单/双通用动作词不击穿 +0 Token，且绝不吞没同城新子地点（如领主府）离场建档；真正回溯主题时仍精准唤醒
  const theftBaseEa = {
    活跃: {
      evt_01: {
        地标: '银霜省-银溪镇',
        类别: '治安',
        节奏: '快',
        状态: '萌芽',
        上次推进日: '复兴纪元488年-1月-1日',
        主题: '北街香料铺夜窃',
        现状: '北街香料铺后窗铜锁被撬开，柜台钱匣内数十枚银币不翼而飞，留有夜间潜入痕迹但掌柜尚未察觉。',
        动向: '天亮后商户报案可能引发镇卫队逐铺盘问',
      },
    },
  };
  const manorPrev = makeSd('复兴纪元488年-1月-1日', '银霜省-银溪镇-领主府东厢', theftBaseEa);
  const manorCur = makeSd('复兴纪元488年-1月-1日', '银霜省-银溪镇-南街小巷', theftBaseEa);
  // 玩家离开领主府时台词含“后窗”“撬开”“银币”等与 evt_01 现状重合的动作词，不得误拉 evt_01 被动同步；
  // 且因银溪镇当日已有萌芽项 evt_01，应进入「同日地标并案检视」原地升级而不新开第 2 槽，同时保留防整块覆写总禁令、回显旧动向与极简摘录
  const manorLeaveRes = renderWorldbook({
    statData: manorCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '你悄无声息撬开领主府东厢书房的暗格，拿走一份盖有火漆的税账密函后翻出后窗。', statData: manorPrev }),
      makeFloorMsg({ isUser: true, mes: '顺着墙影溜进南街小巷，把密函和几枚银币收好，今晚不回领主府了。' }),
      makeFloorMsg({ isUser: false, mes: '南街小巷一片寂静，远处巡逻灯火慢慢拐过街角。', statData: manorCur }),
      makeFloorMsg({ isUser: true, mes: '我收好撬锁铁丝，慢悠悠回旅馆后窗翻回房间睡觉。' }),
    ],
  });
  assert.equal(manorLeaveRes.plot, '');
  assert.doesNotMatch(manorLeaveRes.update, /当地事件被动按需同步/);
  assert.match(manorLeaveRes.update, /严禁对上述已存在容器执行整块 `insert` 或 `replace`/);
  assert.match(manorLeaveRes.update, /同日地标并案检视[\s\S]*领主府东厢/);
  assert.match(manorLeaveRes.update, /｜动向：天亮后商户报案可能引发镇卫队逐铺盘问/);
  assert.match(manorLeaveRes.update, /离开前后摘录：\[离开前\].*税账密函.*\[<user>动向\]/);
  assert.match(manorLeaveRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/主题"/);
  assert.match(manorLeaveRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/现状"/);
  assert.match(manorLeaveRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/动向"/);
  assert.doesNotMatch(manorLeaveRes.update, /"path":"\/事件\/事件助手\/活跃\/evt_01\/(?:状态|上次推进日|地标)"/);
  assert.doesNotMatch(manorLeaveRes.update, /"path":"\/事件\/事件助手\/活跃\/evt_02"/);

  // 同日跨城离开银溪镇抵达霜港镇时，同样命中同日地标并案检视并附跨城摘录
  const sameDayFrost = makeSd('复兴纪元488年-1月-1日', '银霜省-霜港镇-南门驿站', theftBaseEa);
  const crossMergeRes = renderWorldbook({
    statData: sameDayFrost,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离城前顺手撬开领主府东厢暗格带走密函。', statData: manorPrev }),
      makeFloorMsg({ isUser: true, mes: '连夜赶马车离开银溪镇前往霜港镇。' }),
      makeFloorMsg({ isUser: false, mes: '深夜抵达霜港镇南门驿站。', statData: sameDayFrost }),
      makeFloorMsg({ isUser: true, mes: '找旅店休息。' }),
    ],
  });
  assert.equal(crossMergeRes.plot, '');
  assert.match(crossMergeRes.update, /同日地标并案检视/);
  assert.match(crossMergeRes.update, /离开前后摘录：\[离开前\].*领主府东厢暗格/);

  // 长现状 发展态超期退池（isStaleDevelop）：为结案尾缀预留预算，完整保留“（时间推移后已自然平息）”绝不截碎
  const longStaleDevSd = makeSd('复兴纪元488年-4月-1日', '银霜省-霜港镇-主街', {
    活跃: {
      evt_01: {
        地标: '银霜省-银溪镇',
        类别: '异象',
        节奏: '中',
        状态: '发展',
        上次推进日: '复兴纪元488年-1月-1日',
        主题: '北郊旧坑道构装体异常重启风波',
        现状: '银溪镇北郊二号车轨处失控运矿构装体持续渗出腐蚀银灰粉并导致铁轨接缝大面积塌陷，锻造行会与镇卫队被迫封锁北郊岔口并连夜抽调工匠抢修木栅，但仍未彻底查明构装体核心在三年后突然重启的真实原因。',
      },
    },
  });
  const longStaleRes = renderWorldbook({
    statData: longStaleDevSd,
    chat: [makeFloorMsg({ isUser: false, mes: '春风和煦。', statData: longStaleDevSd }), makeFloorMsg({ isUser: true, mes: '喝杯麦酒。' })],
  });
  assert.match(longStaleRes.update, /（时间推移后已自然平息）"/);

  // 英文长主题与中英混合主题萌芽被动同步精准唤醒，且短英文“orc”不误撞“torch”
  const enArcSd = makeSd('复兴纪元488年-1月-1日', '银霜省-银溪镇-主街', {
    活跃: {
      evt_01: { 地标: '银霜省-银溪镇', 类别: '异象', 节奏: '快', 状态: '萌芽', 上次推进日: '复兴纪元488年-1月-1日', 主题: 'Blackwood', 现状: '林地深处传出异响。' },
      evt_02: { 地标: '银霜省-银溪镇', 类别: '治安', 节奏: '快', 状态: '萌芽', 上次推进日: '复兴纪元488年-1月-1日', 主题: 'orc', 现状: '荒野出现零星踪迹。' },
    },
  });
  assert.deepEqual(renderWorldbook({
    statData: enArcSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '夜色微凉。', statData: enArcSd }),
      makeFloorMsg({ isUser: true, mes: 'Light a torch on the street.' }),
    ],
  }), { plot: '', update: '' });
  assert.match(renderWorldbook({
    statData: enArcSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '夜色微凉。', statData: enArcSd }),
      makeFloorMsg({ isUser: true, mes: 'Check the Blackwood trail tonight.' }),
    ],
  }).update, /当地事件被动按需同步[\s\S]*`evt_01`/);
  const mixedArcSd = makeSd('复兴纪元488年-1月-1日', '银霜省-银溪镇-主街', {
    活跃: {
      evt_01: { 地标: '银霜省-银溪镇', 类别: '日常', 节奏: '快', 状态: '萌芽', 上次推进日: '复兴纪元488年-1月-1日', 主题: 'A区失火', 现状: '货棚余烟未散。' },
    },
  });
  assert.match(renderWorldbook({
    statData: mixedArcSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '夜色微凉。', statData: mixedArcSd }),
      makeFloorMsg({ isUser: true, mes: '我去看看A区失火那边收拾完没有。' }),
    ],
  }).update, /当地事件被动按需同步[\s\S]*`evt_01`/);

  // 隔天（1月-2日）在同城离开另一处异动现场时，因 evt_01 非当日创建，可正常开启第 2 槽 evt_02
  const nextDayPrev = makeSd('复兴纪元488年-1月-2日', '银霜省-银溪镇-北郊旧坑道', theftBaseEa);
  const nextDayCur = makeSd('复兴纪元488年-1月-2日', '银霜省-银溪镇-冒险者公会', theftBaseEa);
  const nextDayLeaveRes = renderWorldbook({
    statData: nextDayCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '旧坑道构装体渗出银灰粉。', statData: nextDayPrev }),
      makeFloorMsg({ isUser: true, mes: '不管它，直接回公会交差。' }),
      makeFloorMsg({ isUser: false, mes: '回到公会大厅。', statData: nextDayCur }),
      makeFloorMsg({ isUser: true, mes: '去酒馆休息。' }),
    ],
  });
  assert.equal(nextDayLeaveRes.plot, '');
  assert.match(nextDayLeaveRes.update, /离场分岔线索检视/);
  assert.match(nextDayLeaveRes.update, /"op":"insert","path":"\/事件\/事件助手\/活跃\/evt_02"/);

  // 同城普通停留在旅馆时仅提及单个泛词“北街”或现状动作词“钱匣”，保持真 +0 Token
  assert.deepEqual(renderWorldbook({
    statData: manorCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '小巷风声很轻。', statData: manorCur }),
      makeFloorMsg({ isUser: true, mes: '明天早上去北街吃碗热汤面，顺便数数钱匣里的零钱。' }),
    ],
  }), { plot: '', update: '' });

  // 玩家明确回头追查北街香料铺夜窃时，仍精准触发被动同步
  const revisitShopRes = renderWorldbook({
    statData: manorCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '夜色渐深。', statData: manorCur }),
      makeFloorMsg({ isUser: true, mes: '我不放心，决定绕回北街香料铺看看钱匣失窃的事有没有惊动巡卫。' }),
    ],
  });
  assert.equal(revisitShopRes.plot, '');
  assert.match(revisitShopRes.update, /当地事件被动按需同步/);
});

test('实机收口回归：聚落边缘源头归一、分段 isLocal 兜底、跨地标防重影与 <gametxt>/<options> 摘录去噪', () => {
  const geoTree = {
    places: [
      { id: 'continent', name: '阿斯塔利亚大陆', labels: ['大陆'] },
      { id: 'empire', name: '奥古斯提姆帝国', parent: 'continent', labels: ['帝国'] },
      { id: 'bsh', name: '碧霜省', parent: 'empire', labels: ['行省'] },
      { id: 'silverbrook', name: '银溪镇', parent: 'bsh', labels: ['城镇'] },
      { id: 'ashwood', name: '银灰森林', parent: 'bsh', labels: ['低危区域'] },
      { id: 'ethergard', name: '艾瑟嘉德', parent: 'empire', labels: ['主城'] },
    ],
  };

  // 1) 聚落边缘后缀源头归一：图谱模式下 银溪镇西郊 与 银溪镇-西郊 统一归为 碧霜省-银溪镇；无图谱模式下 银溪镇西郊 同样归为 碧霜省-银溪镇
  const edgePrevSd = makeSd('复兴纪元488年-1月-1日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇西郊-银灰森林外围-旧试采坑道口');
  const hyphenPrevSd = makeSd('复兴纪元488年-1月-1日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-西郊-银灰森林外围-旧试采坑道口');
  const edgeCurSd = makeSd('复兴纪元488年-1月-1日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-商业区-冒险者公会大厅');
  for (const [prevSd, useLocalVars] of [
    [edgePrevSd, { runtime_geo_compact_data: geoTree }],
    [hyphenPrevSd, { runtime_geo_compact_data: geoTree }],
    [edgePrevSd, {}],
  ]) {
    const res = renderWorldbook({
      statData: edgeCurSd,
      localVars: useLocalVars,
      chat: [
        makeFloorMsg({ isUser: false, mes: '构装体抽空核心三年却自行撞栅栏漏银粉。', statData: prevSd }),
        makeFloorMsg({ isUser: true, mes: '不管它，直接回公会交差。' }),
        makeFloorMsg({ isUser: false, mes: '回到冒险者公会。', statData: edgeCurSd }),
        makeFloorMsg({ isUser: true, mes: '去酒馆歇着。' }),
      ],
    });
    assert.equal(res.plot, '');
    assert.match(res.update, /离场分岔线索检视/);
    assert.match(res.update, /"地标":"碧霜省-银溪镇"/);
    assert.doesNotMatch(res.update, /"地标":"碧霜省-旧试采坑道口"/);
  }

  const geoVars = { runtime_geo_compact_data: geoTree };
  // 1a) 无图谱模式边缘反例：纯方位/分区子点（正城门外/内城门外/东港入口/前哨站外围）不截断覆盖真正城镇；艾瑟嘉德城外/白石港入口/白桦村口正确归一；荒废古堡外围/地下城入口/碧霜省外围不误当聚落
  for (const [fromLoc, expectLandmark] of [
    ['奥古斯提姆帝国-碧霜省-风车镇-正城门外', '碧霜省-风车镇'],
    ['奥古斯提姆帝国-碧霜省-艾瑟嘉德-内城门外', '碧霜省-艾瑟嘉德'],
    ['奥古斯提姆帝国-碧霜省-白石城-东港入口', '碧霜省-白石城'],
    ['奥古斯提姆帝国-碧霜省-白石镇-前哨站外围', '碧霜省-白石镇'],
    ['奥古斯提姆帝国-碧霜省-白石港入口', '碧霜省-白石港'],
    ['奥古斯提姆帝国-碧霜省-白桦村口', '碧霜省-白桦村'],
    ['奥古斯提姆帝国-碧霜省-荒废古堡外围-地窖', '碧霜省-荒废古堡外围'],
    ['奥古斯提姆帝国-碧霜省-地下城入口', '碧霜省-地下城入口'],
    ['奥古斯提姆帝国-碧霜省外围-无名哨塔', '无名哨塔'],
  ]) {
    const fPrev = makeSd('复兴纪元488年-1月-1日', fromLoc);
    const fRes = renderWorldbook({
      statData: edgeCurSd,
      localVars: {},
      chat: [
        makeFloorMsg({ isUser: false, mes: '路过一处异常现场。', statData: fPrev }),
        makeFloorMsg({ isUser: true, mes: '转身赶去银溪镇。' }),
        makeFloorMsg({ isUser: false, mes: '抵达银溪镇。', statData: edgeCurSd }),
        makeFloorMsg({ isUser: true, mes: '进公会。' }),
      ],
    });
    assert.match(fRes.update, new RegExp(`"地标":"[^"]*${expectLandmark}"`), `期望 ${fromLoc} 归属包含 ${expectLandmark}`);
  }
  const etherPrev = makeSd('复兴纪元488年-1月-1日', '奥古斯提姆帝国-艾瑟嘉德城外-北大道');
  const etherRes = renderWorldbook({
    statData: edgeCurSd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '城外商队受阻。', statData: etherPrev }),
      makeFloorMsg({ isUser: true, mes: '前往银溪镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达银溪镇。', statData: edgeCurSd }),
      makeFloorMsg({ isUser: true, mes: '歇脚。' }),
    ],
  });
  assert.match(etherRes.update, /"地标":"奥古斯提姆帝国-艾瑟嘉德"/);

  // 1b) 纯野外点（不含城镇段）仍保留为独立地标；高置信静默空间严格 +0 Token；合法西幻词 结界外/结界外围/星界观象台 不误杀
  const pureWildPrev = makeSd('复兴纪元488年-1月-1日', '奥古斯提姆帝国-碧霜省-银灰森林外围-旧试采坑道口');
  const pureWildRes = renderWorldbook({
    statData: edgeCurSd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '森林深处旧坑道漏出银灰粉。', statData: pureWildPrev }),
      makeFloorMsg({ isUser: true, mes: '离开坑道回镇上。' }),
      makeFloorMsg({ isUser: false, mes: '回到银溪镇公会。', statData: edgeCurSd }),
      makeFloorMsg({ isUser: true, mes: '交差。' }),
    ],
  });
  assert.match(pureWildRes.update, /离地标线索检视/);
  assert.match(pureWildRes.update, /"地标":"碧霜省-旧试采坑道口"/);

  for (const quietLoc of ['虚空回廊-偏殿', '拉曼查原野', '时空夹缝', '星界']) {
    const qPrev = makeSd('复兴纪元488年-1月-1日', quietLoc);
    assert.deepEqual(renderWorldbook({
      statData: edgeCurSd,
      localVars: geoVars,
      chat: [
        makeFloorMsg({ isUser: false, mes: '静默空间内微光闪烁。', statData: qPrev }),
        makeFloorMsg({ isUser: true, mes: '返回现世。' }),
        makeFloorMsg({ isUser: false, mes: '回到银溪镇。', statData: edgeCurSd }),
        makeFloorMsg({ isUser: true, mes: '走走。' }),
      ],
    }), { plot: '', update: '' });
  }
  for (const safeLoc of ['奥古斯提姆帝国-碧霜省-银溪镇-法阵结界外', '奥古斯提姆帝国-碧霜省-银溪镇-星界观象台']) {
    const safePrev = makeSd('复兴纪元488年-1月-1日', safeLoc);
    const safeRes = renderWorldbook({
      statData: edgeCurSd,
      localVars: geoVars,
      chat: [
        makeFloorMsg({ isUser: false, mes: '符文石柱发出低鸣。', statData: safePrev }),
        makeFloorMsg({ isUser: true, mes: '返回公会。' }),
        makeFloorMsg({ isUser: false, mes: '回到公会。', statData: edgeCurSd }),
        makeFloorMsg({ isUser: true, mes: '歇着。' }),
      ],
    });
    assert.match(safeRes.update, /离场分岔线索检视/, `合法地点 ${safeLoc} 不得被误判为静默空间`);
  }

  // 2) 老档/独立野外地标尾段 isLocal 兜底：evt_01 记 碧霜省-旧试采坑道口，重返 银溪镇-西郊-...-旧试采坑道口 精准命中 isLocal
  const legacyAditEa = {
    活跃: {
      evt_01: {
        地标: '碧霜省-旧试采坑道口',
        类别: '异象',
        节奏: '中',
        状态: '发展',
        上次推进日: '复兴纪元488年-1月-4日',
        已显现: false,
        主题: '废弃构装体漏粉与铁轨沉降',
        现状: '锻造行会已运来大批木桩封锁坑道口，城卫队随行盯防，银粉来源仍未查明。',
      },
    },
  };
  const revisitHyphenSd = makeSd(
    '复兴纪元488年-1月-4日',
    '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-西郊-银灰森林外围-旧试采坑道口',
    legacyAditEa,
  );
  const revisitHyphenRes = renderWorldbook({
    statData: revisitHyphenSd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '来到西郊坑道警戒绳外。', statData: revisitHyphenSd }),
      makeFloorMsg({ isUser: true, mes: '看看木桩里面的情况。' }),
    ],
  });
  assert.match(revisitHyphenRes.plot, /当地已有变化[\s\S]*锻造行会已运来大批木桩封锁坑道口/);
  assert.match(revisitHyphenRes.update, /"path":"\/事件\/事件助手\/活跃\/evt_01\/已显现","value":true/);

  // 2b) 上游广域地理段（银月河谷/银灰森林）绝不因 normSegs 包含而被误判为城镇/洞穴本地
  const valleyEventEa = {
    活跃: {
      evt_01: {
        地标: '碧霜省-银月河谷',
        类别: '异象',
        节奏: '中',
        状态: '发展',
        上次推进日: '复兴纪元488年-1月-4日',
        已显现: false,
        主题: '河谷冻雾异常',
        现状: '银月河谷中段连续三天浓雾不散。',
      },
    },
  };
  const inTownSameDaySd = makeSd('复兴纪元488年-1月-4日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-商业区-铜麦穗酒馆', legacyAditEa);
  assert.deepEqual(renderWorldbook({
    statData: inTownSameDaySd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '酒馆暖洋洋的。', statData: inTownSameDaySd }),
      makeFloorMsg({ isUser: true, mes: '喝杯麦酒。' }),
    ],
  }), { plot: '', update: '' });
  assert.deepEqual(renderWorldbook({
    statData: makeSd('复兴纪元488年-1月-4日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-商业区-铜麦穗酒馆', valleyEventEa),
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '酒馆暖洋洋的。', statData: makeSd('复兴纪元488年-1月-4日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-商业区-铜麦穗酒馆', valleyEventEa) }),
      makeFloorMsg({ isUser: true, mes: '喝杯麦酒。' }),
    ],
  }), { plot: '', update: '' });

  // 2c) 老档退池同轮从含该尾段的城镇路径跨城离开时，prevClosingNow 同步拦住防复抓
  const closingLegacyEa = {
    活跃: {
      evt_01: {
        地标: '碧霜省-旧试采坑道口',
        类别: '异象',
        节奏: '中',
        状态: '余波',
        上次推进日: '复兴纪元488年-1月-4日',
        已显现: true,
        主题: '废弃构装体漏粉与铁轨沉降',
        现状: '行会已彻底封停旧试采坑道口。',
      },
    },
  };
  const closePrevSd = makeSd('复兴纪元488年-1月-5日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-西郊-银灰森林外围-旧试采坑道口', closingLegacyEa);
  const closeNextCitySd = makeSd('复兴纪元488年-1月-5日', '奥古斯提姆帝国-艾瑟嘉德-主街', closingLegacyEa);
  const closeLeaveRes = renderWorldbook({
    statData: closeNextCitySd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '坑道口已砌死封停。', statData: closePrevSd }),
      makeFloorMsg({ isUser: true, mes: '启程前往艾瑟嘉德。' }),
      makeFloorMsg({ isUser: false, mes: '抵达艾瑟嘉德。', statData: closeNextCitySd }),
      makeFloorMsg({ isUser: true, mes: '进城逛逛。' }),
    ],
  });
  assert.match(closeLeaveRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.doesNotMatch(closeLeaveRes.update, /离地标线索检视/);

  // 跨省同名段不误判 isLocal
  const otherProvSameSegSd = makeSd('复兴纪元488年-1月-4日', '奥古斯提姆帝国-红丘省-红叶镇-旧试采坑道口', legacyAditEa);
  assert.deepEqual(renderWorldbook({
    statData: otherProvSameSegSd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '红丘省旧坑道口风声很轻。', statData: otherProvSameSegSd }),
      makeFloorMsg({ isUser: true, mes: '路过看看。' }),
    ],
  }), { plot: '', update: '' });

  // 3) 建档轮跨地标只读防重影：同省条目排在外省之前，缺主题时裁剪 status 防过长
  const multiProvEa = {
    活跃: {
      evt_01: {
        地标: '红丘省-红叶镇',
        类别: '商贸',
        节奏: '中',
        状态: '萌芽',
        上次推进日: '复兴纪元488年-1月-4日',
        主题: '外省粮价波动',
        现状: '外省粮车延误。',
      },
      evt_02: {
        地标: '碧霜省-旧试采坑道口',
        类别: '异象',
        节奏: '中',
        状态: '发展',
        上次推进日: '复兴纪元488年-1月-4日',
        已显现: false,
        主题: '废弃构装体漏粉与铁轨沉降',
        现状: '锻造行会已封锁坑道口。',
      },
    },
  };
  const townPrevSd = makeSd('复兴纪元488年-1月-4日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-商业区-主街十字路口', multiProvEa);
  const townCurSd = makeSd('复兴纪元488年-1月-4日', '奥古斯提姆帝国-碧霜省-银月河谷-银溪镇-商业区-橡木蹄旅店一楼餐厅', multiProvEa);
  const crossDedupRes = renderWorldbook({
    statData: townCurSd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '在十字路口和朋友告别。', statData: townPrevSd }),
      makeFloorMsg({ isUser: true, mes: '回橡木蹄旅店吃早饭。' }),
      makeFloorMsg({ isUser: false, mes: '走进橡木蹄旅店餐厅。', statData: townCurSd }),
      makeFloorMsg({ isUser: true, mes: '点份吐司浓汤。' }),
    ],
  });
  assert.equal(crossDedupRes.plot, '');
  assert.match(crossDedupRes.update, /其他地标已有只读条目（禁止修改，严禁将以下已建档事件重复建档到当前地标）：\[碧霜省-旧试采坑道口\] 废弃构装体漏粉与铁轨沉降；\[红丘省-红叶镇\] 外省粮价波动/);

  // 4) _extractPublicSnippet 去噪不扩字：优先抽 <gametxt>、剥 <options> 与带时间特征的首行 @ 顶栏，绝不误吞含 @ 正文或单行 div 顶栏后的正文
  const noisyPrimeMsg = [
    '<think_nya>内部思考：准备渲染矿道异常</think_nya>',
    '复兴纪元488年-01月-01日-星期一-10:59 @ 阿斯塔利亚大陆中东部-奥古斯提姆帝国-碧霜省-银灰森林外围-旧试采坑道口| -3~1℃｜晴间薄雾',
    '<gametxt>哲塔脸色发白：“旧坑道里的运矿构装体三年前就抽空驱动核心了，平时只用炉灰润滑，昨天还没破口，怎么会突然自启并冒出腐蚀性银灰粉？”</gametxt>',
    '<options>5. 艾登嚷嚷着这鬼地方要塌了先退十米。 6. 艾登决定不管铁罐头直接回银溪镇公会交差。</options>',
    '<UpdateVariable>[]</UpdateVariable>',
  ].join('\n');
  const cleanSnipRes = renderWorldbook({
    statData: edgeCurSd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: noisyPrimeMsg, statData: pureWildPrev }),
      makeFloorMsg({ isUser: true, mes: '挥手离开旧坑道回银溪镇公会交差。' }),
      makeFloorMsg({ isUser: false, mes: '回到银溪镇冒险者公会。', statData: edgeCurSd }),
      makeFloorMsg({ isUser: true, mes: '交付测绘仪。' }),
    ],
  });
  assert.match(cleanSnipRes.update, /三年前就抽空驱动核心了/);
  assert.doesNotMatch(cleanSnipRes.update, /复兴纪元488年-01月-01日-星期一-10:59 @/);
  assert.doesNotMatch(cleanSnipRes.update, /艾登嚷嚷着这鬼地方要塌了/);

  // 4b) <gametxt> 内含邮箱 @ 正文不被清空；单行 <div>时间 @ 地点 | 天气</div>正文 不吞紧邻正文
  for (const [edgeMsg, mustKeep] of [
    ['<gametxt>调查员记下匿名邮箱 contact@guild.org 后转身离开旧坑道。</gametxt>', 'contact@guild.org'],
    ['<div class="bar">复兴纪元488年-01月-01日-星期一-10:59 @ 奥古斯提姆帝国-碧霜省-银灰森林-旧试采坑道口 | -3~1℃｜晴</div>暗青色构装体三年前已抽空核心，今日却裂壳渗出腐蚀性银灰粉。<options>5. 选项五杂讯</options>', '三年前已抽空核心'],
  ]) {
    const edgeSnipRes = renderWorldbook({
      statData: edgeCurSd,
      localVars: geoVars,
      chat: [
        makeFloorMsg({ isUser: false, mes: edgeMsg, statData: pureWildPrev }),
        makeFloorMsg({ isUser: true, mes: '回镇上。' }),
        makeFloorMsg({ isUser: false, mes: '回到银溪镇。', statData: edgeCurSd }),
        makeFloorMsg({ isUser: true, mes: '歇脚。' }),
      ],
    });
    assert.match(edgeSnipRes.update, new RegExp(mustKeep));
    assert.doesNotMatch(edgeSnipRes.update, /选项五杂讯/);
  }
});

test('地标冷冻室（历史 + 未目击）：无条件腾槽、三档时距解冻、互斥防下标错位与历史常驻追问', () => {
  const geoTree = {
    places: [
      { id: 'continent', name: '阿斯塔利亚大陆', labels: ['大陆'] },
      { id: 'empire', name: '奥古斯提姆帝国', parent: 'continent', labels: ['帝国'] },
      { id: 'bsh', name: '碧霜省', parent: 'empire', labels: ['行省'] },
      { id: 'silverbrook', name: '银溪镇', parent: 'bsh', labels: ['城镇'] },
      { id: 'frostport', name: '霜港镇', parent: 'bsh', labels: ['城镇'] },
    ],
  };
  const geoVars = { runtime_geo_compact_data: geoTree };

  // 1) 离地余波满 7/15/30 天 & 离地发展态超期自然平息均无条件入历史带 未目击:true（不写冷却）；亲眼看过 normalClose 进历史不带 未目击 且精准只写霜港镇冷却
  const offstageAftermathSd = makeSd('复兴纪元488年-1月-22日', '奥古斯提姆帝国-碧霜省-霜港镇-酒馆', {
    活跃: {
      evt_01: { 地标: '碧霜省-银溪镇', 类别: '异象', 节奏: '中', 状态: '余波', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false, 主题: '旧坑道异变', 现状: '锻造行会已彻底钉死西郊坑道木栅。' },
      evt_02: { 地标: '碧霜省-霜港镇', 类别: '商贸', 节奏: '中', 状态: '余波', 上次推进日: '复兴纪元488年-1月-20日', 已显现: true, 主题: '盐船晚点', 现状: '码头货流已恢复顺畅。' },
      evt_03: { 地标: '碧霜省-银溪镇', 类别: '日常', 节奏: '快', 状态: '发展', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true, 主题: '北桥抢修', 现状: '北河木桥仍在搭脚手架。' },
    },
  });
  const retireBothRes = renderWorldbook({
    statData: offstageAftermathSd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '酒馆清晨。', statData: offstageAftermathSd }), makeFloorMsg({ isUser: true, mes: '喝碗热汤。' })],
  });
  assert.equal(retireBothRes.plot, '');
  assert.match(retireBothRes.update, /"地标":"碧霜省-银溪镇"[^}]*"摘要":"旧坑道异变[^"]*"[^}]*"未目击":true/);
  assert.match(retireBothRes.update, /"地标":"碧霜省-银溪镇"[^}]*时间推移后已自然平息[^}]*"未目击":true/);
  assert.doesNotMatch(retireBothRes.update, /"地标":"碧霜省-霜港镇"[^}]*"未目击":true/);
  assert.match(retireBothRes.update, /"碧霜省-霜港镇":"复兴纪元488年-1月-22日"/);
  assert.doesNotMatch(retireBothRes.update, /"冷却"[^}]*"碧霜省-银溪镇"/);

  // 2) 冷冻期间：在同省邻镇（霜港镇）绝不触发解冻，保持真 +0 Token
  const frozenHistory = [
    { 地标: '碧霜省-银溪镇', 摘要: '旧坑道异变：锻造行会已彻底钉死西郊坑道木栅。', 日期: '复兴纪元488年-1月-7日', 未目击: true },
    { 地标: '碧霜省-银溪镇', 摘要: '旧桥抢修：北河木桥已加固恢复通行。', 日期: '复兴纪元488年-1月-12日', 未目击: true },
  ];
  const neighborStaySd = makeSd('复兴纪元488年-1月-20日', '奥古斯提姆帝国-碧霜省-霜港镇-酒馆', { 活跃: {}, 历史: frozenHistory });
  assert.deepEqual(renderWorldbook({
    statData: neighborStaySd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '霜港镇阳光很好。', statData: neighborStaySd }), makeFloorMsg({ isUser: true, mes: '出去逛逛。' })],
  }), { plot: '', update: '' });

  // 3) 真实两楼镇内走动（城门 → 主街）与跨城抵达故地第 1 轮（霜港镇 → 银溪镇）均不被建档饿死，单轮解冻最近 1 条且同条目不重复出现在地方历史参考中
  const gatePrevSd = makeSd('复兴纪元488年-1月-20日', '奥古斯提姆帝国-碧霜省-银溪镇-西城门', { 活跃: {}, 历史: frozenHistory });
  const returnShortSd = makeSd('复兴纪元488年-1月-20日', '奥古斯提姆帝国-碧霜省-银溪镇-商业区-主街', { 活跃: {}, 历史: frozenHistory });
  const returnShortRes = renderWorldbook({
    statData: returnShortSd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '穿过西城门。', statData: gatePrevSd }),
      makeFloorMsg({ isUser: true, mes: '往商业区主街走。' }),
      makeFloorMsg({ isUser: false, mes: '重返银溪镇主街。', statData: returnShortSd }),
      makeFloorMsg({ isUser: true, mes: '以前西郊旧坑道和北河木桥后来怎么样了？' }),
    ],
  });
  assert.match(returnShortRes.plot, /当地过往痕迹[\s\S]*北河木桥已加固恢复通行/);
  assert.match(returnShortRes.plot, /已过约8天/);
  assert.match(returnShortRes.update, /"op":"remove","path":"\/事件\/事件助手\/历史\/1\/未目击"/);
  assert.doesNotMatch(returnShortRes.update, /\/事件\/事件助手\/历史\/0\/未目击/);
  assert.doesNotMatch(returnShortRes.update, /离场分岔线索检视/);
  // 同条目（idx=1）不得在 地方历史参考 中重复渲染，而 idx=0 旧坑道应正常召回
  const shortPlotParts = returnShortRes.plot.split('地方历史参考');
  assert.equal(shortPlotParts.length, 2);
  assert.match(shortPlotParts[1], /旧坑道异变/);
  assert.doesNotMatch(shortPlotParts[1], /北河木桥已加固恢复通行/);

  // 3b) 跨城抵达故地第 1 轮（霜港镇 → 银溪镇）：同时允许对前城 霜港镇 做后台建档检视，且不挡住 银溪镇 当轮解冻
  const crossArriveRes = renderWorldbook({
    statData: returnShortSd,
    localVars: geoVars,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开霜港镇码头。', statData: neighborStaySd }),
      makeFloorMsg({ isUser: true, mes: '乘车返回银溪镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达银溪镇主街。', statData: returnShortSd }),
      makeFloorMsg({ isUser: true, mes: '进镇逛逛。' }),
    ],
  });
  assert.match(crossArriveRes.plot, /当地过往痕迹[\s\S]*北河木桥已加固恢复通行/);
  assert.match(crossArriveRes.update, /"op":"remove","path":"\/事件\/事件助手\/历史\/1\/未目击"/);
  assert.match(crossArriveRes.update, /离地标线索检视[\s\S]*碧霜省-霜港镇/);

  // 3c) 脏历史下标夹杂（[0]=null, [1]=缺摘要, [2]=尾段命中有效条）精准删除原数组下标 /历史/2/未目击；缺日期兜底不渲染 null天；日历倒流与 未目击:false 不误解冻
  const dirtyIdxSd = makeSd('复兴纪元488年-2月-10日', '奥古斯提姆帝国-碧霜省-银溪镇-西郊-旧试采坑道口', {
    活跃: {},
    历史: [
      null,
      { 地标: '碧霜省-银溪镇', 日期: '复兴纪元488年-1月-5日', 未目击: true },
      { 地标: '碧霜省-旧试采坑道口', 摘要: '坑道口已彻底封停。', 日期: '', 未目击: 'true' },
      { 地标: '碧霜省-银溪镇', 摘要: '未来倒流项。', 日期: '复兴纪元488年-5月-1日', 未目击: true },
      { 地标: '碧霜省-银溪镇', 摘要: '已目击假值项。', 日期: '复兴纪元488年-2月-9日', 未目击: false },
    ],
  });
  const dirtyIdxRes = renderWorldbook({
    statData: dirtyIdxSd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '回到旧试采坑道口。', statData: dirtyIdxSd }), makeFloorMsg({ isUser: true, mes: '四处看看。' })],
  });
  assert.match(dirtyIdxRes.plot, /当地过往痕迹[\s\S]*坑道口已彻底封停/);
  assert.doesNotMatch(dirtyIdxRes.plot, /已过约null天/);
  assert.match(dirtyIdxRes.update, /"op":"remove","path":"\/事件\/事件助手\/历史\/2\/未目击"/);
  assert.doesNotMatch(dirtyIdxRes.update, /未来倒流项|已目击假值项/);

  // 4) 三档时距提示：中别（45天）与长别（120天）；且私密居室内硬延迟 +0 Token
  const midSd = makeSd('复兴纪元488年-2月-22日', '奥古斯提姆帝国-碧霜省-银溪镇-商业区-主街', {
    活跃: {},
    历史: [{ 地标: '碧霜省-银溪镇', 摘要: '旧坑道已封停。', 日期: '复兴纪元488年-1月-7日', 未目击: true }],
  });
  const midRes = renderWorldbook({
    statData: midSd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '走在主街上。', statData: midSd }), makeFloorMsg({ isUser: true, mes: '买个面包。' })],
  });
  assert.match(midRes.plot, /当地过往痕迹/);
  assert.match(midRes.plot, /已过约45天/);
  assert.match(midRes.plot, /临时措施大多已撤除或转为常态/);
  assert.match(midRes.update, /当地过往痕迹呈现条件同步/);
  assert.match(midRes.update, /"op":"remove","path":"\/事件\/事件助手\/历史\/0\/未目击"/);

  const longSd = makeSd('复兴纪元488年-5月-7日', '奥古斯提姆帝国-碧霜省-银溪镇-商业区-主街', midSd.事件.事件助手);
  const longRes = renderWorldbook({
    statData: longSd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '初夏的主街。', statData: longSd }), makeFloorMsg({ isUser: true, mes: '买杯冰饮。' })],
  });
  assert.match(longRes.plot, /已过约120天/);
  assert.match(longRes.plot, /自然消退、被掩盖或被新事物取代/);

  const privateRoomSd = makeSd('复兴纪元488年-2月-22日', '奥古斯提姆帝国-碧霜省-银溪镇-霜松旅店二楼客房', midSd.事件.事件助手);
  assert.deepEqual(renderWorldbook({
    statData: privateRoomSd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '关上客房门。', statData: privateRoomSd }), makeFloorMsg({ isUser: true, mes: '早点休息。' })],
  }), { plot: '', update: '' });

  // 5) 下标防错位：同轮有活跃条目退池写入 历史 时，严格互斥不解冻，避免数组裁剪导致 /历史/<idx>/未目击 删错条
  const retireMutexSd = makeSd('复兴纪元488年-2月-22日', '奥古斯提姆帝国-碧霜省-银溪镇-商业区-主街', {
    活跃: {
      evt_01: { 地标: '碧霜省-霜港镇', 类别: '商贸', 节奏: '快', 状态: '余波', 上次推进日: '复兴纪元488年-2月-20日', 已显现: true, 主题: '盐船', 现状: '已恢复通航。' },
    },
    历史: [{ 地标: '碧霜省-银溪镇', 摘要: '旧坑道已封停。', 日期: '复兴纪元488年-1月-7日', 未目击: true }],
  });
  const retireMutexRes = renderWorldbook({
    statData: retireMutexSd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '走在主街上。', statData: retireMutexSd }), makeFloorMsg({ isUser: true, mes: '逛逛。' })],
  });
  assert.equal(retireMutexRes.plot, '');
  assert.match(retireMutexRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.doesNotMatch(retireMutexRes.update, /\/未目击/);

  // 6) 消冻后（已移除 未目击）：平时 +0 Token，但玩家开口追问时仍可从 历史 正常召回
  const seenArchiveSd = makeSd('复兴纪元488年-2月-22日', '奥古斯提姆帝国-碧霜省-银溪镇-商业区-主街', {
    活跃: {},
    历史: [{ 地标: '碧霜省-银溪镇', 摘要: '旧坑道已封停。', 日期: '复兴纪元488年-1月-7日' }],
  });
  assert.deepEqual(renderWorldbook({
    statData: seenArchiveSd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '晴天。', statData: seenArchiveSd }), makeFloorMsg({ isUser: true, mes: '买个热面包。' })],
  }), { plot: '', update: '' });
  const recallAfterUnfreeze = renderWorldbook({
    statData: seenArchiveSd,
    localVars: geoVars,
    chat: [makeFloorMsg({ isUser: false, mes: '晴天。', statData: seenArchiveSd }), makeFloorMsg({ isUser: true, mes: '以前西郊旧坑道后来怎么了？' })],
  });
  assert.match(recallAfterUnfreeze.plot, /地方历史参考[\s\S]*旧坑道已封停/);
  assert.equal(recallAfterUnfreeze.update, '');
});
