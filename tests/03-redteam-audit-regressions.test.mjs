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

  // 1) 主城 6 层换街区/换店铺绝不误判离地标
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
  assert.deepEqual(sameCityRes, { plot: '', update: '' });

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

  // 4) 无图谱：2 段 红叶镇-酒馆 -> 红叶镇-铁匠铺、带括号 风车镇（酒馆）-> 风车镇、3 段 帝国-红丘省-北境驿站
  const sNoGeo1 = makeSd('复兴纪元488年-1月-2日', '红叶镇-酒馆');
  const sNoGeo2 = makeSd('复兴纪元488年-1月-2日', '红叶镇-铁匠铺');
  assert.deepEqual(renderWorldbook({
    statData: sNoGeo2,
    chat: [
      makeFloorMsg({ isUser: false, mes: '酒馆。', statData: sNoGeo1 }),
      makeFloorMsg({ isUser: true, mes: '去铁匠铺。' }),
      makeFloorMsg({ isUser: false, mes: '铁匠铺。', statData: sNoGeo2 }),
      makeFloorMsg({ isUser: true, mes: '看看。' }),
    ],
  }), { plot: '', update: '' });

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

test('红队模型写歪字段自愈与防死循环：潜伏写 false 不反刍、态近义词不回退、类自创词归类去重、坏日期自愈与非法冷却清理', () => {
  // 1) 潜伏写已显现:false 在当地绝不反刍剧透；且允许正常当地解冻
  const lurkFalseSd = makeSd('复兴纪元488年-1月-5日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '失窃', 现状: '尚无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  const lurkRes = renderWorldbook({
    statData: lurkFalseSd,
    chat: [makeFloorMsg({ isUser: false, mes: '城内日常。', statData: lurkFalseSd }), makeFloorMsg({ isUser: true, mes: '散步。' })],
  });
  assert.equal(lurkRes.plot, '');
  assert.match(lurkRes.update, /本轮当地静默演化[\s\S]*`潜伏` → `显化`/);

  // 2) 态写近义词 "收尾" 不回退潜伏（视为余波直接退池）；类写自创词 "犯罪" 归入 治安 并触发同城同类去重；非法月日冷却被清理
  const messySd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 态: '收尾', 脉络: '旧案', 现状: '早已平息', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_02: { 地标: '青风省-渡口镇', 类: '治安', 态: '显化', 脉络: '码头案一', 现状: '查问中', 上次推进日: '复兴纪元488年-1月-9日', 已显现: true },
      evt_03: { 地标: '青风省-渡口镇', 类: '犯罪', 态: '潜伏', 脉络: '码头案二', 现状: '重复', 上次推进日: '复兴纪元488年-1月-9日', 已显现: true },
      evt_badloc: { 地标: '---', 态: '潜伏', 脉络: '脏地标', 现状: '应删' },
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

  // 3) 损坏日期（"昨日"）或未来日期不形成永久僵尸槽，而是纳入自愈演化并覆写回合法日期；ISO 紧跟中文与 1月31日→2月1日正确算差
  const badDateSd = makeSd('488-02-01清晨', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '坏日测试', 现状: '测试', 上次推进日: '昨日' },
    },
  });
  const badDateRes = renderWorldbook({
    statData: badDateSd,
    chat: [makeFloorMsg({ isUser: false, mes: '清晨。', statData: badDateSd }), makeFloorMsg({ isUser: true, mes: '出门。' })],
  });
  assert.match(badDateRes.update, /本轮离地静默演化/);
  assert.match(badDateRes.update, /"value":"488-02-01"/);

  const day31Sd = makeSd('复兴纪元488年-2月-1日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '跨31日', 现状: '测试', 上次推进日: '复兴纪元488年-1月-31日' },
    },
  });
  assert.match(renderWorldbook({
    statData: day31Sd,
    chat: [makeFloorMsg({ isUser: false, mes: '初春。', statData: day31Sd }), makeFloorMsg({ isUser: true, mes: '出门。' })],
  }).update, /本轮离地静默演化/);
});

test('100 条旧事常态防击穿、指名外省 2 字地标不被吞、主动破案续链、同城跳天轻扫与三件套防死锁', () => {
  // 1) 50 条外省旧事含高频日常词（酒馆/城门/卫兵/恢复等），玩家在红丘省说日常语句与日常问价必须 +0 Token；指名 2 字外省地标“黑港”精准召回
  const manyArchive = Array.from({ length: 49 }, (_, i) => ({
    地标: `青风省-外镇${i}`,
    事: `城门卫兵巡逻查问酒馆客人，集市商贩生意恢复正常`,
    日: '复兴纪元488年-1月-1日',
  }));
  manyArchive.push({ 地标: '青风省-黑港', 事: '黑港船坞失火后已重建并恢复通航', 日: '复兴纪元488年-1月-1日' });
  manyArchive.push({ 地标: '红丘省-白石村', 事: '石桥坍塌后已重修并恢复正常通车', 日: '复兴纪元488年-1月-1日' });
  const archSd = makeSd('复兴纪元488年-2月-10日', '红丘省-红叶镇', { 活跃: {}, 旧事: manyArchive });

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
      evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 态: '显化', 脉络: '假骑士拦截药材车队', 现状: '北道假骑士强收过路费', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const chaseRes = renderWorldbook({
    statData: chaseSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '你们在北道截住了那伙拦截药材车队的假骑士，对方举手投降。', statData: chaseSd }),
      makeFloorMsg({ isUser: true, mes: '我把这帮人全绑了交给镇口官兵，完事收工。' }),
    ],
  });
  assert.match(chaseRes.update, /当地事态被动按需同步/);

  // 3) 同城原地跳 >=2 天触发驻留轻扫；强推（2倍周期）优先于普通离地捕获防连续跨城饿死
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
  assert.match(jumpScanRes.update, /驻留地标伏笔轻扫/);

  const forceOverCapturePrev = makeSd('复兴纪元488年-1月-10日', '红丘省-白石村', {
    活跃: { evt_01: { 地标: '青风省-渡口镇', 类: '商贸', 节拍: '常', 态: '潜伏', 脉络: '久憋商案', 现状: '货少', 上次推进日: '复兴纪元488年-1月-1日' } },
  });
  const forceOverCaptureCur = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', forceOverCapturePrev.事件.事件助手);
  const forceRes = renderWorldbook({
    statData: forceOverCaptureCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: forceOverCapturePrev }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: forceOverCaptureCur }),
      makeFloorMsg({ isUser: true, mes: '歇脚。' }),
    ],
  });
  assert.match(forceRes.update, /本轮离地静默演化/);
  assert.doesNotMatch(forceRes.update, /离地标线索检视/);

  // 4) 三件套防永久锁死：任务剧情 分道:true 放行、野外不因旧城镇任务板锁轻扫、群像死亡角色不锁、战后 {资源总结} 不锁战斗态、{战意判定} 锁战斗态、密室信号与 quietZone 静音
  const splitStorySd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: { evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 态: '显化', 脉络: '查问', 现状: '街面盘查', 上次推进日: '复兴纪元488年-1月-5日', 已显现: false } },
  }, {
    事件: { 任务情报板: { 剧情: { 进行中: { 标题: '远行篇', 分道: true } } } },
  });
  assert.match(renderWorldbook({
    statData: splitStorySd,
    chat: [makeFloorMsg({ isUser: false, mes: '进城。', statData: splitStorySd }), makeFloorMsg({ isUser: true, mes: '走走。' })],
  }).plot, /街面盘查/);

  // 野外驻留满 5 轮不因任务板停在旧城镇被锁死
  const wildSd = makeSd('复兴纪元488年-1月-5日', '红丘省-赤叶林带', undefined, {
    事件: { 任务情报板: { 版本: 1, 区域: '风车镇' } },
  });
  const wildChat5 = Array.from({ length: 5 }, (_, i) => ([
    makeFloorMsg({ isUser: false, mes: `林带第${i + 1}轮。`, statData: wildSd }),
    makeFloorMsg({ isUser: true, mes: `探索${i + 1}` }),
  ])).flat();
  assert.match(renderWorldbook({ statData: wildSd, chat: wildChat5 }).update, /驻留地标伏笔轻扫/);

  // 群像死亡角色（HP=0）与超 3 倍周期挂起角色不锁事件助手演化
  const deadEnSd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: { evt_01: { 地标: '青风省-渡口镇', 类: '商贸', 节拍: '常', 态: '潜伏', 脉络: '盐船', 现状: '晚点', 上次推进日: '复兴纪元488年-1月-5日' } },
  }, {
    关系列表: { 阵亡甲: { 在场: false, 生命值: '0/100' }, 挂起乙: { 在场: false, 生命值: '100/100' } },
    事件: {
      群像助手: {
        活跃: {
          阵亡甲: { 类型: '定居', 阶段: 1, 上次推进日: '复兴纪元488年-1月-5日' },
          挂起乙: { 类型: '定居', 阶段: 1, 上次推进日: '复兴纪元487年-12月-1日' },
        },
      },
    },
  });
  assert.match(renderWorldbook({
    statData: deadEnSd,
    chat: [makeFloorMsg({ isUser: false, mes: '日常。', statData: deadEnSd }), makeFloorMsg({ isUser: true, mes: '歇着。' })],
  }).update, /本轮离地静默演化/);

  // 战后附带 {资源总结} 解除战斗态；{战意判定} 锁定战斗态；密室封闭信号与 quietZone 静音
  const combatTargetSd = makeSd('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: { evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 态: '显化', 脉络: '查问', 现状: '街面盘查', 上次推进日: '复兴纪元488年-1月-5日', 已显现: false } },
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
