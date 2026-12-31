import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFloorMsg, renderWorldbook } from './helpers.mjs';

function makeBaseState(day, loc, ea = undefined) {
  const sd = {
    世界: { 时间: day, 地点: loc },
    事件: {},
    主角: { 状态效果: {} },
    关系列表: {},
  };
  if (ea !== undefined) {
    sd.事件.事件助手 = ea;
  }
  return sd;
}

test('空闲同地标停留、首轮无前楼快照与仅含过期冷却时严格保持真 +0 Token', () => {
  const s0 = makeBaseState('复兴纪元488年-1月-2日', '红丘省-红叶镇-老橡树酒馆');
  const s1 = makeBaseState('复兴纪元488年-1月-2日', '红丘省-红叶镇-冒险者公会大厅', {
    活跃: {},
    冷却: { '红丘省-白石村': '复兴纪元488年-1月-1日' },
  });
  const sExpiredOnly = makeBaseState('复兴纪元488年-1月-10日', '红丘省-红叶镇-铁匠铺', {
    活跃: {},
    冷却: { '红丘省-白石村': '复兴纪元488年-1月-1日' },
  });

  // 首轮仅开场白 + 首句用户输入，无前楼快照：+0 Token
  const firstTurn = renderWorldbook({
    statData: s0,
    chat: [
      makeFloorMsg({ isUser: false, mes: '旅途开始。', statData: s0 }),
      makeFloorMsg({ isUser: true, mes: '起身看看四周。' }),
    ],
  });
  assert.deepEqual(firstTurn, { plot: '', update: '' });

  // 同地标不同室内子点 + 混入系统摘要消息：+0 Token
  const chatSameTown = [
    makeFloorMsg({ isUser: false, mes: '酒馆很安静。', statData: s0 }),
    makeFloorMsg({ isUser: true, mes: '我去公会看看。' }),
    makeFloorMsg({ isSystem: true, mes: '[摘要] 略过若干闲聊' }),
    makeFloorMsg({ isUser: false, mes: '你们走进大厅。', statData: s1 }),
    makeFloorMsg({ isUser: true, mes: '随便坐一会儿。' }),
  ];
  assert.deepEqual(renderWorldbook({ statData: s1, chat: chatSameTown }), { plot: '', update: '' });

  // 仅含过期冷却：绝不单独唤醒 update
  const chatExpired = [
    makeFloorMsg({ isUser: false, mes: '铁匠铺叮当作响。', statData: sExpiredOnly }),
    makeFloorMsg({ isUser: true, mes: '买把小刀。' }),
  ];
  assert.deepEqual(renderWorldbook({ statData: sExpiredOnly, chat: chatExpired }), { plot: '', update: '' });
});

test('离开具体地标当轮原子建根捕获，并严格验证 swipe / continue / 连续用户消息基准一致', () => {
  const prevState = makeBaseState('复兴纪元488年-1月-2日', '红丘省-东北大道-赤叶林带东段-林间土路缓坡');
  const subSpotState = makeBaseState('复兴纪元488年-1月-2日', '红丘省-东北大道-赤叶林带东段-北岔口');
  const leftState = makeBaseState('复兴纪元488年-1月-2日', '红丘省-红叶镇-镇口');

  // 1) 同地标内部从缓坡走到北岔口：+0 Token
  const chatSameForest = [
    makeFloorMsg({ isUser: false, mes: '坡道有薄霜。', statData: prevState }),
    makeFloorMsg({ isUser: true, mes: '往北岔口走几步看看。' }),
    makeFloorMsg({ isUser: false, mes: '来到北岔口。', statData: subSpotState }),
    makeFloorMsg({ isUser: true, mes: '停下喘口气。' }),
  ];
  assert.deepEqual(renderWorldbook({ statData: subSpotState, chat: chatSameForest }), { plot: '', update: '' });

  // 2) 真正离开林带进入红叶镇（含连续两条用户消息与隐藏标签噪声）：触发首次原子建根捕获，并准确提取公开摘录、剥离思维链/样式/变量块
  const chatLeft = [
    makeFloorMsg({
      isUser: false,
      mes: '<recorder_thinking>内部保密推理不应泄露</recorder_thinking><style>.x{color:red}</style><scene_info>卡片元数据</scene_info>在林带发现奇怪痕迹。<UpdateVariable><JSONPatch>[]</JSONPatch></UpdateVariable>',
      statData: prevState,
    }),
    makeFloorMsg({ isUser: true, mes: '不管了，继续赶路去红叶镇。' }),
    makeFloorMsg({ isUser: false, mes: '车队抵达红叶镇口。', statData: leftState }),
    makeFloorMsg({ isUser: true, mes: '找家旅店歇脚。' }),
    makeFloorMsg({ isUser: true, mes: '顺便问问晚饭吃什么。' }),
  ];
  const leftRes = renderWorldbook({ statData: leftState, chat: chatLeft });
  assert.equal(leftRes.plot, '');
  assert.match(leftRes.update, /离地标线索检视/);
  assert.match(leftRes.update, /离开前后摘录：在林带发现奇怪痕迹/);
  assert.match(leftRes.update, /车队抵达红叶镇口/);
  assert.doesNotMatch(leftRes.update, /内部保密推理|color:red|卡片元数据|JSONPatch/);
  assert.match(leftRes.update, /红丘省-赤叶林带东段/);
  assert.match(leftRes.update, /"op":"insert","path":"\/事件\/事件助手"/);
  assert.doesNotMatch(leftRes.update, /"已显现":true/);
  assert.match(leftRes.update, /严禁写入或同步到 `\/新闻`/);
  assert.match(leftRes.update, /未暴露身份时严禁在记录中指名 <user>/);

  // 3) swipe / 未 pop 尾楼的 regenerate 原地重生成：跳过目标楼，并将整份 _sd 对齐至重 roll 前基线（旧草稿即便已建根也不会污染）
  const nextTownState = makeBaseState('复兴纪元488年-1月-2日', '红丘省-白石村', {
    活跃: { evt_01: { 地标: '红丘省-赤叶林带东段', 类: '异象', 节拍: '常', 态: '潜伏', 脉络: '旧草稿污染', 现状: '应被回退', 上次推进日: '复兴纪元488年-1月-2日' } },
  });
  const chatSwipe = [
    ...chatLeft,
    makeFloorMsg({ isUser: false, mes: '{战况总览}\n旧 AI 战报', statData: nextTownState }),
  ];
  const swipeRes = renderWorldbook({ statData: nextTownState, chat: chatSwipe, generateType: 'swipe' });
  assert.equal(swipeRes.update, leftRes.update);
  const regenUnpoppedRes = renderWorldbook({ statData: nextTownState, chat: chatSwipe, generateType: 'regenerate' });
  assert.equal(regenUnpoppedRes.update, leftRes.update);

  // 4) continue 原地续写同地标楼层：绝不因跳过续写楼造成错位误触发离地标捕获
  const chatContinue = [
    makeFloorMsg({ isUser: false, mes: '离开林带。', statData: prevState }),
    makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
    makeFloorMsg({ isUser: false, mes: '到达红叶镇。', statData: leftState }),
    makeFloorMsg({ isUser: true, mes: '在红叶镇逛街。' }),
    makeFloorMsg({ isUser: false, mes: '街道熙熙攘攘，刚写到一半……', statData: leftState }),
  ];
  const continueRes = renderWorldbook({ statData: leftState, chat: chatContinue, generateType: 'continue' });
  assert.deepEqual(continueRes, { plot: '', update: '' });
});

test('活跃池满 6 槽、4 天冷却、离地捕获优先于后台演化与子键 replace/insert 均严格生效', () => {
  const prevState = makeBaseState('复兴纪元488年-1月-6日', '红丘省-白石村');
  const curBase = (ea) => makeBaseState('复兴纪元488年-1月-6日', '红丘省-红叶镇', ea);

  const buildChat = (curState) => [
    makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: prevState }),
    makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
    makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: curState }),
    makeFloorMsg({ isUser: true, mes: '进城逛逛。' }),
  ];

  // 1) 满 6 槽不硬踢、不新捕获
  const fullState = curBase({
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 类: '异象', 态: '潜伏', 脉络: '矿脉异动', 现状: '谷口有异常足迹', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_02: { 地标: '青风省-渡口镇', 类: '商贸', 态: '潜伏', 脉络: '盐船延迟', 现状: '码头货价微动', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_03: { 地标: '青风省-北岸营', 类: '商贸', 态: '潜伏', 脉络: '商队换道', 现状: '旧路行人稀少', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_04: { 地标: '银霜省-霜港镇', 类: '治安', 态: '潜伏', 脉络: '夜巡加严', 现状: '港内盘问陌生客', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_05: { 地标: '银霜省-雪松驿', 类: '民生', 态: '潜伏', 脉络: '驿道积雪', 现状: '往来车马放缓', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_06: { 地标: '青风省-南桥镇', 类: '势力', 态: '潜伏', 脉络: '税吏换任', 现状: '桥头重新核牌', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
    },
  });
  assert.equal(renderWorldbook({ statData: fullState, chat: buildChat(fullState) }).update, '');

  // 2) 在 4 天冷却内不复抓
  const cdState = curBase({
    活跃: {},
    冷却: { '红丘省-白石村': '复兴纪元488年-1月-4日' },
  });
  assert.equal(renderWorldbook({ statData: cdState, chat: buildChat(cdState) }).update, '');

  // 3) 跨城离开当轮存在到期离地推进时：离地标捕获优先，绝不挤丢唯一建档窗口；次轮无跨城时再推进最久未推进的 1 条
  const mutexState = curBase({
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 态: '潜伏', 脉络: '矿脉异动', 现状: '谷口有异常足迹', 上次推进日: '复兴纪元488年-1月-1日' },
      evt_02: { 地标: '青风省-渡口镇', 态: '显化', 脉络: '盐船延迟', 现状: '码头盐价大涨', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const captureFirstRes = renderWorldbook({ statData: mutexState, chat: buildChat(mutexState) });
  assert.match(captureFirstRes.update, /离地标线索检视/);
  assert.match(captureFirstRes.update, /"类":"<治安\|商贸\|民生\|势力\|异象>"/);
  assert.match(captureFirstRes.update, /"节拍":"<急\|常\|缓>"/);
  assert.doesNotMatch(captureFirstRes.update, /本轮离地静默演化/);

  const nonLeaveChat = [
    makeFloorMsg({ isUser: false, mes: '已在红叶镇落脚。', statData: mutexState }),
    makeFloorMsg({ isUser: true, mes: '在旅店里歇着。' }),
  ];
  const mutexRes = renderWorldbook({ statData: mutexState, chat: nonLeaveChat });
  assert.match(mutexRes.update, /本轮离地静默演化/);
  assert.match(mutexRes.update, /`evt_01`.*`潜伏` → `显化`/);
  assert.match(mutexRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/态","value":"显化"/);
  assert.match(mutexRes.update, /"op":"insert","path":"\/事件\/事件助手\/活跃\/evt_01\/已显现","value":false/);
  assert.doesNotMatch(mutexRes.update, /`evt_02`.*→/);
  assert.doesNotMatch(mutexRes.update, /离地标线索检视/);
});

test('重返同地标以果代因显现且不泄露状态词；同地标冻结跳态、3~4字词2-gram命中被动同步、余波目击不冗余同步', () => {
  const hiddenLocState = makeBaseState('复兴纪元488年-1月-15日', '红丘省-赤叶林带东段-北岔口', {
    活跃: {
      evt_01: {
        地标: '红丘省-赤叶林带东段',
        态: '显化',
        脉络: '林区私运',
        现状: '大道入口临时设卡盘查过往货车',
        上次推进日: '复兴纪元488年-1月-5日',
        已显现: false,
      },
    },
  });
  const chat = [
    makeFloorMsg({ isUser: false, mes: '重新踏上林间土路。', statData: hiddenLocState }),
    makeFloorMsg({ isUser: true, mes: '顺着林间土路往前走。' }),
  ];

  const r1 = renderWorldbook({ statData: hiddenLocState, chat });
  assert.match(r1.plot, /<区域动态>/);
  assert.match(r1.plot, /大道入口临时设卡盘查过往货车/);
  assert.doesNotMatch(r1.plot, /潜伏|显化|余波|阶段/);
  assert.doesNotMatch(r1.update, /本轮离地静默演化/);
  assert.match(r1.update, /现场显现条件同步/);
  assert.match(r1.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/已显现","value":true/);

  // 缺省 已显现 键时应视作 true（不会误发显现），显式 false 且玩家提及关键词时合并在被动同步内输出同步 Patch（含转义前缀）
  const missingKeyState = makeBaseState('复兴纪元488年-1月-15日', '红丘省-赤叶林带东段-北岔口', {
    活跃: {
      'evt~a/1': {
        地标: '红丘省-赤叶林带东段',
        态: '显化',
        脉络: '商街失窃',
        现状: '铺面加锁',
        上次推进日: '复兴纪元488年-1月-12日',
        已显现: false,
      },
    },
  });
  const chatMentionMissing = [
    makeFloorMsg({ isUser: false, mes: '重新踏上林间土路。', statData: missingKeyState }),
    makeFloorMsg({ isUser: true, mes: '我打算去打听商街失窃那件事。' }),
  ];
  const rMissing = renderWorldbook({ statData: missingKeyState, chat: chatMentionMissing });
  assert.match(rMissing.update, /当地事态被动按需同步/);
  assert.match(rMissing.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt~0a~11\/已显现","value":true/);
  assert.match(rMissing.update, /"path":"\/事件\/事件助手\/活跃\/evt~0a~11\/态"/);

  // 已显现且未满当地解冻期（3天 < 6天）、玩家未提及事态：+0 Token
  const quietLocal = makeBaseState('复兴纪元488年-1月-16日', '红丘省-赤叶林带东段-北岔口', {
    活跃: {
      evt_01: {
        地标: '红丘省-赤叶林带东段',
        态: '显化',
        脉络: '商街失窃',
        现状: '铺面加锁',
        上次推进日: '复兴纪元488年-1月-13日',
        已显现: true,
      },
    },
  });
  assert.deepEqual(
    renderWorldbook({
      statData: quietLocal,
      chat: [
        makeFloorMsg({ isUser: false, mes: '一路无话。', statData: quietLocal }),
        makeFloorMsg({ isUser: true, mes: '原地生火烤点干粮吃。' }),
      ],
    }),
    { plot: '', update: '' },
  );

  // 3~4 字词（“商街失窃”）被拆开说“去商街查一下失窃案”时，通过 2-gram 精准唤醒被动同步
  const rInvestigate = renderWorldbook({
    statData: quietLocal,
    chat: [
      makeFloorMsg({ isUser: false, mes: '一路无话。', statData: quietLocal }),
      makeFloorMsg({ isUser: true, mes: '我去商街查一下失窃案到底是谁干的。' }),
    ],
  });
  assert.equal(rInvestigate.plot, '');
  assert.match(rInvestigate.update, /当地事态被动按需同步/);
  assert.match(rInvestigate.update, /`evt_01`/);

  // 余波态重返首次目击（未主动追问）：只输出显现条件同步，不冗余塞入被动按需同步
  const aftermathLocal = makeBaseState('复兴纪元488年-1月-16日', '红丘省-赤叶林带东段', {
    活跃: {
      evt_01: {
        地标: '红丘省-赤叶林带东段',
        态: '余波',
        脉络: '林区私运',
        现状: '盘查早已撤销，岔口新立石哨棚',
        上次推进日: '复兴纪元488年-1月-10日',
        已显现: false,
      },
    },
  });
  const rAfter = renderWorldbook({
    statData: aftermathLocal,
    chat: [
      makeFloorMsg({ isUser: false, mes: '再次经过这片林地。', statData: aftermathLocal }),
      makeFloorMsg({ isUser: true, mes: '继续往前走。' }),
    ],
  });
  assert.match(rAfter.plot, /盘查早已撤销，岔口新立石哨棚/);
  assert.match(rAfter.update, /现场显现条件同步/);
  assert.doesNotMatch(rAfter.update, /当地事态被动按需同步/);
});

test('结案退池、同名过期冷却防自删、60 天超期闸门与损坏容器 replace 重建', () => {
  const retireState = makeBaseState('复兴纪元488年-4月-1日', '红丘省-红叶镇', {
    活跃: {
      evt_01: {
        地标: '红丘省-黑松谷',
        态: '余波',
        脉络: '谷口整顿',
        现状: '临时盘查早已撤销，谷口新立一座石哨棚',
        上次推进日: '复兴纪元488年-3月-25日',
        已显现: true,
      },
      evt_02: {
        地标: '青风省-渡口镇',
        态: '显化',
        现状: '码头盐价暴涨并加强验船',
        上次推进日: '复兴纪元488年-1月-1日',
        已显现: false,
      },
      evt_03: {
        地标: '青风省-北岸林',
        态: '潜伏',
        脉络: '林边微弱异响',
        现状: '林地边缘偶有折枝',
        上次推进日: '复兴纪元488年-1月-1日',
        已显现: false,
      },
      evt_dirty: { 地标: '' },
    },
    冷却: {
      // 同名历史过期冷却：本轮 evt_01 结案将覆写此键，绝不可在末尾同轮 remove 抹除
      '红丘省-黑松谷': '复兴纪元488年-1月-1日',
      '青风省-旧码头': '复兴纪元488年-2月-1日',
    },
  });

  const chat = [
    makeFloorMsg({ isUser: false, mes: '镇上天气晴朗。', statData: retireState }),
    makeFloorMsg({ isUser: true, mes: '去集市逛逛。' }),
  ];
  const res = renderWorldbook({ statData: retireState, chat });
  assert.equal(res.plot, '');
  assert.match(res.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.match(res.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);
  assert.match(res.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_03"/);
  assert.match(res.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_dirty"/);
  assert.match(res.update, /临时盘查早已撤销，谷口新立一座石哨棚/);
  assert.match(res.update, /保留「码头盐价暴涨并加强验船」核心事由与落定收场结果/);
  assert.doesNotMatch(res.update, /「」/);
  assert.doesNotMatch(res.update, /林边微弱异响/);
  // 同名过期冷却用 replace 刷新，且绝不出现在过期清理 remove 中
  assert.match(res.update, /"op":"replace","path":"\/事件\/事件助手\/冷却\/红丘省-黑松谷","value":"复兴纪元488年-4月-1日"/);
  assert.doesNotMatch(res.update, /"op":"remove","path":"\/事件\/事件助手\/冷却\/红丘省-黑松谷"/);
  assert.match(res.update, /"op":"remove","path":"\/事件\/事件助手\/冷却\/青风省-旧码头"/);

  // 补建损坏的 活跃: null 容器（且已有 旧事 数组）：应保留防整块覆写提醒并使用 replace 重建活跃
  const brokenActivePrev = makeBaseState('复兴纪元488年-4月-1日', '红丘省-白石村', {
    活跃: null,
    旧事: [{ 地标: '红丘省-黑松谷', 事: '历史记录', 日: '复兴纪元488年-3月-1日' }],
  });
  const brokenActiveCur = makeBaseState('复兴纪元488年-4月-1日', '红丘省-红叶镇', {
    活跃: null,
    旧事: [{ 地标: '红丘省-黑松谷', 事: '历史记录', 日: '复兴纪元488年-3月-1日' }],
  });
  const brokenRes = renderWorldbook({
    statData: brokenActiveCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: brokenActivePrev }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '到达红叶镇。', statData: brokenActiveCur }),
      makeFloorMsg({ isUser: true, mes: '进城。' }),
    ],
  });
  assert.doesNotMatch(brokenRes.update, /本轮只允许新增 `evt_01`/);
  assert.match(brokenRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃"/);
});

test('同地标驻留期每 5 轮轻扫（免疫滚动隐藏楼层、swipe 幂等、与重型操作及兄弟错峰严格互斥）', () => {
  const townState = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场');

  // 构造真实酒馆「前 20 楼已隐藏 + 保留最近 6 楼可见」的对话（累计 10 轮玩家发言，命中 10 % 5 === 0）
  const buildHiddenChat = (userTurns, stateForFloors = townState) => {
    const msgs = [];
    for (let t = 1; t <= userTurns; t += 1) {
      const hidden = t <= Math.max(0, userTurns - 3);
      msgs.push(makeFloorMsg({ isUser: false, isSystem: hidden, mes: `AI第${t}轮`, statData: stateForFloors }));
      msgs.push(makeFloorMsg({ isUser: true, isSystem: hidden, mes: `玩家第${t}轮` }));
    }
    // 穿插记忆总结系统的非用户隐藏卡片（不应虚增玩家轮次）
    msgs.splice(4, 0, { is_user: false, is_system: true, mes: '[总结卡片] 前情摘要' });
    return msgs;
  };

  // 1) 非 5 倍数轮（第 9 轮、第 4 轮）：严格保持 +0 Token
  assert.deepEqual(renderWorldbook({ statData: townState, chat: buildHiddenChat(4) }), { plot: '', update: '' });
  assert.deepEqual(renderWorldbook({ statData: townState, chat: buildHiddenChat(9) }), { plot: '', update: '' });

  // 2) 第 10 轮（前 7 轮均已 is_system 隐藏，仅留最近 6 楼可见）：免疫隐藏准确触发驻留轻扫，地标精确锁定当前地标，并提取近期公开摘录
  const chat10 = buildHiddenChat(10);
  const res10 = renderWorldbook({ statData: townState, chat: chat10 });
  assert.equal(res10.plot, '');
  assert.match(res10.update, /驻留地标伏笔轻扫/);
  assert.match(res10.update, /\[摘录1\] AI第8轮[\s\S]*\[摘录2\] AI第9轮[\s\S]*\[摘录3\] AI第10轮/);
  assert.match(res10.update, /红丘省-红叶镇/);
  assert.match(res10.update, /"op":"insert","path":"\/事件\/事件助手"/);
  assert.doesNotMatch(res10.update, /"已显现":true/);
  assert.doesNotMatch(res10.update, /离地标线索检视/);

  // 2b) 近期摘录遇到跨地标旧楼立即截断，绝不把前一站剧情混入当前地标轻扫；且刚进新地标未满 5 轮不因全局 % 5 误扫
  const otherTownState = makeBaseState('复兴纪元488年-1月-4日', '红丘省-白石村-村口');
  const chat10Cross = buildHiddenChat(10);
  chat10Cross[chat10Cross.length - 6] = makeFloorMsg({ isUser: false, mes: '白石村旧事不应串入', statData: otherTownState });
  assert.deepEqual(renderWorldbook({ statData: townState, chat: chat10Cross }), { plot: '', update: '' });
  // 在新地标连续满 5 轮（即使跨城前有旧楼）准确触发且绝不串入前一站摘录
  const chatStay5AfterCross = [
    makeFloorMsg({ isUser: false, mes: '白石村旧事不应串入', statData: otherTownState }),
    makeFloorMsg({ isUser: true, mes: '离开白石村去红叶镇' }),
    ...Array.from({ length: 5 }, (_, idx) => ([
      makeFloorMsg({ isUser: false, mes: `红叶镇第${idx + 1}轮`, statData: townState }),
      makeFloorMsg({ isUser: true, mes: `红叶镇行动${idx + 1}` }),
    ])).flat(),
  ];
  const resStay5Cross = renderWorldbook({ statData: townState, chat: chatStay5AfterCross });
  assert.match(resStay5Cross.update, /\[摘录1\] 红叶镇第1轮[\s\S]*\[摘录5\] 红叶镇第5轮/);
  assert.doesNotMatch(resStay5Cross.update, /白石村旧事不应串入/);

  // 3) swipe / regenerate（已 pop / 未 pop 尾楼）幂等不漂移；continue 续写与空发连推 AI 均跳过
  const chat10Swipe = [...chat10, makeFloorMsg({ isUser: false, mes: '旧AI回复', statData: townState })];
  assert.equal(renderWorldbook({ statData: townState, chat: chat10Swipe, generateType: 'swipe' }).update, res10.update);
  assert.equal(renderWorldbook({ statData: townState, chat: chat10Swipe, generateType: 'regenerate' }).update, res10.update);
  assert.equal(renderWorldbook({ statData: townState, chat: chat10, generateType: 'regenerate' }).update, res10.update);
  assert.deepEqual(renderWorldbook({ statData: townState, chat: chat10Swipe, generateType: 'continue' }), { plot: '', update: '' });
  assert.deepEqual(renderWorldbook({ statData: chat10Swipe[chat10Swipe.length - 1].variables[0].stat_data, chat: chat10Swipe, generateType: 'normal' }), { plot: '', update: '' });

  // 4) 单段大区不扫，但无图谱单段具体地标（如 红叶省城 / 白石州镇）正常命中；单段大区->具体地标不误触发离地标捕获，具体地标->单段大区正常触发
  const regionOnlyState = makeBaseState('复兴纪元488年-1月-5日', '红丘省');
  assert.deepEqual(renderWorldbook({ statData: regionOnlyState, chat: buildHiddenChat(10, regionOnlyState) }), { plot: '', update: '' });

  const cityWithSuffix = makeBaseState('复兴纪元488年-1月-5日', '红叶省城');
  assert.match(renderWorldbook({ statData: cityWithSuffix, chat: buildHiddenChat(10, cityWithSuffix) }).update, /驻留地标伏笔轻扫/);
  const townWithSuffix = makeBaseState('复兴纪元488年-1月-5日', '白石州镇');
  assert.match(renderWorldbook({ statData: townWithSuffix, chat: buildHiddenChat(10, townWithSuffix) }).update, /驻留地标伏笔轻扫/);

  const chatFromRegionToTown = buildHiddenChat(9, townState);
  chatFromRegionToTown[chatFromRegionToTown.length - 4] = makeFloorMsg({ isUser: false, mes: '行进途中。', statData: regionOnlyState });
  assert.deepEqual(renderWorldbook({ statData: townState, chat: chatFromRegionToTown }), { plot: '', update: '' });

  const chatFromTownToRegion = buildHiddenChat(9, regionOnlyState);
  chatFromTownToRegion[chatFromTownToRegion.length - 4] = makeFloorMsg({ isUser: false, mes: '离开红叶镇。', statData: townState });
  assert.match(renderWorldbook({ statData: regionOnlyState, chat: chatFromTownToRegion }).update, /离地标线索检视/);

  const hasOneLocalActive = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 节拍: '缓', 态: '潜伏', 脉络: '失窃', 现状: '未察觉', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
    },
  });
  const secondScanRes = renderWorldbook({ statData: hasOneLocalActive, chat: chat10 });
  assert.match(secondScanRes.update, /驻留地标伏笔轻扫/);
  assert.match(secondScanRes.update, /该地标已有只读条目（禁改、禁重复建档、禁衍生续写）：「治安」失窃/);
  assert.match(secondScanRes.update, /不可选用「治安」/);
  assert.match(secondScanRes.update, /"类":"<商贸\|民生\|势力\|异象>"/);
  assert.doesNotMatch(secondScanRes.update, /演进尺度/);
  assert.doesNotMatch(secondScanRes.update, /保持冻结/);

  const hasTwoLocalActive = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 态: '潜伏', 脉络: '失窃', 现状: '未察觉', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_02: { 地标: '红丘省-红叶镇', 类: '商贸', 态: '潜伏', 脉络: '涨价', 现状: '货少', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: hasTwoLocalActive, chat: chat10 }), { plot: '', update: '' });

  const inCooldown = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {},
    冷却: { '红丘省-红叶镇': '复兴纪元488年-1月-3日' },
  });
  assert.deepEqual(renderWorldbook({ statData: inCooldown, chat: chat10 }), { plot: '', update: '' });

  const fullPool = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 类: '异象', 态: '潜伏', 脉络: 'a', 现状: 'a', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 类: '商贸', 态: '潜伏', 脉络: 'b', 现状: 'b', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
      evt_03: { 地标: '红丘省-风车镇', 类: '民生', 态: '潜伏', 脉络: 'c', 现状: 'c', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
      evt_04: { 地标: '银霜省-霜港镇', 类: '治安', 态: '潜伏', 脉络: 'd', 现状: 'd', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
      evt_05: { 地标: '银霜省-雪松驿', 类: '势力', 态: '潜伏', 脉络: 'e', 现状: 'e', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
      evt_06: { 地标: '青风省-渡口镇', 类: '商贸', 态: '潜伏', 脉络: 'f', 现状: 'f', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: fullPool, chat: chat10 }), { plot: '', update: '' });

  // 5) 兄弟插件本轮重型写盘错峰时，驻留轻扫同步退让 +0 Token
  const siblingBusyState = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场');
  siblingBusyState.事件.任务情报板 = { 版本: 1, 区域: '风车镇' };
  assert.deepEqual(renderWorldbook({ statData: siblingBusyState, chat: chat10 }), { plot: '', update: '' });

  // 6) 刚跨地标且恰逢第 10 轮：只走离地标线索检视（检视旧地标），绝不与新地标驻留轻扫冲突；即使旧地标在冷却中也不误扫新地标
  const prevVillage = makeBaseState('复兴纪元488年-1月-5日', '红丘省-白石村');
  const chat10Left = buildHiddenChat(10);
  chat10Left[chat10Left.length - 4] = makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: prevVillage });
  const res10Left = renderWorldbook({ statData: townState, chat: chat10Left });
  assert.match(res10Left.update, /离地标线索检视/);
  assert.doesNotMatch(res10Left.update, /驻留地标伏笔轻扫/);

  const prevInCooldownTown = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {},
    冷却: { '红丘省-白石村': '复兴纪元488年-1月-4日' },
  });
  assert.deepEqual(renderWorldbook({ statData: prevInCooldownTown, chat: chat10Left }), { plot: '', update: '' });

  // 7) 到期离地演化或退池同轮，与驻留轻扫严格互斥
  const dueOffstageState = makeBaseState('复兴纪元488年-1月-10日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 态: '潜伏', 脉络: '谷口异动', 现状: '偶有夜行车辙', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const dueOffstageRes = renderWorldbook({ statData: dueOffstageState, chat: buildHiddenChat(10, dueOffstageState) });
  assert.match(dueOffstageRes.update, /本轮离地静默演化/);
  assert.doesNotMatch(dueOffstageRes.update, /驻留地标伏笔轻扫/);
});

test('三档节拍（急/常/缓）：离地推进、住家户当地解冻（限已显现）、余波提前归档与分档超期全覆盖', () => {
  const stayChat = (sd, mes = '去街上转转。') => [
    makeFloorMsg({ isUser: false, mes: '城里日常。', statData: sd }),
    makeFloorMsg({ isUser: true, mes }),
  ];

  // 1) 离地推进周期：急=1d 推进 / 缓=7d 不动、8d 推进
  const fastOff1d = makeBaseState('复兴纪元488年-1月-2日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.match(renderWorldbook({ statData: fastOff1d, chat: stayChat(fastOff1d) }).update, /本轮离地静默演化[\s\S]*`evt_01`/);

  const slowOff7d = makeBaseState('复兴纪元488年-1月-8日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '异象', 节拍: '缓', 态: '潜伏', 脉络: '地脉微动', 现状: '林间静默', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: slowOff7d, chat: stayChat(slowOff7d) }), { plot: '', update: '' });

  const slowOff8d = makeBaseState('复兴纪元488年-1月-9日', '红丘省-红叶镇', slowOff7d.事件.事件助手);
  assert.match(renderWorldbook({ statData: slowOff8d, chat: stayChat(slowOff8d) }).update, /本轮离地静默演化[\s\S]*`evt_01`/);

  // 2) 住家户当地解冻：急=3d、常=7d、缓=14d；未显现（false）绝不连跳；玩家本轮主动提及同条目时走被动同步不抢跑
  const localFast2d = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: localFast2d, chat: stayChat(localFast2d) }), { plot: '', update: '' });

  const localFast3d = makeBaseState('复兴纪元488年-1月-4日', '红丘省-红叶镇', localFast2d.事件.事件助手);
  const localAdvRes = renderWorldbook({ statData: localFast3d, chat: stayChat(localFast3d) });
  assert.equal(localAdvRes.plot, '');
  assert.match(localAdvRes.update, /本轮当地静默演化/);
  assert.match(localAdvRes.update, /严禁将以下事态写入本轮正文，留待后续场景自然呈现/);
  assert.match(localAdvRes.update, /`evt_01`.*`潜伏` → `显化`/);

  // 玩家主动提到钱袋失窃：改走当地被动同步，不触发后台自动跳态
  const localMentionRes = renderWorldbook({ statData: localFast3d, chat: stayChat(localFast3d, '去问问钱袋失窃的进展。') });
  assert.match(localMentionRes.update, /当地事态被动按需同步/);
  assert.doesNotMatch(localMentionRes.update, /本轮当地静默演化/);

  // 当地未显现项（如刚从潜伏推到显化、主角睡过 10 天尚未目击）：绝不后台连跳到余波，而是留给前台显现
  const localUnrevealed = makeBaseState('复兴纪元488年-1月-11日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 节拍: '急', 态: '显化', 脉络: '钱袋失窃', 现状: '商街盘查生客', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  const unrevRes = renderWorldbook({ statData: localUnrevealed, chat: stayChat(localUnrevealed) });
  assert.match(unrevRes.plot, /商街盘查生客/);
  assert.match(unrevRes.update, /现场显现条件同步/);
  assert.doesNotMatch(unrevRes.update, /本轮当地静默演化/);

  // 常=6d 不动 / 7d 解冻；缓=13d 不动 / 14d 解冻
  const localNorm6d = makeBaseState('复兴纪元488年-1月-7日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '商贸', 态: '潜伏', 脉络: '药价微动', 现状: '铺面存货偏紧', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: localNorm6d, chat: stayChat(localNorm6d) }), { plot: '', update: '' });
  const localNorm7d = makeBaseState('复兴纪元488年-1月-8日', '红丘省-红叶镇', localNorm6d.事件.事件助手);
  assert.match(renderWorldbook({ statData: localNorm7d, chat: stayChat(localNorm7d) }).update, /本轮当地静默演化/);

  const localSlow13d = makeBaseState('复兴纪元488年-1月-14日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '异象', 节拍: '缓', 态: '潜伏', 脉络: '遗迹渗光', 现状: '残碑偶有微鸣', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: localSlow13d, chat: stayChat(localSlow13d) }), { plot: '', update: '' });
  const localSlow14d = makeBaseState('复兴纪元488年-1月-15日', '红丘省-红叶镇', localSlow13d.事件.事件助手);
  assert.match(renderWorldbook({ statData: localSlow14d, chat: stayChat(localSlow14d) }).update, /本轮当地静默演化/);

  // 3) 离地余波池压弹性提前归档：池空（<=4 槽）留待重返撞见活余波；池满吃紧（>=5 槽）按 急=7d/常=15d/缓=30d 提前无损归档且不写冷却
  const looseAftermathSd = makeBaseState('复兴纪元488年-1月-8日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '余波', 脉络: '钱袋案', 现状: '盘查已撤归于平静', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: looseAftermathSd, chat: stayChat(looseAftermathSd) }), { plot: '', update: '' });

  const makePressuredArch = (day, tempo) => makeBaseState(day, '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: tempo, 态: '余波', 脉络: '钱袋案', 现状: '盘查已撤归于平静', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '青风省-渡口镇', 类: '商贸', 节拍: '缓', 态: '潜伏', 脉络: '盐价', 现状: '微动', 上次推进日: day, 已显现: true },
      evt_03: { 地标: '银霜省-霜港镇', 类: '异象', 节拍: '缓', 态: '潜伏', 脉络: '雾潮', 现状: '微动', 上次推进日: day, 已显现: true },
      evt_04: { 地标: '银霜省-雪松驿', 类: '民生', 节拍: '缓', 态: '潜伏', 脉络: '修桥', 现状: '开工', 上次推进日: day, 已显现: true },
      evt_05: { 地标: '青风省-南桥镇', 类: '势力', 节拍: '缓', 态: '潜伏', 脉络: '换防', 现状: '驻扎', 上次推进日: day, 已显现: true },
    },
  });
  const earlyArchRes = renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-8日', '急'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-8日', '急')) });
  assert.match(earlyArchRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.match(earlyArchRes.update, /盘查已撤归于平静/);
  assert.doesNotMatch(earlyArchRes.update, /写入地标冷却/);

  const localAftermath7d = makeBaseState('复兴纪元488年-1月-8日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '余波', 脉络: '钱袋案', 现状: '盘查已撤归于平静', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  const localAfterRes = renderWorldbook({ statData: localAftermath7d, chat: stayChat(localAftermath7d) });
  assert.match(localAfterRes.plot, /盘查已撤归于平静/);
  assert.doesNotMatch(localAfterRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);

  // 4) 分档总超期：急=21d 超期翻篇，缓=70d 仍留存、90d 超期翻篇
  const staleSplitSd = makeBaseState('复兴纪元488年-1月-22日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '显化', 脉络: '钱袋失窃', 现状: '街头查问', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '青风省-渡口镇', 类: '商贸', 节拍: '常', 态: '显化', 脉络: '盐价上涨', 现状: '摊位限购', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  const staleSplitRes = renderWorldbook({ statData: staleSplitSd, chat: stayChat(staleSplitSd) });
  assert.match(staleSplitRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.doesNotMatch(staleSplitRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);
  assert.match(staleSplitRes.update, /钱袋失窃/);

  const slow70d = makeBaseState('复兴纪元488年-3月-11日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '银霜省-霜港镇', 类: '异象', 节拍: '缓', 态: '显化', 脉络: '雾潮再起', 现状: '港口夜雾偏重', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.match(renderWorldbook({ statData: slow70d, chat: stayChat(slow70d) }).update, /本轮离地静默演化/);

  const slow90d = makeBaseState('复兴纪元488年-4月-1日', '红丘省-红叶镇', slow70d.事件.事件助手);
  assert.match(renderWorldbook({ statData: slow90d, chat: stayChat(slow90d) }).update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);

  // 5) 非强推按超期倍率排序（常 6d=1.5 > 缓 9d=1.125）；同为强推时按真实等待天数优先（缓 20d > 急 10d）；旧版缺 节拍/类 默认 常
  const ratioNonForceSd = makeBaseState('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '银霜省-霜港镇', 类: '异象', 节拍: '缓', 态: '潜伏', 脉络: '雾潮暗涌', 现状: '海面平静', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 态: '潜伏', 脉络: '旧版缺省', 现状: '尚未变化', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const ratioNonForceRes = renderWorldbook({ statData: ratioNonForceSd, chat: stayChat(ratioNonForceSd) });
  assert.match(ratioNonForceRes.update, /`evt_02`.*`潜伏` → `显化`/);
  assert.doesNotMatch(ratioNonForceRes.update, /`evt_01`.*→/);

  const bothForceSd = makeBaseState('复兴纪元488年-1月-21日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '银霜省-霜港镇', 类: '异象', 节拍: '缓', 态: '潜伏', 脉络: '久等慢变', 现状: '海面异常', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '短周期案', 现状: '仍在查问', 上次推进日: '复兴纪元488年-1月-11日', 已显现: true },
    },
  });
  const bothForceRes = renderWorldbook({ statData: bothForceSd, chat: stayChat(bothForceSd) });
  assert.match(bothForceRes.update, /`evt_01`.*`潜伏` → `显化`/);
  assert.doesNotMatch(bothForceRes.update, /`evt_02`.*→/);

  // 6) 纯提地标名（未提事态词根）不阻断 localUnfreeze；池压余波归档与分档总超期精确边界（6/7、14/15、29/30、20/21、59/60、89/90）
  const landmarkOnlyLocal = makeBaseState('复兴纪元488年-1月-4日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.match(renderWorldbook({ statData: landmarkOnlyLocal, chat: stayChat(landmarkOnlyLocal, '在红叶镇旅店睡十天。') }).update, /本轮当地静默演化/);

  assert.equal(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-7日', '急'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-7日', '急')) }).update, '');
  assert.match(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-8日', '急'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-8日', '急')) }).update, /"op":"remove"/);
  assert.equal(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-15日', '常'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-15日', '常')) }).update, '');
  assert.match(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-16日', '常'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-16日', '常')) }).update, /"op":"remove"/);
  assert.equal(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-30日', '缓'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-30日', '缓')) }).update, '');
  assert.match(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-2月-1日', '缓'), chat: stayChat(makePressuredArch('复兴纪元488年-2月-1日', '缓')) }).update, /"op":"remove"/);

  const boundaryStale = (day, tempo) => makeBaseState(day, '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: tempo, 态: '潜伏', 脉络: '边界案', 现状: '边界现状', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.doesNotMatch(renderWorldbook({ statData: boundaryStale('复兴纪元488年-1月-21日', '急'), chat: stayChat(boundaryStale('复兴纪元488年-1月-21日', '急')) }).update, /"op":"remove"/);
  assert.match(renderWorldbook({ statData: boundaryStale('复兴纪元488年-1月-22日', '急'), chat: stayChat(boundaryStale('复兴纪元488年-1月-22日', '急')) }).update, /"op":"remove"/);
  assert.doesNotMatch(renderWorldbook({ statData: boundaryStale('复兴纪元488年-2月-30日', '常'), chat: stayChat(boundaryStale('复兴纪元488年-2月-30日', '常')) }).update, /"op":"remove"/);
  assert.match(renderWorldbook({ statData: boundaryStale('复兴纪元488年-3月-1日', '常'), chat: stayChat(boundaryStale('复兴纪元488年-3月-1日', '常')) }).update, /"op":"remove"/);
  assert.doesNotMatch(renderWorldbook({ statData: boundaryStale('复兴纪元488年-3月-30日', '缓'), chat: stayChat(boundaryStale('复兴纪元488年-3月-30日', '缓')) }).update, /"op":"remove"/);
  assert.match(renderWorldbook({ statData: boundaryStale('复兴纪元488年-4月-1日', '缓'), chat: stayChat(boundaryStale('复兴纪元488年-4月-1日', '缓')) }).update, /"op":"remove"/);
});

test('单城双槽与同城分类互斥：离地补槽排除已用类、重复类自动清理、退池防误删存活项与前台单城限显 1 条', () => {
  // 1) 离开已有 1 条「治安」事件的白石村：允许补建第 2 槽且模板剔除「治安」
  const prevOne = makeBaseState('复兴纪元488年-1月-3日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '钱袋失窃', 现状: '尚未察觉', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const curTown = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', prevOne.事件.事件助手);
  const leaveOneRes = renderWorldbook({
    statData: curTown,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: prevOne }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: curTown }),
      makeFloorMsg({ isUser: true, mes: '逛逛。' }),
    ],
  });
  assert.match(leaveOneRes.update, /离地标线索检视/);
  assert.match(leaveOneRes.update, /不可选用「治安」/);
  assert.match(leaveOneRes.update, /"类":"<商贸\|民生\|势力\|异象>"/);

  // 1b) 旧版无「类」存量条目：允许补建第 2 槽并保留脉络提示防重，不输出空「」
  const prevLegacy = makeBaseState('复兴纪元488年-1月-3日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 态: '潜伏', 脉络: '老旧线头', 现状: '旧现状', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const curLegacy = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', prevLegacy.事件.事件助手);
  const legacyRes = renderWorldbook({
    statData: curLegacy,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: prevLegacy }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: curLegacy }),
      makeFloorMsg({ isUser: true, mes: '逛逛。' }),
    ],
  });
  assert.match(legacyRes.update, /该地标已有只读条目（禁改、禁重复建档、禁衍生续写）：老旧线头/);
  assert.match(legacyRes.update, /属于与已有条目不同的类别/);
  assert.doesNotMatch(legacyRes.update, /「」/);

  // 1c) 上一地标正值本轮余波结案写冷却：绝不立刻在同一轮再补建新槽
  const prevClosing = makeBaseState('复兴纪元488年-1月-3日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '余波', 脉络: '旧案', 现状: '已平息', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const curClosing = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', prevClosing.事件.事件助手);
  const closingRes = renderWorldbook({
    statData: curClosing,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: prevClosing }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: curClosing }),
      makeFloorMsg({ isUser: true, mes: '逛逛。' }),
    ],
  });
  assert.match(closingRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.doesNotMatch(closingRes.update, /离地标线索检视/);

  // 1d) 刚离开地标当轮触发池压 earlyArchive（余波未显现满 7 天）：同轮拦截复抓，避免一边归档一边再建同类新案
  const prevEarlyArch = makeBaseState('复兴纪元488年-1月-8日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 节拍: '急', 态: '余波', 脉络: '旧案', 现状: '已平息', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '青风省-渡口镇', 类: '商贸', 节拍: '缓', 态: '潜伏', 脉络: '盐价', 现状: '微动', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_03: { 地标: '银霜省-霜港镇', 类: '异象', 节拍: '缓', 态: '潜伏', 脉络: '雾潮', 现状: '微动', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_04: { 地标: '银霜省-雪松驿', 类: '民生', 节拍: '缓', 态: '潜伏', 脉络: '修桥', 现状: '开工', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_05: { 地标: '青风省-南桥镇', 类: '势力', 节拍: '缓', 态: '潜伏', 脉络: '换防', 现状: '驻扎', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
    },
  });
  const curEarlyArch = makeBaseState('复兴纪元488年-1月-8日', '红丘省-红叶镇', prevEarlyArch.事件.事件助手);
  const earlyLeaveRes = renderWorldbook({
    statData: curEarlyArch,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: prevEarlyArch }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: curEarlyArch }),
      makeFloorMsg({ isUser: true, mes: '逛逛。' }),
    ],
  });
  assert.match(earlyLeaveRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.doesNotMatch(earlyLeaveRes.update, /离地标线索检视/);

  // 2) 同城重复类自动清理（含跨省同名地标 normalClose 双写冷却、elapsedDays===null 稳定排序、退池防误删存活新项）
  const crossProvCloseSd = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-黑石村', 类: '治安', 态: '余波', 脉络: '红丘案', 现状: '红丘平息', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
      evt_02: { 地标: '银霜省-黑石村', 类: '治安', 态: '余波', 脉络: '银霜案', 现状: '银霜平息', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const crossProvCloseRes = renderWorldbook({
    statData: crossProvCloseSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '在红叶镇。', statData: crossProvCloseSd }),
      makeFloorMsg({ isUser: true, mes: '休息。' }),
    ],
  });
  assert.match(crossProvCloseRes.update, /"红丘省-黑石村":"复兴纪元488年-1月-5日"/);
  assert.match(crossProvCloseRes.update, /"银霜省-黑石村":"复兴纪元488年-1月-5日"/);

  const dupSd = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 态: '显化', 脉络: '早先治安案', 现状: '查问中', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 类: '治安', 态: '潜伏', 脉络: '重复治安案', 现状: '误建重复', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const dupRes = renderWorldbook({
    statData: dupSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '在红叶镇。', statData: dupSd }),
      makeFloorMsg({ isUser: true, mes: '散步。' }),
    ],
  });
  assert.match(dupRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);
  assert.doesNotMatch(dupRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.doesNotMatch(dupRes.update, /重复治安案/);
  assert.doesNotMatch(dupRes.update, /写入地标冷却/);

  // 双方 elapsedDays 均无效时按 rawKey 稳定保留 evt_01
  const dupNullDaySd = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇', {
    活跃: {
      evt_02: { 地标: '红丘省-白石村', 类: '治安', 态: '潜伏', 脉络: '后建', 现状: 'b', 已显现: true },
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 态: '潜伏', 脉络: '先建', 现状: 'a', 已显现: true },
    },
  });
  const dupNullRes = renderWorldbook({
    statData: dupNullDaySd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '在红叶镇。', statData: dupNullDaySd }),
      makeFloorMsg({ isUser: true, mes: '散步。' }),
    ],
  });
  assert.match(dupNullRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);
  assert.doesNotMatch(dupNullRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);

  const retiringPlusNewSameTag = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 态: '余波', 脉络: '将退池旧案', 现状: '早已平息', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 类: '治安', 态: '潜伏', 脉络: '新治安线索', 现状: '刚发生', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
    },
  });
  const survRes = renderWorldbook({
    statData: retiringPlusNewSameTag,
    chat: [
      makeFloorMsg({ isUser: false, mes: '在红叶镇。', statData: retiringPlusNewSameTag }),
      makeFloorMsg({ isUser: true, mes: '散步。' }),
    ],
  });
  assert.match(survRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.doesNotMatch(survRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);
  assert.match(survRes.update, /早已平息/);
  assert.match(survRes.update, /写入地标冷却/);

  // 3) 前台同城 2 条未显现时单轮至多显现 1 条（余波优先于显化）；纯提地标名绝不把被限显的另一条目泄入被动同步
  const twoUnrevealed = makeBaseState('复兴纪元488年-1月-6日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '商贸', 态: '显化', 脉络: '货价上涨', 现状: '商街货少价高', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '红丘省-红叶镇', 类: '治安', 态: '余波', 脉络: '旧案收束', 现状: '城门盘查已撤销', 上次推进日: '复兴纪元488年-1月-4日', 已显现: false },
    },
  });
  const revealCapRes = renderWorldbook({
    statData: twoUnrevealed,
    chat: [
      makeFloorMsg({ isUser: false, mes: '回到红叶镇。', statData: twoUnrevealed }),
      makeFloorMsg({ isUser: true, mes: '我回到红叶镇看看。' }),
    ],
  });
  assert.match(revealCapRes.plot, /城门盘查已撤销/);
  assert.doesNotMatch(revealCapRes.plot, /商街货少价高/);
  assert.match(revealCapRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_02\/已显现","value":true/);
  assert.doesNotMatch(revealCapRes.update, /evt_01\/|货价上涨|商街货少价高/);
  assert.doesNotMatch(revealCapRes.update, /当地事态被动按需同步/);

  // 3b) 当地解冻受兄弟错峰顺延，且满 2 倍当地周期（急=6d）防饿死强推
  const localDeferSd = makeBaseState('复兴纪元488年-1月-4日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  localDeferSd.事件.任务情报板 = { 版本: 1, 区域: '白石村' };
  assert.deepEqual(
    renderWorldbook({
      statData: localDeferSd,
      chat: [makeFloorMsg({ isUser: false, mes: '城内日常。', statData: localDeferSd }), makeFloorMsg({ isUser: true, mes: '喝茶休息。' })],
    }),
    { plot: '', update: '' },
  );
  const localDeferForceSd = makeBaseState('复兴纪元488年-1月-7日', '红丘省-红叶镇', localDeferSd.事件.事件助手);
  localDeferForceSd.事件.任务情报板 = { 版本: 1, 区域: '白石村' };
  assert.match(
    renderWorldbook({
      statData: localDeferForceSd,
      chat: [makeFloorMsg({ isUser: false, mes: '城内日常。', statData: localDeferForceSd }), makeFloorMsg({ isUser: true, mes: '喝茶休息。' })],
    }).update,
    /本轮当地静默演化/,
  );

  // 4) 当地显现抑制非强制 localUnfreeze，但强推 localUnfreeze（>= 2*周期，急=6d）正常放行，且所有模板内联 JSON Patch 片段合法可 JSON.parse
  const localRevealVsUnfreeze = makeBaseState('复兴纪元488年-1月-6日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类: '商贸', 态: '显化', 脉络: '货价上涨', 现状: '商街货少价高', 上次推进日: '复兴纪元488年-1月-5日', 已显现: false },
      evt_02: { 地标: '红丘省-红叶镇', 类: '治安', 节拍: '急', 态: '潜伏', 脉络: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const suppressRes = renderWorldbook({
    statData: localRevealVsUnfreeze,
    chat: [
      makeFloorMsg({ isUser: false, mes: '回镇上。', statData: localRevealVsUnfreeze }),
      makeFloorMsg({ isUser: true, mes: '逛街。' }),
    ],
  });
  assert.match(suppressRes.update, /现场显现条件同步/);
  assert.doesNotMatch(suppressRes.update, /本轮当地静默演化/);

  const forceLocalSd = makeBaseState('复兴纪元488年-1月-8日', '红丘省-红叶镇', localRevealVsUnfreeze.事件.事件助手);
  const forceLocalRes = renderWorldbook({
    statData: forceLocalSd,
    chat: [
      makeFloorMsg({ isUser: false, mes: '回镇上。', statData: forceLocalSd }),
      makeFloorMsg({ isUser: true, mes: '逛街。' }),
    ],
  });
  assert.match(forceLocalRes.update, /本轮当地静默演化[\s\S]*`evt_02`/);

  // 含引号/反斜杠/波浪号/斜杠的模板 JSON Patch 片段可严格 JSON.parse
  const trickyPrev = makeBaseState('复兴纪元488年-1月-2日', '红丘省-A"B\\C~D/E');
  const trickyCur = makeBaseState('复兴纪元488年-1月-2日', '红丘省-红叶镇');
  const trickyOut = renderWorldbook({
    statData: trickyCur,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开奇怪地标。', statData: trickyPrev }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '到达红叶镇。', statData: trickyCur }),
      makeFloorMsg({ isUser: true, mes: '歇脚。' }),
    ],
  });
  const jsonBlocks = trickyOut.update.match(/`(\{"op":[^`]+\})`/g) || [];
  assert.ok(jsonBlocks.length >= 1);
  for (const blk of jsonBlocks) {
    assert.doesNotThrow(() => JSON.parse(blk.slice(1, -1)));
  }

  // 5) 驻留轻扫与 dup 清理同轮严格互斥
  const stayDupSd = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类: '治安', 态: '潜伏', 脉络: '旧', 现状: 'a', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 类: '治安', 态: '潜伏', 脉络: '重', 现状: 'b', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const stayChat10 = [];
  for (let t = 1; t <= 10; t += 1) {
    stayChat10.push(makeFloorMsg({ isUser: false, isSystem: t <= 7, mes: `第${t}轮`, statData: stayDupSd }));
    stayChat10.push(makeFloorMsg({ isUser: true, isSystem: t <= 7, mes: `行动${t}` }));
  }
  const stayDupRes = renderWorldbook({ statData: stayDupSd, chat: stayChat10 });
  assert.match(stayDupRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);
  assert.doesNotMatch(stayDupRes.update, /驻留地标伏笔轻扫/);
});
