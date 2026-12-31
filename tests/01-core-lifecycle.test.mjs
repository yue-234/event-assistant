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
  assert.match(res10.update, /当前地标近期摘录：\(1\) AI第8轮；\(2\) AI第9轮；\(3\) AI第10轮/);
  assert.match(res10.update, /红丘省-红叶镇/);
  assert.match(res10.update, /"op":"insert","path":"\/事件\/事件助手"/);
  assert.match(res10.update, /"已显现":true/);
  assert.doesNotMatch(res10.update, /离地标线索检视/);

  // 2b) 近期摘录遇到跨地标旧楼立即截断，绝不把前一站剧情混入当前地标轻扫
  const otherTownState = makeBaseState('复兴纪元488年-1月-4日', '红丘省-白石村-村口');
  const chat10Cross = buildHiddenChat(10);
  chat10Cross[chat10Cross.length - 6] = makeFloorMsg({ isUser: false, mes: '白石村旧事不应串入', statData: otherTownState });
  const res10Cross = renderWorldbook({ statData: townState, chat: chat10Cross });
  assert.match(res10Cross.update, /当前地标近期摘录：\(1\) AI第9轮；\(2\) AI第10轮/);
  assert.doesNotMatch(res10Cross.update, /白石村旧事不应串入/);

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

  const hasLocalActive = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 态: '潜伏', 脉络: '失窃', 现状: '未察觉', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: hasLocalActive, chat: chat10 }), { plot: '', update: '' });

  const inCooldown = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {},
    冷却: { '红丘省-红叶镇': '复兴纪元488年-1月-3日' },
  });
  assert.deepEqual(renderWorldbook({ statData: inCooldown, chat: chat10 }), { plot: '', update: '' });

  const fullPool = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 态: '潜伏', 脉络: 'a', 现状: 'a', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 态: '潜伏', 脉络: 'b', 现状: 'b', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
      evt_03: { 地标: '红丘省-风车镇', 态: '潜伏', 脉络: 'c', 现状: 'c', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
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
