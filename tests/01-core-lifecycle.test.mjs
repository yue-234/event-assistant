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

  // 同子地点停留 + 混入系统摘要消息：+0 Token
  const s0SameSpot = makeBaseState('复兴纪元488年-1月-2日', '红丘省-红叶镇-老橡树酒馆', {
    活跃: {},
    冷却: { '红丘省-白石村': '复兴纪元488年-1月-1日' },
  });
  const chatSameSpot = [
    makeFloorMsg({ isUser: false, mes: '酒馆很安静。', statData: s0 }),
    makeFloorMsg({ isUser: true, mes: '再坐一会儿。' }),
    makeFloorMsg({ isSystem: true, mes: '[摘要] 略过若干闲聊' }),
    makeFloorMsg({ isUser: false, mes: '酒馆依然安静。', statData: s0SameSpot }),
    makeFloorMsg({ isUser: true, mes: '随便喝口水。' }),
  ];
  assert.deepEqual(renderWorldbook({ statData: s0SameSpot, chat: chatSameSpot }), { plot: '', update: '' });

  // 同城切换不同子地点：触发离场分岔线索检视，且建档地标仍归并锁定城镇名
  const chatSubSpot = [
    makeFloorMsg({ isUser: false, mes: '酒馆很安静。', statData: s0 }),
    makeFloorMsg({ isUser: true, mes: '我去公会看看。' }),
    makeFloorMsg({ isSystem: true, mes: '[摘要] 略过若干闲聊' }),
    makeFloorMsg({ isUser: false, mes: '你们走进大厅。', statData: s1 }),
    makeFloorMsg({ isUser: true, mes: '随便坐一会儿。' }),
  ];
  const subSpotRes = renderWorldbook({ statData: s1, chat: chatSubSpot });
  assert.equal(subSpotRes.plot, '');
  assert.match(subSpotRes.update, /离场分岔线索检视/);
  assert.match(subSpotRes.update, /同属「红丘省-红叶镇」生活圈/);
  assert.match(subSpotRes.update, /"地标":"红丘省-红叶镇"/);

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

  // 1) 同地标内部从缓坡走到北岔口：触发同地标离场分岔线索检视，地标仍归并锁定林带主名
  const chatSameForest = [
    makeFloorMsg({ isUser: false, mes: '坡道有薄霜。', statData: prevState }),
    makeFloorMsg({ isUser: true, mes: '往北岔口走几步看看。' }),
    makeFloorMsg({ isUser: false, mes: '来到北岔口。', statData: subSpotState }),
    makeFloorMsg({ isUser: true, mes: '停下喘口气。' }),
  ];
  const subForestRes = renderWorldbook({ statData: subSpotState, chat: chatSameForest });
  assert.equal(subForestRes.plot, '');
  assert.match(subForestRes.update, /离场分岔线索检视/);
  assert.match(subForestRes.update, /"地标":"红丘省-赤叶林带东段"/);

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
  assert.match(leftRes.update, /离开前后摘录：\[离开前\] 在林带发现奇怪痕迹/);
  assert.match(leftRes.update, /\[<user>动向\] 不管了，继续赶路去红叶镇。/);
  assert.match(leftRes.update, /\[移动后\] 车队抵达红叶镇口/);
  assert.doesNotMatch(leftRes.update, /内部保密推理|color:red|卡片元数据|<JSONPatch>\[\]<\/JSONPatch>/);
  assert.match(leftRes.update, /红丘省-赤叶林带东段/);
  assert.match(leftRes.update, /"op":"insert","path":"\/事件\/事件助手"/);
  assert.match(leftRes.update, /"上次推进日":"复兴纪元488年-1月-2日","主题":.*"现状":.*"动向":/);
  assert.doesNotMatch(leftRes.update, /"已显现":true/);
  assert.match(leftRes.update, /严禁写入或同步到 `\/新闻`/);
  assert.match(leftRes.update, /未暴露身份时严禁在记录中指名 <user>/);

  // 3) swipe / 未 pop 尾楼的 regenerate 原地重生成：跳过目标楼，并将整份 _sd 对齐至重 roll 前基线（旧草稿即便已建根也不会污染）
  const nextTownState = makeBaseState('复兴纪元488年-1月-2日', '红丘省-白石村', {
    活跃: { evt_01: { 地标: '红丘省-赤叶林带东段', 类别: '异象', 节奏: '中', 状态: '萌芽', 主题: '旧草稿污染', 现状: '应被回退', 上次推进日: '复兴纪元488年-1月-2日' } },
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
      evt_01: { 地标: '红丘省-黑松谷', 类别: '异象', 状态: '萌芽', 主题: '矿脉异动', 现状: '谷口有异常足迹', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_02: { 地标: '青风省-渡口镇', 类别: '商贸', 状态: '萌芽', 主题: '盐船延迟', 现状: '码头货价微动', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_03: { 地标: '青风省-北岸营', 类别: '商贸', 状态: '萌芽', 主题: '商队换道', 现状: '旧路行人稀少', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_04: { 地标: '银霜省-霜港镇', 类别: '治安', 状态: '萌芽', 主题: '夜巡加严', 现状: '港内盘问陌生客', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_05: { 地标: '银霜省-雪松驿', 类别: '日常', 状态: '萌芽', 主题: '驿道积雪', 现状: '往来车马放缓', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
      evt_06: { 地标: '青风省-南桥镇', 类别: '势力', 状态: '萌芽', 主题: '税吏换任', 现状: '桥头重新核牌', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
    },
  });
  assert.equal(renderWorldbook({ statData: fullState, chat: buildChat(fullState) }).update, '');

  // 2) 在 4 天冷却内不复抓
  const cdState = curBase({
    活跃: {},
    冷却: { '红丘省-白石村': '复兴纪元488年-1月-4日' },
  });
  assert.equal(renderWorldbook({ statData: cdState, chat: buildChat(cdState) }).update, '');

  // 3) 跨城离开当轮存在同省到期项时：离地标捕获优先，绝不挤丢唯一建档窗口；次轮无跨城时再触发同省周边城镇风声续写（外省躺平不白演）
  const mutexState = curBase({
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 状态: '萌芽', 主题: '矿脉异动', 现状: '谷口有异常足迹', 上次推进日: '复兴纪元488年-1月-1日' },
      evt_02: { 地标: '青风省-渡口镇', 状态: '发展', 主题: '盐船延迟', 现状: '码头盐价大涨', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const captureFirstRes = renderWorldbook({ statData: mutexState, chat: buildChat(mutexState) });
  assert.match(captureFirstRes.update, /离地标线索检视/);
  assert.match(captureFirstRes.update, /"类别":"<治安\|商贸\|日常\|势力\|异象>"/);
  assert.match(captureFirstRes.update, /"节奏":"<快\|中\|慢>"/);
  assert.doesNotMatch(captureFirstRes.update, /本轮周边风声续写条件同步/);

  const nonLeaveChat = [
    makeFloorMsg({ isUser: false, mes: '已在红叶镇落脚。', statData: mutexState }),
    makeFloorMsg({ isUser: true, mes: '在旅店里歇着。' }),
  ];
  const mutexRes = renderWorldbook({ statData: mutexState, chat: nonLeaveChat });
  assert.match(mutexRes.plot, /周边城镇风声续写/);
  assert.match(mutexRes.update, /本轮周边风声续写条件同步/);
  assert.match(mutexRes.update, /`evt_01`.*`萌芽` → `发展`/);
  assert.match(mutexRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/状态","value":"发展"/);
  assert.match(mutexRes.update, /"op":"insert","path":"\/事件\/事件助手\/活跃\/evt_01\/已显现","value":false/);
  assert.doesNotMatch(mutexRes.update, /`evt_02`.*→/);
  assert.doesNotMatch(mutexRes.update, /离地标线索检视/);
});

test('重返同地标以果代因显现且不泄露状态词；同地标冻结跳态、3~4字词2-gram命中被动同步、余波目击不冗余同步', () => {
  const hiddenLocState = makeBaseState('复兴纪元488年-1月-15日', '红丘省-赤叶林带东段-北岔口', {
    活跃: {
      evt_01: {
        地标: '红丘省-赤叶林带东段',
        状态: '发展',
        主题: '林区私运',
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
  assert.doesNotMatch(r1.plot, /潜伏|显化|萌芽|发展|余波|阶段|节拍|节奏/);
  assert.doesNotMatch(r1.update, /本轮当地续写条件同步/);
  assert.match(r1.update, /现场显现条件同步/);
  assert.match(r1.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/已显现","value":true/);

  // 显式 false 且玩家提及关键词时合并在被动同步内输出同步 Patch（含转义前缀）
  const missingKeyState = makeBaseState('复兴纪元488年-1月-15日', '红丘省-赤叶林带东段-北岔口', {
    活跃: {
      'evt~a/1': {
        地标: '红丘省-赤叶林带东段',
        状态: '发展',
        主题: '商街失窃',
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
  assert.match(rMissing.update, /当地事件被动按需同步/);
  assert.match(rMissing.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt~0a~11\/已显现","value":true/);
  assert.match(rMissing.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt~0a~11\/状态"/);

  // 已显现且未满周期（2天 < 3天）、玩家未提及事态：+0 Token
  const quietLocal = makeBaseState('复兴纪元488年-1月-16日', '红丘省-赤叶林带东段-北岔口', {
    活跃: {
      evt_01: {
        地标: '红丘省-赤叶林带东段',
        状态: '发展',
        主题: '商街失窃',
        现状: '铺面加锁',
        上次推进日: '复兴纪元488年-1月-14日',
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
  assert.match(rInvestigate.update, /当地事件被动按需同步/);
  assert.match(rInvestigate.update, /`evt_01`/);

  // 余波态重返首次目击（未主动追问）：只输出显现条件同步，不冗余塞入被动按需同步
  const aftermathLocal = makeBaseState('复兴纪元488年-1月-16日', '红丘省-赤叶林带东段', {
    活跃: {
      evt_01: {
        地标: '红丘省-赤叶林带东段',
        状态: '余波',
        主题: '林区私运',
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
  assert.doesNotMatch(rAfter.update, /当地事件被动按需同步/);
});

test('结案退池、同名过期冷却防自删、60 天超期闸门与损坏容器 replace 重建', () => {
  const retireState = makeBaseState('复兴纪元488年-4月-1日', '红丘省-红叶镇', {
    活跃: {
      evt_01: {
        地标: '红丘省-黑松谷',
        状态: '余波',
        主题: '谷口整顿',
        现状: '临时盘查早已撤销，谷口新立一座石哨棚',
        上次推进日: '复兴纪元488年-3月-25日',
        已显现: true,
      },
      evt_02: {
        地标: '青风省-渡口镇',
        状态: '发展',
        现状: '码头盐价暴涨并加强验船',
        上次推进日: '复兴纪元488年-1月-1日',
        已显现: false,
      },
      evt_03: {
        地标: '青风省-北岸林',
        状态: '萌芽',
        主题: '林边微弱异响',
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
  assert.match(res.update, /谷口整顿：临时盘查早已撤销，谷口新立一座石哨棚/);
  assert.match(res.update, /码头盐价暴涨并加强验船（时间推移后已自然平息）/);
  assert.doesNotMatch(res.update, /<≤80字|参考现状/);
  assert.doesNotMatch(res.update, /「」/);
  assert.doesNotMatch(res.update, /林边微弱异响/);
  // 同名过期冷却用 replace 刷新，且绝不出现在过期清理 remove 中
  assert.match(res.update, /"op":"replace","path":"\/事件\/事件助手\/冷却\/红丘省-黑松谷","value":"复兴纪元488年-4月-1日"/);
  assert.doesNotMatch(res.update, /"op":"remove","path":"\/事件\/事件助手\/冷却\/红丘省-黑松谷"/);
  assert.match(res.update, /"op":"remove","path":"\/事件\/事件助手\/冷却\/青风省-旧码头"/);

  // 补建损坏的 活跃: null 容器（且已有 历史 数组）：应保留防整块覆写提醒并使用 replace 重建活跃
  const brokenActivePrev = makeBaseState('复兴纪元488年-4月-1日', '红丘省-白石村', {
    活跃: null,
    历史: [{ 地标: '红丘省-黑松谷', 摘要: '历史记录', 日期: '复兴纪元488年-3月-1日' }],
  });
  const brokenActiveCur = makeBaseState('复兴纪元488年-4月-1日', '红丘省-红叶镇', {
    活跃: null,
    历史: [{ 地标: '红丘省-黑松谷', 摘要: '历史记录', 日期: '复兴纪元488年-3月-1日' }],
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
  assert.match(brokenRes.update, /`\/事件\/事件助手\/历史` 已存在.*严禁对上述已存在容器执行整块 `insert` 或 `replace`/);
  assert.match(brokenRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃"/);
});

test('同地标闲聊不误扫、原地跳天 >=2 天精准触发驻留跳天检视（swipe 幂等、与单城双槽/冷却/到期续写互斥）', () => {
  const townDay1 = makeBaseState('复兴纪元488年-1月-1日', '红丘省-红叶镇-广场');
  const townDay3 = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇-广场');

  const buildIdleChat = (userTurns, stateForFloors = townDay3) => {
    const msgs = [];
    for (let t = 1; t <= userTurns; t += 1) {
      const hidden = t <= Math.max(0, userTurns - 3);
      msgs.push(makeFloorMsg({ isUser: false, isSystem: hidden, mes: `AI第${t}轮`, statData: stateForFloors }));
      msgs.push(makeFloorMsg({ isUser: true, isSystem: hidden, mes: `玩家第${t}轮` }));
    }
    return msgs;
  };

  // 1) 同地标连续闲聊 10 轮且未跳天：已砍每 5 轮轻扫噪音，严格保持 +0 Token
  assert.deepEqual(renderWorldbook({ statData: townDay3, chat: buildIdleChat(5) }), { plot: '', update: '' });
  assert.deepEqual(renderWorldbook({ statData: townDay3, chat: buildIdleChat(10) }), { plot: '', update: '' });

  // 2) 同地标原地跳 >=2 天：触发驻留跳天线索检视，采集近期同地标公开摘录，并支持 swipe / regenerate 幂等
  const buildJumpChat = (curSd = townDay3, prevSd = townDay1) => [
    makeFloorMsg({ isUser: false, mes: 'AI第1轮在广场注意到异常。', statData: prevSd }),
    makeFloorMsg({ isUser: true, mes: '在旅店连睡两天。' }),
    makeFloorMsg({ isUser: false, mes: '两天后清晨醒来。', statData: curSd }),
    makeFloorMsg({ isUser: true, mes: '下楼吃早饭。' }),
  ];
  const jumpChat = buildJumpChat();
  const jumpRes = renderWorldbook({ statData: townDay3, chat: jumpChat });
  assert.equal(jumpRes.plot, '');
  assert.match(jumpRes.update, /驻留跳天线索检视/);
  assert.match(jumpRes.update, /\[摘录1\] AI第1轮在广场注意到异常。[\s\S]*\[摘录2\] 两天后清晨醒来。/);
  assert.match(jumpRes.update, /红丘省-红叶镇/);
  assert.match(jumpRes.update, /"op":"insert","path":"\/事件\/事件助手"/);
  assert.match(jumpRes.update, /"动向":/);
  assert.doesNotMatch(jumpRes.update, /离地标线索检视/);

  const jumpSwipe = [...jumpChat, makeFloorMsg({ isUser: false, mes: '旧AI回复', statData: townDay3 })];
  assert.equal(renderWorldbook({ statData: townDay3, chat: jumpSwipe, generateType: 'swipe' }).update, jumpRes.update);
  assert.equal(renderWorldbook({ statData: townDay3, chat: jumpSwipe, generateType: 'regenerate' }).update, jumpRes.update);
  assert.deepEqual(renderWorldbook({ statData: townDay3, chat: jumpSwipe, generateType: 'continue' }), { plot: '', update: '' });
  assert.deepEqual(renderWorldbook({ statData: townDay3, chat: jumpSwipe, generateType: 'normal' }), { plot: '', update: '' });

  // 3) 单段大区不扫；单段带城镇后缀（红叶省城 / 白石州镇）正常命中；单段大区->具体地标不误触发离地标捕获，具体地标->单段大区正常触发
  const regionDay1 = makeBaseState('复兴纪元488年-1月-1日', '红丘省');
  const regionDay3 = makeBaseState('复兴纪元488年-1月-3日', '红丘省');
  assert.deepEqual(renderWorldbook({ statData: regionDay3, chat: buildJumpChat(regionDay3, regionDay1) }), { plot: '', update: '' });

  const cityD1 = makeBaseState('复兴纪元488年-1月-1日', '红叶省城');
  const cityD3 = makeBaseState('复兴纪元488年-1月-3日', '红叶省城');
  assert.match(renderWorldbook({ statData: cityD3, chat: buildJumpChat(cityD3, cityD1) }).update, /驻留跳天线索检视/);

  assert.deepEqual(renderWorldbook({ statData: townDay3, chat: buildJumpChat(townDay3, regionDay1) }), { plot: '', update: '' });
  assert.match(renderWorldbook({ statData: regionDay3, chat: buildJumpChat(regionDay3, townDay1) }).update, /离地标线索检视/);

  // 4) 单城已有 1 槽排除已用类、满 2 槽/冷却中/满 6 槽严格静音
  const hasOneLocalActive = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 节奏: '慢', 状态: '萌芽', 主题: '失窃', 现状: '未察觉', 上次推进日: '复兴纪元488年-1月-3日', 已显现: true },
    },
  });
  const secondScanRes = renderWorldbook({ statData: hasOneLocalActive, chat: buildJumpChat(hasOneLocalActive, townDay1) });
  assert.match(secondScanRes.update, /驻留跳天线索检视/);
  assert.match(secondScanRes.update, /该地标已有只读条目（禁止修改、重复建档或衍生续写）：「治安」失窃/);
  assert.match(secondScanRes.update, /不可选用「治安」/);
  assert.match(secondScanRes.update, /"类别":"<商贸\|日常\|势力\|异象>"/);
  assert.doesNotMatch(secondScanRes.update, /演进尺度/);

  const hasTwoLocalActive = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 状态: '萌芽', 主题: '失窃', 现状: '未察觉', 上次推进日: '复兴纪元488年-1月-3日', 已显现: true },
      evt_02: { 地标: '红丘省-红叶镇', 类别: '商贸', 状态: '萌芽', 主题: '涨价', 现状: '货少', 上次推进日: '复兴纪元488年-1月-3日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: hasTwoLocalActive, chat: buildJumpChat(hasTwoLocalActive, townDay1) }), { plot: '', update: '' });

  const inCooldown = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇-广场', {
    活跃: {},
    冷却: { '红丘省-红叶镇': '复兴纪元488年-1月-2日' },
  });
  assert.deepEqual(renderWorldbook({ statData: inCooldown, chat: buildJumpChat(inCooldown, townDay1) }), { plot: '', update: '' });

  const fullPoolActive = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '青风省-镇甲', 类别: '治安', 状态: '萌芽', 主题: '甲', 现状: '甲', 上次推进日: '复兴纪元488年-1月-3日' },
      evt_02: { 地标: '青风省-镇乙', 类别: '商贸', 状态: '萌芽', 主题: '乙', 现状: '乙', 上次推进日: '复兴纪元488年-1月-3日' },
      evt_03: { 地标: '青风省-镇丙', 类别: '日常', 状态: '萌芽', 主题: '丙', 现状: '丙', 上次推进日: '复兴纪元488年-1月-3日' },
      evt_04: { 地标: '青风省-镇丁', 类别: '势力', 状态: '萌芽', 主题: '丁', 现状: '丁', 上次推进日: '复兴纪元488年-1月-3日' },
      evt_05: { 地标: '青风省-镇戊', 类别: '异象', 状态: '萌芽', 主题: '戊', 现状: '戊', 上次推进日: '复兴纪元488年-1月-3日' },
      evt_06: { 地标: '青风省-镇己', 类别: '治安', 状态: '萌芽', 主题: '己', 现状: '己', 上次推进日: '复兴纪元488年-1月-3日' },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: fullPoolActive, chat: buildJumpChat(fullPoolActive, townDay1) }), { plot: '', update: '' });

  // 5) 兄弟插件常态不阻断；同省到期续写与驻留跳天严格互斥
  const siblingBusy = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇-广场');
  siblingBusy.事件.任务情报板 = { 版本: 1, 区域: '风车镇', 待重扫: true };
  assert.match(renderWorldbook({ statData: siblingBusy, chat: buildJumpChat(siblingBusy, townDay1) }).update, /驻留跳天线索检视/);

  const dueSameProv = makeBaseState('复兴纪元488年-1月-10日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 状态: '萌芽', 主题: '谷口异动', 现状: '偶有夜行车辙', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const duePrev = makeBaseState('复兴纪元488年-1月-8日', '红丘省-红叶镇-广场', dueSameProv.事件.事件助手);
  const dueRes = renderWorldbook({ statData: dueSameProv, chat: buildJumpChat(dueSameProv, duePrev) });
  assert.match(dueRes.plot, /周边城镇风声续写/);
  assert.match(dueRes.update, /本轮周边风声续写条件同步/);
  assert.doesNotMatch(dueRes.update, /驻留跳天线索检视/);
});

test('三档统一客观时钟（快2/中3/慢6天）× 懒加载当轮续写：同省续写、外省0 Token躺平、满6槽腾槽与分档超期全覆盖', () => {
  const stayChat = (sd, mes = '去街上转转。') => [
    makeFloorMsg({ isUser: false, mes: '城里日常。', statData: sd }),
    makeFloorMsg({ isUser: true, mes }),
  ];

  // 1) 同省邻镇续写周期：快=1d 防早泄不动、2d 续写 / 慢=5d 不动、6d 续写
  const fastOff1d = makeBaseState('复兴纪元488年-1月-2日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: fastOff1d, chat: stayChat(fastOff1d) }), { plot: '', update: '' });

  const fastOff2d = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', fastOff1d.事件.事件助手);
  const fastOff2dRes = renderWorldbook({ statData: fastOff2d, chat: stayChat(fastOff2d) });
  assert.match(fastOff2dRes.plot, /周边城镇风声续写/);
  assert.match(fastOff2dRes.update, /本轮周边风声续写条件同步[\s\S]*`evt_01`/);

  const slowOff5d = makeBaseState('复兴纪元488年-1月-6日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '异象', 节奏: '慢', 状态: '萌芽', 主题: '地脉微动', 现状: '林间静默', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: slowOff5d, chat: stayChat(slowOff5d) }), { plot: '', update: '' });

  const slowOff6d = makeBaseState('复兴纪元488年-1月-7日', '红丘省-红叶镇', slowOff5d.事件.事件助手);
  assert.match(renderWorldbook({ statData: slowOff6d, chat: stayChat(slowOff6d) }).update, /本轮周边风声续写条件同步[\s\S]*`evt_01`/);

  // 1b) 外省事件彻底 +0 Token 躺平不白演戏（未超期前完全静默）
  const farProvSd = makeBaseState('复兴纪元488年-1月-10日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '银霜省-霜港镇', 类别: '异象', 节奏: '快', 状态: '萌芽', 主题: '港口夜雾', 现状: '港区微雾', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: farProvSd, chat: stayChat(farProvSd) }), { plot: '', update: '' });

  // 2) 当地统一客观时钟当轮续写：快=2d、中=3d、慢=6d；未显现（false）走重返目击不连跳；玩家主动提及走被动同步不抢跑
  const localFast1d = makeBaseState('复兴纪元488年-1月-2日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: localFast1d, chat: stayChat(localFast1d) }), { plot: '', update: '' });

  const localFast2d = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', localFast1d.事件.事件助手);
  const localAdvRes = renderWorldbook({ statData: localFast2d, chat: stayChat(localFast2d) });
  assert.match(localAdvRes.plot, /当地动态续写/);
  assert.match(localAdvRes.plot, /2~4 句/);
  assert.match(localAdvRes.update, /本轮当地续写条件同步/);
  assert.match(localAdvRes.update, /仅当本轮正文实际呈现该地标事态的新变化时输出以下 Patch，未呈现时整段跳过/);
  assert.match(localAdvRes.update, /`evt_01`.*`萌芽` → `发展`/);
  assert.match(localAdvRes.update, /"op":"replace","path":"\/事件\/事件助手\/活跃\/evt_01\/已显现","value":true/);

  const localMentionRes = renderWorldbook({ statData: localFast2d, chat: stayChat(localFast2d, '去问问钱袋失窃的进展。') });
  assert.match(localMentionRes.update, /当地事件被动按需同步/);
  assert.doesNotMatch(localMentionRes.update, /本轮当地续写条件同步/);

  const localUnrevealed = makeBaseState('复兴纪元488年-1月-11日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 节奏: '快', 状态: '发展', 主题: '钱袋失窃', 现状: '商街盘查生客', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  const unrevRes = renderWorldbook({ statData: localUnrevealed, chat: stayChat(localUnrevealed) });
  assert.match(unrevRes.plot, /当地已有变化[\s\S]*商街盘查生客/);
  assert.match(unrevRes.update, /现场显现条件同步/);
  assert.doesNotMatch(unrevRes.update, /本轮当地续写条件同步/);

  // 中=2d 不动 / 3d 续写；慢=5d 不动 / 6d 续写
  const localNorm2d = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '商贸', 状态: '萌芽', 主题: '药价微动', 现状: '铺面存货偏紧', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: localNorm2d, chat: stayChat(localNorm2d) }), { plot: '', update: '' });
  const localNorm3d = makeBaseState('复兴纪元488年-1月-4日', '红丘省-红叶镇', localNorm2d.事件.事件助手);
  assert.match(renderWorldbook({ statData: localNorm3d, chat: stayChat(localNorm3d) }).update, /本轮当地续写条件同步/);

  const localSlow5d = makeBaseState('复兴纪元488年-1月-6日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '异象', 节奏: '慢', 状态: '萌芽', 主题: '遗迹渗光', 现状: '残碑偶有微鸣', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: localSlow5d, chat: stayChat(localSlow5d) }), { plot: '', update: '' });
  const localSlow6d = makeBaseState('复兴纪元488年-1月-7日', '红丘省-红叶镇', localSlow5d.事件.事件助手);
  assert.match(renderWorldbook({ statData: localSlow6d, chat: stayChat(localSlow6d) }).update, /本轮当地续写条件同步/);

  // 3) 离地余波到期无条件入冷冻室腾槽：无论池是否满 6 槽，按 快=7d/中=15d/慢=30d 无条件归档进 历史 并带 未目击:true（不写冷却）
  const fiveSlotsSd = makeBaseState('复兴纪元488年-1月-8日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '青风省-白石村', 类别: '治安', 节奏: '快', 状态: '余波', 主题: '钱袋案', 现状: '盘查已撤归于平静', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '青风省-渡口镇', 类别: '商贸', 节奏: '慢', 状态: '萌芽', 主题: '盐价', 现状: '微动', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_03: { 地标: '银霜省-霜港镇', 类别: '异象', 节奏: '慢', 状态: '萌芽', 主题: '雾潮', 现状: '微动', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_04: { 地标: '银霜省-雪松驿', 类别: '日常', 节奏: '慢', 状态: '萌芽', 主题: '修桥', 现状: '开工', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_05: { 地标: '青风省-南桥镇', 类别: '势力', 节奏: '慢', 状态: '萌芽', 主题: '换防', 现状: '驻扎', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
    },
  });
  const fiveSlotsArchRes = renderWorldbook({ statData: fiveSlotsSd, chat: stayChat(fiveSlotsSd) });
  assert.equal(fiveSlotsArchRes.plot, '');
  assert.match(fiveSlotsArchRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.match(fiveSlotsArchRes.update, /"未目击":true/);
  assert.doesNotMatch(fiveSlotsArchRes.update, /写入地标冷却/);

  const makePressuredArch = (day, tempo) => makeBaseState(day, '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '青风省-白石村', 类别: '治安', 节奏: tempo, 状态: '余波', 主题: '钱袋案', 现状: '盘查已撤归于平静', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '青风省-渡口镇', 类别: '商贸', 节奏: '慢', 状态: '萌芽', 主题: '盐价', 现状: '微动', 上次推进日: day, 已显现: true },
      evt_03: { 地标: '银霜省-霜港镇', 类别: '异象', 节奏: '慢', 状态: '萌芽', 主题: '雾潮', 现状: '微动', 上次推进日: day, 已显现: true },
      evt_04: { 地标: '银霜省-雪松驿', 类别: '日常', 节奏: '慢', 状态: '萌芽', 主题: '修桥', 现状: '开工', 上次推进日: day, 已显现: true },
      evt_05: { 地标: '青风省-南桥镇', 类别: '势力', 节奏: '慢', 状态: '萌芽', 主题: '换防', 现状: '驻扎', 上次推进日: day, 已显现: true },
      evt_06: { 地标: '银霜省-冷杉镇', 类别: '商贸', 节奏: '慢', 状态: '萌芽', 主题: '木料', 现状: '平缓', 上次推进日: day, 已显现: true },
    },
  });
  const earlyArchRes = renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-8日', '快'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-8日', '快')) });
  assert.match(earlyArchRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.match(earlyArchRes.update, /盘查已撤归于平静/);
  assert.doesNotMatch(earlyArchRes.update, /写入地标冷却/);

  const localAftermath7d = makeBaseState('复兴纪元488年-1月-8日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: '快', 状态: '余波', 主题: '钱袋案', 现状: '盘查已撤归于平静', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  const localAfterRes = renderWorldbook({ statData: localAftermath7d, chat: stayChat(localAftermath7d) });
  assert.match(localAfterRes.plot, /盘查已撤归于平静/);
  assert.doesNotMatch(localAfterRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);

  // 4) 分档总超期：快=21d 超期翻篇，慢=70d 外省躺平、90d 超期翻篇
  const staleSplitSd = makeBaseState('复兴纪元488年-1月-22日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: '快', 状态: '发展', 主题: '钱袋失窃', 现状: '街头查问', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '青风省-渡口镇', 类别: '商贸', 节奏: '中', 状态: '发展', 主题: '盐价上涨', 现状: '摊位限购', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
    },
  });
  const staleSplitRes = renderWorldbook({ statData: staleSplitSd, chat: stayChat(staleSplitSd) });
  assert.match(staleSplitRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);
  assert.doesNotMatch(staleSplitRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);
  assert.match(staleSplitRes.update, /钱袋失窃/);

  const slow70d = makeBaseState('复兴纪元488年-3月-11日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '银霜省-霜港镇', 类别: '异象', 节奏: '慢', 状态: '发展', 主题: '雾潮再起', 现状: '港口夜雾偏重', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.deepEqual(renderWorldbook({ statData: slow70d, chat: stayChat(slow70d) }), { plot: '', update: '' });

  const slow90d = makeBaseState('复兴纪元488年-4月-1日', '红丘省-红叶镇', slow70d.事件.事件助手);
  assert.match(renderWorldbook({ statData: slow90d, chat: stayChat(slow90d) }).update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_01"/);

  // 5) 同省按超期倍率排序（中 5d/3=1.67 > 慢 8d/6=1.33）；纯提地标名不阻断当地续写；池压与超期边界精确
  const ratioNonForceSd = makeBaseState('复兴纪元488年-1月-9日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-黑松谷', 类别: '异象', 节奏: '慢', 状态: '萌芽', 主题: '雾潮暗涌', 现状: '山谷平静', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 状态: '萌芽', 主题: '缺省节奏', 现状: '尚未变化', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const ratioNonForceRes = renderWorldbook({ statData: ratioNonForceSd, chat: stayChat(ratioNonForceSd) });
  assert.match(ratioNonForceRes.update, /`evt_02`.*`萌芽` → `发展`/);
  assert.doesNotMatch(ratioNonForceRes.update, /`evt_01`.*→/);

  const landmarkOnlyLocal = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.match(renderWorldbook({ statData: landmarkOnlyLocal, chat: stayChat(landmarkOnlyLocal, '在红叶镇旅店睡几天。') }).update, /本轮当地续写条件同步/);

  assert.equal(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-7日', '快'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-7日', '快')) }).update, '');
  assert.match(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-8日', '快'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-8日', '快')) }).update, /"op":"remove"/);
  assert.equal(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-15日', '中'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-15日', '中')) }).update, '');
  assert.match(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-16日', '中'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-16日', '中')) }).update, /"op":"remove"/);
  assert.equal(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-1月-30日', '慢'), chat: stayChat(makePressuredArch('复兴纪元488年-1月-30日', '慢')) }).update, '');
  assert.match(renderWorldbook({ statData: makePressuredArch('复兴纪元488年-2月-1日', '慢'), chat: stayChat(makePressuredArch('复兴纪元488年-2月-1日', '慢')) }).update, /"op":"remove"/);

  const boundaryStale = (day, tempo) => makeBaseState(day, '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: tempo, 状态: '萌芽', 主题: '边界案', 现状: '边界现状', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  assert.doesNotMatch(renderWorldbook({ statData: boundaryStale('复兴纪元488年-1月-21日', '快'), chat: stayChat(boundaryStale('复兴纪元488年-1月-21日', '快')) }).update, /"op":"remove"/);
  assert.match(renderWorldbook({ statData: boundaryStale('复兴纪元488年-1月-22日', '快'), chat: stayChat(boundaryStale('复兴纪元488年-1月-22日', '快')) }).update, /"op":"remove"/);
  assert.doesNotMatch(renderWorldbook({ statData: boundaryStale('复兴纪元488年-2月-30日', '中'), chat: stayChat(boundaryStale('复兴纪元488年-2月-30日', '中')) }).update, /"op":"remove"/);
  assert.match(renderWorldbook({ statData: boundaryStale('复兴纪元488年-3月-1日', '中'), chat: stayChat(boundaryStale('复兴纪元488年-3月-1日', '中')) }).update, /"op":"remove"/);
  assert.doesNotMatch(renderWorldbook({ statData: boundaryStale('复兴纪元488年-3月-30日', '慢'), chat: stayChat(boundaryStale('复兴纪元488年-3月-30日', '慢')) }).update, /"op":"remove"/);
  assert.match(renderWorldbook({ statData: boundaryStale('复兴纪元488年-4月-1日', '慢'), chat: stayChat(boundaryStale('复兴纪元488年-4月-1日', '慢')) }).update, /"op":"remove"/);
});

test('单城双槽与同城分类互斥：离地补槽排除已用类、重复类自动清理、退池防误删存活项与前台单城限显 1 条', () => {
  // 1) 离开已有 1 条「治安」事件的白石村：允许补建第 2 槽且模板剔除「治安」
  const prevOne = makeBaseState('复兴纪元488年-1月-3日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '钱袋失窃', 现状: '尚未察觉', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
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
  assert.match(leaveOneRes.update, /"类别":"<商贸\|日常\|势力\|异象>"/);

  // 1b) 缺「类别」存量条目：允许补建第 2 槽并保留主题提示防重，不输出空「」
  const prevUntagged = makeBaseState('复兴纪元488年-1月-3日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 状态: '萌芽', 主题: '老旧线头', 现状: '旧现状', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const curUntagged = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', prevUntagged.事件.事件助手);
  const untaggedRes = renderWorldbook({
    statData: curUntagged,
    chat: [
      makeFloorMsg({ isUser: false, mes: '离开白石村。', statData: prevUntagged }),
      makeFloorMsg({ isUser: true, mes: '去红叶镇。' }),
      makeFloorMsg({ isUser: false, mes: '抵达红叶镇。', statData: curUntagged }),
      makeFloorMsg({ isUser: true, mes: '逛逛。' }),
    ],
  });
  assert.match(untaggedRes.update, /该地标已有只读条目（禁止修改、重复建档或衍生续写）：老旧线头/);
  assert.match(untaggedRes.update, /属于与已有条目不同的类别/);
  assert.doesNotMatch(untaggedRes.update, /「」/);

  // 1c) 上一地标正值本轮余波结案写冷却：绝不立刻在同一轮再补建新槽
  const prevClosing = makeBaseState('复兴纪元488年-1月-3日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: '快', 状态: '余波', 主题: '旧案', 现状: '已平息', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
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

  // 1d) 刚离开地标当轮触发满池腾槽归档（满 6 槽且余波未显现满 7 天）：同轮拦截复抓，避免一边归档一边再建同类新案
  const prevEarlyArch = makeBaseState('复兴纪元488年-1月-8日', '红丘省-白石村', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 节奏: '快', 状态: '余波', 主题: '旧案', 现状: '已平息', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '青风省-渡口镇', 类别: '商贸', 节奏: '慢', 状态: '萌芽', 主题: '盐价', 现状: '微动', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_03: { 地标: '银霜省-霜港镇', 类别: '异象', 节奏: '慢', 状态: '萌芽', 主题: '雾潮', 现状: '微动', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_04: { 地标: '银霜省-雪松驿', 类别: '日常', 节奏: '慢', 状态: '萌芽', 主题: '修桥', 现状: '开工', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_05: { 地标: '青风省-南桥镇', 类别: '势力', 节奏: '慢', 状态: '萌芽', 主题: '换防', 现状: '驻扎', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
      evt_06: { 地标: '银霜省-冷杉镇', 类别: '商贸', 节奏: '慢', 状态: '萌芽', 主题: '木料', 现状: '平缓', 上次推进日: '复兴纪元488年-1月-8日', 已显现: true },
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
      evt_01: { 地标: '红丘省-黑石村', 类别: '治安', 状态: '余波', 主题: '红丘案', 现状: '红丘平息', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
      evt_02: { 地标: '银霜省-黑石村', 类别: '治安', 状态: '余波', 主题: '银霜案', 现状: '银霜平息', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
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
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 状态: '发展', 主题: '早先治安案', 现状: '查问中', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 类别: '治安', 状态: '萌芽', 主题: '重复治安案', 现状: '误建重复', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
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
      evt_02: { 地标: '红丘省-白石村', 类别: '治安', 状态: '萌芽', 主题: '后建', 现状: 'b', 已显现: true },
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 状态: '萌芽', 主题: '先建', 现状: 'a', 已显现: true },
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
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 状态: '余波', 主题: '将退池旧案', 现状: '早已平息', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 类别: '治安', 状态: '萌芽', 主题: '新治安线索', 现状: '刚发生', 上次推进日: '复兴纪元488年-1月-5日', 已显现: true },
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

  // 3) 前台同城 2 条未显现时单轮至多显现 1 条（余波优先于发展）；纯提地标名绝不把被限显的另一条目泄入被动同步
  const twoUnrevealed = makeBaseState('复兴纪元488年-1月-6日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '商贸', 状态: '发展', 主题: '货价上涨', 现状: '商街货少价高', 上次推进日: '复兴纪元488年-1月-1日', 已显现: false },
      evt_02: { 地标: '红丘省-红叶镇', 类别: '治安', 状态: '余波', 主题: '旧案收束', 现状: '城门盘查已撤销', 上次推进日: '复兴纪元488年-1月-4日', 已显现: false },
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
  assert.doesNotMatch(revealCapRes.update, /当地事件被动按需同步/);

  // 3b) 当地续写不被兄弟插件区域未对齐或群像离场到期顺延，满周期即直接正常放行
  const localUnblockedSd = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
    },
  });
  localUnblockedSd.事件.任务情报板 = { 版本: 1, 区域: '白石村', 待重扫: true };
  assert.match(
    renderWorldbook({
      statData: localUnblockedSd,
      chat: [makeFloorMsg({ isUser: false, mes: '城内日常。', statData: localUnblockedSd }), makeFloorMsg({ isUser: true, mes: '喝茶休息。' })],
    }).update,
    /本轮当地续写条件同步/,
  );

  // 4) 前台单轮至多 1 条动态：当地既有显现优先于另一条当地续写，且所有模板内联 JSON Patch 片段合法可 JSON.parse
  const localRevealVsUnfreeze = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇', {
    活跃: {
      evt_01: { 地标: '红丘省-红叶镇', 类别: '商贸', 状态: '发展', 主题: '货价上涨', 现状: '商街货少价高', 上次推进日: '复兴纪元488年-1月-4日', 已显现: false },
      evt_02: { 地标: '红丘省-红叶镇', 类别: '治安', 节奏: '快', 状态: '萌芽', 主题: '钱袋失窃', 现状: '暂无人察觉', 上次推进日: '复兴纪元488年-1月-2日', 已显现: true },
    },
  });
  const suppressRes = renderWorldbook({
    statData: localRevealVsUnfreeze,
    chat: [
      makeFloorMsg({ isUser: false, mes: '回镇上。', statData: localRevealVsUnfreeze }),
      makeFloorMsg({ isUser: true, mes: '逛街。' }),
    ],
  });
  assert.match(suppressRes.plot, /当地已有变化[\s\S]*商街货少价高/);
  assert.match(suppressRes.update, /现场显现条件同步/);
  assert.doesNotMatch(suppressRes.update, /本轮当地续写条件同步/);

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

  // 5) 驻留跳天轻扫与 dup 清理同轮严格互斥
  const stayDupPrev = makeBaseState('复兴纪元488年-1月-3日', '红丘省-红叶镇-广场');
  const stayDupSd = makeBaseState('复兴纪元488年-1月-5日', '红丘省-红叶镇-广场', {
    活跃: {
      evt_01: { 地标: '红丘省-白石村', 类别: '治安', 状态: '萌芽', 主题: '旧', 现状: 'a', 上次推进日: '复兴纪元488年-1月-1日', 已显现: true },
      evt_02: { 地标: '红丘省-白石村', 类别: '治安', 状态: '萌芽', 主题: '重', 现状: 'b', 上次推进日: '复兴纪元488年-1月-4日', 已显现: true },
    },
  });
  const stayDupChat = [
    makeFloorMsg({ isUser: false, mes: '前两天在广场。', statData: stayDupPrev }),
    makeFloorMsg({ isUser: true, mes: '睡两天。' }),
    makeFloorMsg({ isUser: false, mes: '两天后醒来。', statData: stayDupSd }),
    makeFloorMsg({ isUser: true, mes: '出门。' }),
  ];
  const stayDupRes = renderWorldbook({ statData: stayDupSd, chat: stayDupChat });
  assert.match(stayDupRes.update, /"op":"remove","path":"\/事件\/事件助手\/活跃\/evt_02"/);
  assert.doesNotMatch(stayDupRes.update, /驻留跳天线索检视/);
});
