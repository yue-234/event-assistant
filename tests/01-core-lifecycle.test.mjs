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
  assert.match(leftRes.update, /离开前现场摘录：在林带发现奇怪痕迹/);
  assert.doesNotMatch(leftRes.update, /内部保密推理|color:red|卡片元数据|JSONPatch/);
  assert.match(leftRes.update, /红丘省-赤叶林带东段/);
  assert.match(leftRes.update, /"op":"insert","path":"\/事件\/事件助手"/);
  assert.match(leftRes.update, /严禁触碰 `\/新闻`/);
  assert.match(leftRes.update, /未暴露身份时只演变为客观追查/);

  // 3) swipe / 未 pop 尾楼的 regenerate 原地重生成：跳过目标楼，以同基准楼层快照保持一致
  const nextTownState = makeBaseState('复兴纪元488年-1月-2日', '红丘省-白石村');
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

test('活跃池满 3 槽、同地标判重、4 天冷却与离地推进单轮互斥均严格生效', () => {
  const prevState = makeBaseState('复兴纪元488年-1月-6日', '红丘省-白石村');
  const curBase = (ea) => makeBaseState('复兴纪元488年-1月-6日', '红丘省-红叶镇', ea);

  const buildChat = (curState) => [
    makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: prevState }),
    makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
    makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: curState }),
    makeFloorMsg({ isUser: true, mes: '进城逛逛。' }),
  ];

  // 1) 满 3 槽不硬踢、不新捕获
  const fullState = curBase({
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 态: '潜伏', 脉络: '矿脉异动', 现状: '谷口有异常足迹', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_02: { 地标: '青风省-渡口镇', 态: '潜伏', 脉络: '盐船延迟', 现状: '码头货价微动', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_03: { 地标: '青风省-北岸营', 态: '潜伏', 脉络: '商队换道', 现状: '旧路行人稀少', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
    },
  });
  assert.equal(renderWorldbook({ statData: fullState, chat: buildChat(fullState) }).update, '');

  // 2) 在 4 天冷却内不复抓
  const cdState = curBase({
    活跃: {},
    冷却: { '红丘省-白石村': '复兴纪元488年-1月-4日' },
  });
  assert.equal(renderWorldbook({ statData: cdState, chat: buildChat(cdState) }).update, '');

  // 3) 存在到期离地推进时，单轮只推进 1 条（久未推进优先）且与新捕获互斥，并精确标注每个子键的 replace/insert 操作
  const mutexState = curBase({
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 态: '潜伏', 脉络: '矿脉异动', 现状: '谷口有异常足迹', 上次推进日: '复兴纪元488年-1月-1日' },
      evt_02: { 地标: '青风省-渡口镇', 态: '显化', 脉络: '盐船延迟', 现状: '码头盐价大涨', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const mutexRes = renderWorldbook({ statData: mutexState, chat: buildChat(mutexState) });
  assert.match(mutexRes.update, /本轮离地静默演化/);
  assert.match(mutexRes.update, /`evt_01`.*`潜伏` → `显化`/);
  assert.match(mutexRes.update, /`replace` `态`.*`insert` `已显现`/);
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
    makeFloorMsg({ isUser: true, mes: '顺着大道往前走。' }),
  ];

  const r1 = renderWorldbook({ statData: hiddenLocState, chat });
  assert.match(r1.plot, /<区域动态>/);
  assert.match(r1.plot, /大道入口临时设卡盘查过往货车/);
  assert.doesNotMatch(r1.plot, /潜伏|显化|余波|阶段/);
  assert.doesNotMatch(r1.update, /本轮离地静默演化/);
  assert.match(r1.update, /现场显现条件同步/);
  assert.match(r1.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/已显现","value":true/);

  // 缺省 已显现 键时应产出 insert 而非 replace；玩家提及关键词时被动同步给出转义前缀
  const missingKeyState = makeBaseState('复兴纪元488年-1月-15日', '红丘省-赤叶林带东段-北岔口', {
    活跃: {
      'evt~a/1': {
        地标: '红丘省-赤叶林带东段',
        态: '显化',
        脉络: '商街失窃',
        现状: '铺面加锁',
        上次推进日: '复兴纪元488年-1月-5日',
      },
    },
  });
  const chatMentionMissing = [
    makeFloorMsg({ isUser: false, mes: '重新踏上林间土路。', statData: missingKeyState }),
    makeFloorMsg({ isUser: true, mes: '我打算去打听商街失窃那件事。' }),
  ];
  const rMissing = renderWorldbook({ statData: missingKeyState, chat: chatMentionMissing });
  assert.match(rMissing.update, /"op":"insert","path":"\/事件\/事件助手\/活跃\/evt~0a~11\/已显现","value":true/);
  assert.match(rMissing.update, /路径前缀：`\/事件\/事件助手\/活跃\/evt~0a~11\/`/);

  // 已显现且玩家未提及事态：+0 Token
  const quietLocal = makeBaseState('复兴纪元488年-1月-16日', '红丘省-赤叶林带东段-北岔口', {
    活跃: {
      evt_01: {
        地标: '红丘省-赤叶林带东段',
        态: '显化',
        脉络: '商街失窃',
        现状: '铺面加锁',
        上次推进日: '复兴纪元488年-1月-5日',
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
  assert.match(res.update, /「码头盐价暴涨并加强验船」早已自然收场/);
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
  assert.match(brokenRes.update, /`\/事件\/事件助手` 与 `\/事件\/事件助手\/旧事` 已存在/);
  assert.match(brokenRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃"/);
});
