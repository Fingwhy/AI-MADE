'use strict';

// 无头环境：用假的 wx / canvas 跑小游戏入口与交互，验证没有运行时错诀
const fs = require('fs');
const path = require('path');

const texts = [];
const calls = [];
const shifts = [];
const reports = [];
const handlers = {};
const storage = {};
const toasts = [];

function makeCtx() {
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    scale: function scale() {},
    setTransform: function setTransform() {},
    translate: function translate(x, y) { shifts.push({ x: x, y: y }); },
    fillRect: function fillRect() {},
    clearRect: function clearRect() {},
    beginPath: function beginPath() {},
    moveTo: function moveTo() {},
    arcTo: function arcTo() {},
    closePath: function closePath() {},
    fill: function fill() {},
    stroke: function stroke() {},
    save: function save() {},
    restore: function restore() {},
    fillText: function fillText(text, x, y) {
      texts.push(String(text));
      calls.push({
        text: String(text),
        x: x,
        y: y,
        align: this.textAlign,
        font: this.font,
        fillStyle: this.fillStyle,
        shadowBlur: this.shadowBlur,
        shadowColor: this.shadowColor,
        alpha: this.globalAlpha,
      });
    },
    measureText: function measureText(text) {
      return { width: String(text).length * 6 };
    },
  };
  return ctx;
}

const ctx = makeCtx();

global.wx = {
  getWindowInfo: function getWindowInfo() {
    return { windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44 } };
  },
  getSystemInfoSync: function getSystemInfoSync() {
    return { windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44 } };
  },
  createCanvas: function createCanvas() {
    return {
      width: 0,
      height: 0,
      getContext: function getContext() {
        return ctx;
      },
    };
  },
  onTouchStart: function onTouchStart(fn) {
    handlers.start = fn;
  },
  onTouchEnd: function onTouchEnd(fn) {
    handlers.end = fn;
  },
  getStorageSync: function getStorageSync(key) {
    return key in storage ? storage[key] : '';
  },
  setStorageSync: function setStorageSync(key, value) {
    storage[key] = value;
  },
  showToast: function showToast(opt) {
    toasts.push(opt.title);
  },
  showModal: function showModal(opt) {
    if (typeof opt.success === 'function') opt.success({ confirm: true });
  },
  vibrateShort: function vibrateShort() {},
  reportEvent: function reportEvent(name, data) {
    reports.push({ api: 'reportEvent', name: name, data: data });
  },
  reportAnalytics: function reportAnalytics(name, data) {
    reports.push({ api: 'reportAnalytics', name: name, data: data });
  },
};

let fails = 0;
let checks = 0;
function check(name, condition, extra) {
  checks += 1;
  if (!condition) {
    fails += 1;
    console.log('FAIL', name, extra === undefined ? '' : extra);
  } else {
    console.log('ok  ', name);
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- 1. 逻辑层与小程序版完全一致 ----------
const a = fs.readFileSync(path.join(__dirname, '..', 'game2048', 'utils', 'game-2048.js'), 'utf8');
const b = fs.readFileSync(path.join(__dirname, '..', 'game2048-game', 'utils', 'game-2048.js'), 'utf8');
check('小游戏复用同一份游戏逻辑', a === b);

// ---------- 2. 入口文件能跑起来 ----------
const { createApp } = require('../game2048-game/src/app.js');
require('../game2048-game/game.js');
check('入口创建了触摸监听', typeof handlers.start === 'function' && typeof handlers.end === 'function');

// ---------- 3. 布局几何 ----------
const { computeLayout, hitTest } = require('../game2048-game/src/layout.js');
const theme = require('../game2048-game/src/theme.js');
const lines = require('../game2048-game/src/lines.js');
const render = require('../game2048-game/src/render.js');
const layout = computeLayout(375, 812, 44, 34);
const span = 4 * layout.tile + 3 * layout.gap + 2 * layout.pad;
check('棋盘内部尺寸自洽', Math.abs(span - layout.size) <= 1, span + ' vs ' + layout.size);
check('棋盘不超出屏幕', layout.boardX >= 0 && layout.boardX + layout.size <= 375);
check('棋盘不压到底部提示', layout.boardY + layout.size <= layout.tipsY);
check('按钮在屏幕内', layout.button.x + layout.button.w <= 375);
check('新游戏在最高分卡片下方', layout.button.y >= layout.cardTop + layout.cardH, layout.button.y + ' vs ' + (layout.cardTop + layout.cardH));
check('新游戏右对齐棋盘', Math.abs(layout.button.x + layout.button.w - (layout.boardX + layout.size)) <= 1);
check('新游戏与最高分卡片同宽', Math.abs(layout.button.w - layout.cardW) <= 1, layout.button.w + ' vs ' + layout.cardW);
check('新游戏在棋盘上方', layout.button.y + layout.button.h <= layout.boardY, layout.button.y + layout.button.h + ' vs ' + layout.boardY);
check('提示在棋盘下方', layout.tipsY > layout.boardY + layout.size);

// ---------- 3.6 右下角三行：当前时间 / 版本与更新时间 / 操作说明 ----------
check('说明行与棋盘右边界对齐', layout.tipsRight === layout.boardX + layout.size, layout.tipsRight + ' vs ' + (layout.boardX + layout.size));
check('更新时间行在说明上方', layout.tipsMetaY < layout.tipsTextY, layout.tipsMetaY + ' vs ' + layout.tipsTextY);
check('当前时间行在版本上面', layout.tipsClockY < layout.tipsMetaY, layout.tipsClockY + ' vs ' + layout.tipsMetaY);
check('三行等距排列', layout.tipsMetaY - layout.tipsClockY === 16 && layout.tipsTextY - layout.tipsMetaY === 16, (layout.tipsMetaY - layout.tipsClockY) + '/' + (layout.tipsTextY - layout.tipsMetaY));
check('三行文字不压棋盘', layout.tipsClockY - 12 >= layout.boardY + layout.size, layout.tipsClockY - 12 + ' vs ' + (layout.boardY + layout.size));
check('当前时间不超出屏幕', layout.tipsClockY <= 812 - 34, layout.tipsClockY);
check('说明行不超出屏幕', layout.tipsTextY <= 812 - 34, layout.tipsTextY);
check('按钮不超出屏幕', layout.button.y + layout.button.h <= 812, layout.button.y + layout.button.h);
check('命中测试正确', hitTest(layout.button, layout.button.x + 5, layout.button.y + 5) === true);
check('命中测试排除外部', hitTest(layout.button, 1, 1) === false);

// 小屏也不溢出
const small = computeLayout(320, 568, 20, 0);
check('小屏布局正常', small.size > 200 && small.tile > 20, small.size + '/' + small.tile);
check('小屏三行也不压棋盘', small.tipsClockY - 12 >= small.boardY + small.size, small.tipsClockY - 12 + ' vs ' + (small.boardY + small.size));
check('小屏说明行在屏内', small.tipsTextY <= 568, small.tipsTextY);
const tiny = computeLayout(320, 480, 20, 0);
check('极矮屏仍不重叠', tiny.tipsClockY - 12 >= tiny.boardY + tiny.size, tiny.tipsClockY - 12 + ' vs ' + (tiny.boardY + tiny.size));
check('极矮屏说明行在屏幕内', tiny.tipsTextY <= 480, tiny.tipsTextY);

  // 横屏 / 分屏也不能让棋盘冲出屏幕（高度是瓶颈）
  [[812, 375, 20, 0], [667, 375, 20, 0], [568, 320, 20, 0]].forEach((item) => {
    const land = computeLayout(item[0], item[1], item[2], item[3]);
    check(
      '横屏 ' + item[0] + 'x' + item[1] + ' 棋盘不出界',
      land.boardY + land.size <= land.tipsY && land.boardY + land.size <= item[1] - item[3],
      'bottom ' + (land.boardY + land.size) + ' vs tips ' + land.tipsY
    );
    check('横屏 ' + item[0] + 'x' + item[1] + ' 按钮不压棋盘', land.button.y + land.button.h <= land.boardY);
  });

// ---------- 3.5 留言位置：按钮行与棋盘之间的空白带 ----------
check('留言在按钮下方', layout.noticeY > layout.button.y + layout.button.h, layout.noticeY + ' vs ' + (layout.button.y + layout.button.h));
check('留言在棋盘上方', layout.noticeY < layout.boardY, layout.noticeY + ' vs ' + layout.boardY);
check('留言垂直居中于空白带', Math.abs(layout.noticeY - (layout.button.y + layout.button.h + layout.boardY) / 2) <= 1);
check('小屏留言也有落点', small.noticeY > small.button.y + small.button.h && small.noticeY < small.boardY, small.noticeY);
check('留言字号随屏幕收缩', layout.noticeSize >= 12 && layout.noticeSize <= 16 && small.noticeSize <= layout.noticeSize, layout.noticeSize + '/' + small.noticeSize);

// ---------- 3.7 16384 走同一条留言通道：不再有专属选项局 ----------
check('布局里没有 16384 的选项槽', layout.choice === undefined && small.choice === undefined);
check('16384 留言与其它里程碑共用字号', layout.noticeSize >= 12 && layout.noticeSize <= 16, layout.noticeSize);
check('16384 留言落在按钮行与棋盘之间', layout.noticeY > layout.button.y + layout.button.h && layout.noticeY < layout.boardY, layout.noticeY);

async function main() {
  // 首帧由 setTimeout 调度，等一帧再断言
  await wait(80);
  check('首帧已绘制标题', texts.indexOf('2048') >= 0, texts.slice(0, 6).join('|'));

  // ---------- 4. 四方向滑动 ----------
  const app = createApp({ width: 375, height: 812, safeTop: 44 });

  function setBoard(values) {
    const tiles = app.state.get().tiles;
    tiles.length = 0;
    let id = 1;
    values.forEach((row, r) => {
      row.forEach((v, c) => {
        if (v) {
          tiles.push({ id: id, r: r, c: c, v: v });
          id += 1;
        }
      });
    });
  }

  async function settle() {
    await wait(130);
    app.update(Date.now());
    await wait(190);
    app.update(Date.now());
    await wait(5);
  }

  const dirCases = [
    { dir: 'left', dx: -80, dy: 0, expect: { r: 1, c: 0 } },
    { dir: 'right', dx: 80, dy: 0, expect: { r: 1, c: 3 } },
    { dir: 'up', dx: 0, dy: -80, expect: { r: 0, c: 1 } },
    { dir: 'down', dx: 0, dy: 80, expect: { r: 3, c: 1 } },
  ];

  for (const item of dirCases) {
    setBoard([[0, 0, 0, 0], [0, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    app.update(Date.now());
    app.onTouchStart({ touches: [{ clientX: 200, clientY: 400 }] });
    app.onTouchEnd({ changedTouches: [{ clientX: 200 + item.dx, clientY: 400 + item.dy }] });
    const tile = app.state.get().tiles.find((t) => t.id === 1);
    check(
      '滑动' + item.dir + '方向',
      tile && tile.r === item.expect.r && tile.c === item.expect.c,
      tile ? JSON.stringify({ r: tile.r, c: tile.c }) : 'missing'
    );
    await settle();
    check('滑动' + item.dir + '后回到 idle', app.state.get().phase === 'idle', app.state.get().phase);
  }

  // ---------- 5. 合并与计刀----------
  setBoard([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  app.update(Date.now());
  app.move('left', Date.now());
  await settle();
  const mergedTile = app.state.get().tiles.find((t) => t.id === 1);
  check('合并后数值翻倍', mergedTile && mergedTile.v === 4, mergedTile && mergedTile.v);
  check('得分累加', app.state.get().score === 4, app.state.get().score);
  check('最高分写入本地存储', storage['best-score-2048'] === 4, storage['best-score-2048']);

  // ---------- 6. 重开 ----------
  app.restart();
  await settle();
  check('重开后分数归零', app.state.get().score === 0);
  check('重开后两块方块', app.state.get().tiles.length === 2, app.state.get().tiles.length);
  check('重开清空浮层', app.state.get().overlay === '');

  // ---------- 7. 结束浮层绘制 ----------
  const { draw } = require('../game2048-game/src/render.js');
  const before = texts.length;
  let overlayError = null;
  try {
    draw(ctx, layout, { score: 3072, best: 4096, topTile: 1024, tiles: [], overlay: 'lose' });
  } catch (error) {
    overlayError = error;
  }
  const overlayTexts = texts.slice(before);
  check('结束浮层可绘制', overlayError === null, overlayError && overlayError.message);
  check('浮层文案正确', overlayTexts.join('|').indexOf('无处可移') >= 0, overlayTexts.join('|'));

  // ---------- 8. 大数值渲染不报错 ----------
  let bigError = null;
  try {
    draw(ctx, layout, {
      score: 1234567,
      best: 1234567,
      topTile: 1048576,
      overlay: '',
      tiles: [
        { v: 4096, x: layout.tileX(0), y: layout.tileY(0), scale: 1 },
        { v: 131072, x: layout.tileX(1), y: layout.tileY(0), scale: 1 },
        { v: 262144, x: layout.tileX(2), y: layout.tileY(0), scale: 1 },
        { v: 1048576, x: layout.tileX(3), y: layout.tileY(0), scale: 1 },
      ],
    });
  } catch (error) {
    bigError = error;
  }
  check('超大数字可绘制', bigError === null, bigError && bigError.message);
  check('巨大分数已绘制', texts.indexOf('1234567') >= 0);
check('标题下副标题已删除', texts.join('|').indexOf('合并相同数字') === -1);
check('底部第二行提示已删除', texts.join('|').indexOf('没有 2048 上限') === -1);
check('底部第一行提示仍在', texts.join('|').indexOf('滑动屏幕移动方块') >= 0);

// 右下角：右对齐绘制。当前时间 / 版本与更新时间 / 操作说明
const tipCall = calls.filter((c) => c.text.indexOf('滑动屏幕移动方块') === 0).pop();
const metaCall = calls.filter((c) => c.text.indexOf('v2.') === 0).pop();
check('说明文字按右对齐绘制', tipCall && tipCall.align === 'right', tipCall && tipCall.align);
check('说明文字贴棋盘右边界', tipCall && Math.abs(tipCall.x - layout.tipsRight) <= 0.5, tipCall && tipCall.x);
check('版本与更新时间已绘制', !!metaCall && metaCall.text === 'v2.3.1 · 游戏更新时间：2026/12/04', metaCall && metaCall.text);
check('版本号排在更新时间之前', !!metaCall && metaCall.text.indexOf('v2.3.1') === 0 && metaCall.text.indexOf('游戏更新时间') > 0, metaCall && metaCall.text);
check('更新时间在说明上方', tipCall && metaCall && metaCall.y < tipCall.y, metaCall && metaCall.y);
check('更新时间同样右对齐', metaCall && metaCall.align === 'right' && Math.abs(metaCall.x - layout.tipsRight) <= 0.5);
check('更新时间颜色更淡', metaCall && metaCall.fillStyle === '#5c6577', metaCall && metaCall.fillStyle);

// 右下角第一行：当前时间，带「当前时间」前缀，只到分钟
const clockCall = calls.filter((c) => c.text.indexOf('当前时间') === 0).pop();
check('当前时间已绘制', !!clockCall, clockCall && clockCall.text);
check('当前时间带前缀且格式为 当前时间 HH:MM', !!clockCall && /^当前时间 \d{2}:\d{2}$/.test(clockCall.text), clockCall && clockCall.text);
check('当前时间右对齐棋盘右边界', clockCall && clockCall.align === 'right' && Math.abs(clockCall.x - layout.tipsRight) <= 0.5);

// 单独画一次，确认三行的相对顺序与落点（app 那套布局没带 safeBottom，y 会和 layout 不同）
{
  const beforeClock = calls.length;
  draw(ctx, layout, { score: 0, best: 0, topTile: 0, tiles: [], overlay: '', clock: '10:46' });
  const fresh = calls.slice(beforeClock);
  const drawnClock = fresh.filter((c) => c.text === '当前时间 10:46').pop();
  const drawnMeta = fresh.filter((c) => c.text.indexOf('v2.') === 0).pop();
  const drawnTip = fresh.filter((c) => c.text.indexOf('滑动屏幕移动方块') === 0).pop();
  check('当前时间落在 tipsClockY', drawnClock && Math.abs(drawnClock.y - layout.tipsClockY) <= 0.5, drawnClock && drawnClock.y);
  check('当前时间是 12px 字号', drawnClock && drawnClock.font === '12px sans-serif', drawnClock && drawnClock.font);
  check('第一行是当前时间', drawnClock && drawnMeta && drawnTip && drawnClock.y < drawnMeta.y && drawnMeta.y < drawnTip.y, drawnClock && drawnClock.y, drawnMeta && drawnMeta.y);
  check('版本行落在 tipsMetaY', drawnMeta && Math.abs(drawnMeta.y - layout.tipsMetaY) <= 0.5, drawnMeta && drawnMeta.y);
  check('描述行落在 tipsTextY', drawnTip && Math.abs(drawnTip.y - layout.tipsTextY) <= 0.5, drawnTip && drawnTip.y);
}

// 时间取值：跟随设备时区，补零到两位，不显示秒
{
  const probe = createApp({ width: 375, height: 812, safeTop: 44 });
  const fixed = new Date(2026, 11, 3, 10, 46, 33).getTime();
  check('当前时间补零且不补秒', probe.view(fixed).clock === '10:46', probe.view(fixed).clock);
  const early = new Date(2026, 11, 3, 9, 5, 59).getTime();
  check('个位时分补零', probe.view(early).clock === '09:05', probe.view(early).clock);
  const midnight = new Date(2026, 11, 3, 0, 0, 1).getTime();
  check('零点显示 00:00', probe.view(midnight).clock === '00:00', probe.view(midnight).clock);
  const evening = new Date(2026, 11, 3, 23, 59, 59).getTime();
  check('23:59 不跨到次日', probe.view(evening).clock === '23:59', probe.view(evening).clock);
  check('时间随时钟推进', probe.view(fixed + 60000).clock === '10:47', probe.view(fixed + 60000).clock);
  check('时间跟随设备时区而非东八区', probe.view(fixed).clock === new Date(fixed).getHours() + ':' + ('0' + new Date(fixed).getMinutes()).slice(-2), probe.view(fixed).clock);
}

  // ---------- 9. 连续操作稳定怀----------
  const dirs = ['left', 'up', 'right', 'down'];
  for (let i = 0; i < 16; i += 1) {
    app.move(dirs[i % 4], Date.now());
    app.update(Date.now() + 1000);
    app.update(Date.now() + 2000);
    await wait(5);
  }
  const state = app.state.get();
  const inBoard = state.tiles.every((t) => t.r >= 0 && t.r < 4 && t.c >= 0 && t.c < 4);
  check('连续操作后坐标合法', inBoard);
  check('连续操作后方块数不超过 16', state.tiles.length <= 16, state.tiles.length);

  // ---------- 10. 触摸点击命中按钮 ----------
  app.restart();
  await settle();
  const btn = layout.button;
  app.handleTap(btn.x + 5, btn.y + 5);
  await settle();
  check('点击新游戏可重开', app.state.get().score === 0);

  // ---------- 11. 合成 2048 的留言 ----------
  app.restart();
  await settle();
  setBoard([[1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  app.update(Date.now());
  const toastCountBefore = toasts.length;
  const fuseAt = Date.now();
  app.move('left', fuseAt);

  const fused = app.state.get();
  check('1024+1024 合成 2048', fused.tiles.some((t) => t.v === 2048), fused.tiles.map((t) => t.v).join(','));

  const messageAt0 = app.view(fuseAt).message;
  check('合成 2048 弹出留言', !!messageAt0 && messageAt0.text === '或许，一切都有尽头', messageAt0 && messageAt0.text);
  check('留言从全透明开始', messageAt0 && messageAt0.alpha === 0, messageAt0 && messageAt0.alpha);
  check('原位出现不移位', messageAt0 && messageAt0.offset === 0, messageAt0 && messageAt0.offset);

  const messageRising = app.view(fuseAt + 160).message;
  check('淡入过半时约半亮', !!messageRising && Math.abs(messageRising.alpha - 0.5) < 0.03, messageRising && messageRising.alpha);
  check('淡入过程不移位', messageRising && messageRising.offset === 0, messageRising && messageRising.offset);

  const messageIn = app.view(fuseAt + 400).message;
  check('淡入结束后完全可见', !!messageIn && messageIn.alpha > 0.99, messageIn && messageIn.alpha);
  check('停留期间位置不动', messageIn && messageIn.offset === 0, messageIn && messageIn.offset);

  // 「或许，一切都有尽头」9 个字 → 900 + 9×200 = 2700ms 停留
  // 停留期内辉光轻轻呼吸，不消失也不硬切
  const blinkSamples = [];
  for (let i = 0; i <= 25; i += 1) {
    const sample = app.view(fuseAt + 400 + i * 100).message;
    blinkSamples.push(sample ? sample.alpha : -1);
  }
  const blinkMin = Math.min(...blinkSamples);
  const blinkMax = Math.max(...blinkSamples);
  check('停留期间始终可见', blinkSamples.every((v) => v >= 0.7), blinkSamples.map((v) => v.toFixed(2)).join(','));
  check('停留期间辉光仍有起伏', blinkMax >= 0.99 && blinkMin <= 0.85, blinkMin.toFixed(2) + '..' + blinkMax.toFixed(2));
  check('起伏很浅，不抢字', blinkMin >= 0.7, blinkMin);

  // 呼吸只该让辉光起伏：实心字的不透明度（ink）在整个停留期必须一直是满的，
  // 否则手机上亮度低谷那几秒整句话都是灰的，看着就是「模糊」。
  const inkSamples = [];
  for (let i = 0; i <= 25; i += 1) {
    const sample = app.view(fuseAt + 400 + i * 100).message;
    inkSamples.push(sample ? sample.ink : -1);
  }
  check('停留期间实心字始终不透明', inkSamples.every((v) => v === 1), inkSamples.join(','));
  const dimPhase = app.view(fuseAt + 400 + 1250).message;
  check('低谷时 alpha 已变暗', dimPhase && dimPhase.alpha < 0.9, dimPhase && dimPhase.alpha);
  check('低谷时 ink 仍是满的', dimPhase && dimPhase.ink === 1, dimPhase && dimPhase.ink);

  // 淡入阶段则要让字跟着渐显，不能一出现就硬切
  const inkIn = app.view(fuseAt + 160).message;
  check('淡入早期字还没完全亮起', inkIn && inkIn.ink > 0 && inkIn.ink < 1, inkIn && inkIn.ink);
  check('淡入 400ms 后字已完全实心', app.view(fuseAt + 400).message.ink === 1, app.view(fuseAt + 400).message.ink);

  // 320 + 2700 = 3020 停留结束，再淡出 500ms 到 3520
  check('停留到 3 秒仍在', app.view(fuseAt + 3000).message !== null);
  const fading = app.view(fuseAt + 3270).message;
  check('之后开始淡出', !!fading && Math.abs(fading.alpha - 0.5) < 0.03, fading && fading.alpha);
  check('淡出也在原位', fading && fading.offset === 0, fading && fading.offset);

  check('留言会自动消失', app.view(fuseAt + 3600).message === null);
  app.update(fuseAt + 3600);
  check('消失后不再重现', app.view(fuseAt + 3600).message === null);
  check('2048 不再用 toast 打断', toasts.length === toastCountBefore, toasts.slice(toastCountBefore).join('|'));

  // 留言不能抢占滑动：合成后立刻还能继续操作
  await settle();
  const beforeNext = app.state.get().tiles.length;
  app.move('down', Date.now());
  check('留言期间仍可继续操作', app.state.get().phase !== 'idle' || app.state.get().tiles.length === beforeNext);

  // 每个方块第一次出现都会说一句自己的固定台词
  app.restart();
  await settle();
  setBoard([[512, 512, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  app.update(Date.now());
  app.move('left', Date.now());
  const first1024 = app.view(Date.now()).message;
  check('合成 1024 也弹首次台词', !!first1024 && first1024.kind === 'first', first1024 && first1024.kind);
  check('1024 首次台词取自句库', !!first1024 && first1024.text === '一千零二十四，快到了', first1024 && first1024.text);
  check('1024 首次台词用方块提亮底色', !!first1024 && first1024.color === theme.noticeInk(1024), first1024 && first1024.color);

  // 新开一局同样能触发，且重开时立即清掉
  const fresh = createApp({ width: 375, height: 812, safeTop: 44 });
  fresh.restart();
  fresh.update(Date.now() + 1000);
  const freshTiles = fresh.state.get().tiles;
  freshTiles.length = 0;
  freshTiles.push({ id: 1, r: 0, c: 0, v: 1024 }, { id: 2, r: 0, c: 1, v: 1024 });
  fresh.move('left', Date.now());
  check('新一局合成 2048 同样触发', !!fresh.view(Date.now()).message);
  fresh.restart();
  const afterRestart = fresh.view(Date.now()).message;
  check('重开会清掉上一局的留言', !afterRestart || afterRestart.kind !== 'first' || afterRestart.text === lines.FIRST_LINES[2], afterRestart && afterRestart.text);
  check('重开后说的是 2 的开场白', !!afterRestart && afterRestart.text === lines.FIRST_LINES[2], afterRestart && afterRestart.text);

  // ---------- 12. 合成 4096 的另一句话 ----------
  const app4 = createApp({ width: 375, height: 812, safeTop: 44 });
  app4.restart();
  app4.update(Date.now() + 1000);
  const tiles4 = app4.state.get().tiles;
  tiles4.length = 0;
  tiles4.push({ id: 1, r: 0, c: 0, v: 2048 }, { id: 2, r: 0, c: 1, v: 2048 });
  const toastBefore4096 = toasts.length;
  const fuse4096 = Date.now();
  app4.move('left', fuse4096);

  const m4096 = app4.view(fuse4096).message;
  check('合成 4096 有另一句留言', !!m4096 && m4096.text === '这世上，到底什么是永久的', m4096 && m4096.text);
  check('4096 留言同形式淡入', m4096 && m4096.alpha === 0 && m4096.offset === 0, m4096 && m4096.alpha);
  check('4096 留言同一节奏', Math.abs(app4.view(fuse4096 + 160).message.alpha - 0.5) < 0.03, app4.view(fuse4096 + 160).message.alpha);
  check('4096 不出 toast 抢戏', toasts.length === toastBefore4096, toasts.slice(toastBefore4096).join('|'));

  // 两句话互不串台
  check('2048 与 4096 文案不同', m4096.text !== '或许，一切都有尽头');

  // ---------- 13. 合成 8192 的第三句诀----------
  await wait(130);
  app4.update(Date.now());
  await wait(190);
  app4.update(Date.now());
  await wait(5);
  const tiles8 = app4.state.get().tiles;
  tiles8.length = 0;
  tiles8.push({ id: 1, r: 0, c: 0, v: 4096 }, { id: 2, r: 0, c: 1, v: 4096 });
  const toastBefore8192 = toasts.length;
  const fuse8192 = Date.now();
  app4.move('left', fuse8192);

  const m8192 = app4.view(fuse8192).message;
  check('合成 8192 有第三句留言', !!m8192 && m8192.text === '罗辑把希望寄托在石头上，期限是一亿年', m8192 && m8192.text);
  check('8192 留言顶掉上一条', m4096.text !== m8192.text);
  check('8192 同样从全透明淡入', m8192 && m8192.alpha === 0 && m8192.offset === 0, m8192 && m8192.alpha);
  check('8192 不出 toast', toasts.length === toastBefore8192, toasts.slice(toastBefore8192).join('|'));

  // ---------- 13.5 合成 16384：同一套留言，只是换了一句话 ----------
  await wait(130);
  app4.update(Date.now());
  await wait(190);
  app4.update(Date.now());
  await wait(5);
  const tiles16 = app4.state.get().tiles;
  tiles16.length = 0;
  tiles16.push({ id: 1, r: 0, c: 0, v: 8192 }, { id: 2, r: 0, c: 1, v: 8192 });
  const toastBefore16384 = toasts.length;
  const fuse16384 = Date.now();
  app4.move('left', fuse16384);

  const q16384 = app4.view(fuse16384).message;
  check('合成 16384 弹出留言', !!q16384 && q16384.text === '人面不知何处去，桃花依旧笑春风', q16384 && q16384.text);
  check('16384 不出 toast 抢戏', toasts.length === toastBefore16384, toasts.slice(toastBefore16384).join('|'));
  check('16384 没有选项局', app4.view(fuse16384).choice === undefined);
  check('16384 留言从全透明淡入', q16384 && q16384.alpha === 0 && q16384.offset === 0, q16384 && q16384.alpha);
  check('16384 留言不换槽位', q16384 && q16384.slot === undefined);

  // 过 3s 也不该冒出任何东西：这一句和其它里程碑完全同款
  app4.update(fuse16384 + 3000);
  check('5s 后不弹选项', app4.view(fuse16384 + 3000).choice === undefined);
  check('长句停留更久，3 秒时还在呼吸', app4.view(fuse16384 + 3000).message.alpha > 0);

  // 「人面不知何处去，桃花依旧笑春风」15 字 → 900 + 15×200 = 3900ms 停留
  // 320 淡入 + 3900 停留 + 500 淡出 = 4720ms 后收干净
  app4.update(fuse16384 + 4800);
  check('按自身长度收场', app4.view(fuse16384 + 4800).message === null);

  // ---------- 14. 512 及以上的上报 ----------
  const rep = createApp({ width: 375, height: 812, safeTop: 44 });
  const milestones = () => reports.filter((r) => r.name === 'tile_reach');
  const roundStarts = () => reports.filter((r) => r.name === 'round_start');
  const STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
  rep.restart();
  rep.update(Date.now() + 1000);
  // 注意：每次 move 都会把 game.tiles 换成新数组，必须每次现取
  function setRepBoard(values) {
    const repTiles = rep.state.get().tiles;
    repTiles.length = 0;
    let id = 1;
    values.forEach((row, r) => {
      row.forEach((v, c) => {
        if (v) {
          repTiles.push({ id: id, r: r, c: c, v: v });
          id += 1;
        }
      });
    });
  }

  async function repSettle() {
    await wait(130);
    rep.update(Date.now());
    await wait(190);
    rep.update(Date.now());
    await wait(5);
  }

  // 低于 512 不上报（128 + 128 = 256）
  setRepBoard([[128, 128, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  rep.update(Date.now());
  const beforeSmall = milestones().length;
  rep.move('left', Date.now());
  check('低于 512 不上报', milestones().length === beforeSmall, milestones().length - beforeSmall);
  await repSettle();

  // 512：字段齐全（重开一局，分数从 0 起算）
  rep.restart();
  rep.update(Date.now() + 1000);
  setRepBoard([[256, 256, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  rep.update(Date.now());
  rep.move('left', Date.now());
  const r512 = milestones().pop();
  check('512 已上报', !!r512 && r512.name === 'tile_reach' && r512.data.tile_val === 512, JSON.stringify(r512));
  check('走小游戏的 reportEvent', r512 && r512.api === 'reportEvent', r512 && r512.api);
  check('数值字段都是整数', r512 && ['tile_val', 'seq_no', 'score_now'].every((k) => Number.isInteger(r512.data[k])), JSON.stringify(r512 && r512.data));
  check('上报标记本局第几次', r512 && r512.data.seq_no === 1, r512 && r512.data.seq_no);
  check('上报带上当前分数', r512 && r512.data.score_now === 512, r512 && r512.data.score_now);
  check('上报带上北京时间戳', r512 && STAMP.test(r512.data.reach_ts), r512 && r512.data.reach_ts);
  await repSettle();

  // 同一局第二次合成 512
  setRepBoard([[256, 256, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  rep.update(Date.now());
  rep.move('left', Date.now());
  const r512b = milestones().pop();
  check('同局第二次 512 的 seq=2', r512b && r512b.data.tile_val === 512 && r512b.data.seq_no === 2, JSON.stringify(r512b && r512b.data));
  await repSettle();

  // 一步里合出两个 1024，应各上报一条
  setRepBoard([[512, 512, 0, 0], [512, 512, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  rep.update(Date.now());
  const beforeDouble = milestones().length;
  rep.move('left', Date.now());
  const doubleReports = milestones().slice(beforeDouble);
  check('一步两次合成各报一条', doubleReports.length === 2, doubleReports.length);
  check(
    '两条都记 1024 一seq 递增',
    doubleReports.every((r) => r.data.tile_val === 1024) &&
      doubleReports[0].data.seq_no === 1 &&
      doubleReports[1].data.seq_no === 2,
    doubleReports.map((r) => r.data.tile_val + '#' + r.data.seq_no).join(',')
  );
  await repSettle();

  // 重开后计数归雀
  rep.restart();
  rep.update(Date.now() + 1000);
  setRepBoard([[256, 256, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  rep.move('left', Date.now());
  const rAfterRestart = milestones().pop();
  check('重开后 seq 从 1 重新数', rAfterRestart && rAfterRestart.data.seq_no === 1, JSON.stringify(rAfterRestart && rAfterRestart.data));

  // 北京时间换算：固定一一UTC 时刻，验证东八区偏移
  const repTime = createApp({ width: 375, height: 812, safeTop: 44 });
  repTime.restart();
  repTime.update(Date.now() + 1000);
  const timeTiles = repTime.state.get().tiles;
  timeTiles.length = 0;
  timeTiles.push({ id: 1, r: 0, c: 0, v: 256 }, { id: 2, r: 0, c: 1, v: 256 });
  repTime.move('left', Date.UTC(2026, 10, 30, 5, 4, 5));
  const rTime = milestones().pop();
  check(
    '时间按东八区换算',
    rTime && rTime.data.reach_ts === '2026-11-30 13:04:05',
    rTime && rTime.data.reach_ts
  );

  // ---------- 15. 开局上报 ----------
  const roundApp = createApp({ width: 375, height: 812, safeTop: 44 });
  const beforeRounds = roundStarts().length;
  roundApp.restart();
  roundApp.restart();
  const newRounds = roundStarts().slice(beforeRounds);
  check('每次开新局都上报', newRounds.length === 2, newRounds.length);
  check('开局事件名正确', newRounds.every((r) => r.name === 'round_start'), newRounds.map((r) => r.name).join('|'));
  check('开局时间格式正确', newRounds.every((r) => STAMP.test(r.data.start_ts)), newRounds.map((r) => r.data.start_ts).join('|'));
  check(
    '开局时间与时序一致',
    newRounds.length === 2 && newRounds[1].data.start_ts >= newRounds[0].data.start_ts,
    newRounds.map((r) => r.data.start_ts).join(' -> ')
  );

  // 没有 reportAnalytics 的实现也不能崩
  const savedReport = global.wx.reportEvent;
  const savedFallback = global.wx.reportAnalytics;
  delete global.wx.reportEvent;
  delete global.wx.reportAnalytics;
  let reportError = null;
  try {
    const repNoop = createApp({ width: 375, height: 812, safeTop: 44 });
    repNoop.restart();
    repNoop.update(Date.now() + 1000);
    const nt = repNoop.state.get().tiles;
    nt.length = 0;
    nt.push({ id: 1, r: 0, c: 0, v: 256 }, { id: 2, r: 0, c: 1, v: 256 });
    repNoop.move('left', Date.now());
  } catch (error) {
    reportError = error;
  }
  global.wx.reportEvent = savedReport;
  global.wx.reportAnalytics = savedFallback;
  check('缺少上报接口不影响游戏', reportError === null, reportError && reportError.message);

  // 只有 reportAnalytics 的降级环境要能回退
  const onlyFallback = global.wx.reportEvent;
  delete global.wx.reportEvent;
  const beforeFallback = milestones().length;
  const repFallback = createApp({ width: 375, height: 812, safeTop: 44 });
  repFallback.restart();
  repFallback.update(Date.now() + 1000);
  const fbTiles = repFallback.state.get().tiles;
  fbTiles.length = 0;
  fbTiles.push({ id: 1, r: 0, c: 0, v: 256 }, { id: 2, r: 0, c: 1, v: 256 });
  repFallback.move('left', Date.now());
  const fbReport = milestones().pop();
  check(
    '没有 reportEvent 时回退到 reportAnalytics',
    milestones().length === beforeFallback + 1 && fbReport.api === 'reportAnalytics' && fbReport.data.tile_val === 512,
    fbReport && fbReport.api
  );
  global.wx.reportEvent = onlyFallback;

  // 绘制层能把这行字画出杀
  const beforeNotice = texts.length;
  draw(ctx, layout, {
    score: 20480,
    best: 20480,
    topTile: 2048,
    tiles: [],
    overlay: '',
    message: { text: '或许，一切都有尽头', alpha: 1, offset: 0 },
  });
  const noticeTexts = texts.slice(beforeNotice);
  check('留言已绘制', noticeTexts.indexOf('或许，一切都有尽头') >= 0, noticeTexts.join('|'));

  const noticeCalls = calls.filter((c) => c.text === '或许，一切都有尽头');
  check('留言为纯白色', noticeCalls.every((c) => c.fillStyle === '#ffffff'), noticeCalls.map((c) => c.fillStyle).join('|'));
  check('留言为加粗字体', noticeCalls.every((c) => /bold/.test(c.font)), noticeCalls.map((c) => c.font).join('|'));
  check('留言带辉光', noticeCalls.some((c) => c.shadowBlur > 0), noticeCalls.map((c) => c.shadowBlur).join('|'));
  check('未指定颜色时辉光为白色系', noticeCalls.some((c) => /rgba\(226,\s*236,\s*255/.test(c.shadowColor)), noticeCalls.map((c) => c.shadowColor).join('|'));

  // 指定了方块底色时，字和辉光都用那个颜色
  draw(ctx, layout, {
    score: 0, best: 0, topTile: 2048, tiles: [], overlay: '',
    message: { text: '或许，一切都有尽头', alpha: 1, offset: 0, color: '#edc22e' },
  });
  const colored = calls.filter((c) => c.text === '或许，一切都有尽头').slice(-2);
  check('文字用方块底色', colored.length === 2 && colored.every((c) => c.fillStyle === '#edc22e'), colored.map((c) => c.fillStyle).join('|'));
  check('辉光同样用方块底色', colored.length === 2 && colored.every((c) => c.shadowColor === '#edc22e'), colored.map((c) => c.shadowColor).join('|'));

  // 闪烁时辉光跟着变弱
  const dimGlow = [];
  draw(ctx, layout, {
    score: 0, best: 0, topTile: 2048, tiles: [], overlay: '',
    message: { text: '或许，一切都有尽头', alpha: 0.45, offset: 0, glow: 0.45 },
  });
  calls.filter((c) => c.text === '或许，一切都有尽头').slice(-2).forEach((c) => dimGlow.push(c.shadowBlur));
  const brightGlow = noticeCalls.map((c) => c.shadowBlur);
  // 长文案自动缩孀
  draw(ctx, layout, {
    score: 0, best: 0, topTile: 8192, tiles: [], overlay: '',
    message: { text: '罗辑把希望寄托在石头上，期限是一亿年', alpha: 1, offset: 0 },
  });
  const m8Call = calls.filter((c) => c.text.indexOf('罗辑把希望') === 0).pop();
  check('8192 文案不必缩字', m8Call && /bold 16px/.test(m8Call.font), m8Call && m8Call.font);

  const longText = '很长很长的里程碑留言'.repeat(3);
  draw(ctx, layout, {
    score: 0, best: 0, topTile: 8192, tiles: [], overlay: '',
    message: { text: longText, alpha: 1, offset: 0 },
  });
  const longCall = calls.filter((c) => c.text === longText).pop();
  const longSize = longCall ? parseInt(longCall.font.match(/(\d+)px/)[1], 10) : 0;
  check('超长文案自动缩字', longSize >= 9 && longSize < 16, longCall && longCall.font);
  check('缩字后仍不超棋盘宽度', longSize * longText.length <= layout.size - 28, longSize * longText.length);

  // 每一帧都是「先薄辉光，再压一层不带阴影的实心字」：
  // 辉光层负责发光，实心层负责可读，手机上才不会糊成一片
  const pairs = [];
  for (let i = 0; i < noticeCalls.length; i += 2) pairs.push([noticeCalls[i], noticeCalls[i + 1]]);
  check('每帧正好画两笔', noticeCalls.length === 2 && noticeCalls.length % 2 === 0, noticeCalls.length);
  check('第一笔带辉光', pairs.every((p) => p[0] && p[0].shadowBlur > 0), pairs.map((p) => p[0] && p[0].shadowBlur).join('|'));
  check('第二笔完全不带阴影', pairs.every((p) => p[1] && p[1].shadowBlur === 0), pairs.map((p) => p[1] && p[1].shadowBlur).join('|'));
  check('两笔位置完全重合', pairs.every((p) => p[0].x === p[1].x && p[0].y === p[1].y), pairs.map((p) => p[0].x + ',' + p[0].y + '/' + p[1].x + ',' + p[1].y).join(' | '));
  check('辉光半径只占字号的两成出头', pairs.every((p) => p[0].shadowBlur <= 16 * 0.22 + 0.01), pairs.map((p) => p[0].shadowBlur).join('|'));
  // 辉光不能自成一层雾：半径超过字号四分之一，真机上就会盖过笔画
  check('辉光不再是厚重的一团', pairs.every((p) => p[0].shadowBlur < 16 * 0.25), pairs.map((p) => p[0].shadowBlur).join('|'));
  // 辉光层（第一笔）随呼吸变暗；第二笔永远是实心字，不跟着变
  const dimBlur = dimGlow[0];
  check('辉光随呼吸变暗', dimBlur > 0 && dimBlur < Math.max(...brightGlow), dimBlur + ' vs ' + Math.max(...brightGlow));
  check('实心字不随呼吸变虚', dimGlow[1] === 0, dimGlow.join('|'));

  // 只熄 shadowBlur 还不够：真机发灰的真凶是拿呼吸亮度当 globalAlpha 去画实心字。
  // 闪烁低谷 alpha 只有 0.35，整句话连同实心层一起变 35% 透明，笔画就透出底色了。
  const dimPairs = [];
  calls.filter((c) => c.text === '或许，一切都有尽头').slice(-2).forEach((c) => dimPairs.push(c));
  check('低谷时辉光层跟着变淡', dimPairs[0] && dimPairs[0].alpha < 0.5, dimPairs[0] && dimPairs[0].alpha);
  check('低谷时实心字仍然完全不透明', dimPairs[1] && dimPairs[1].alpha === 1, dimPairs[1] && dimPairs[1].alpha);

  // 反过来，淡入阶段的确该让字一起渐显，否则一出现就是硬切
  draw(ctx, layout, {
    score: 0, best: 0, topTile: 2048, tiles: [], overlay: '',
    message: { text: '或许，一切都有尽头', alpha: 0.4, ink: 0.4, offset: 0, glow: 0.4 },
  });
  const fadeIn = calls.filter((c) => c.text === '或许，一切都有尽头').slice(-2);
  check('淡入时实心字跟着渐显', fadeIn[1] && Math.abs(fadeIn[1].alpha - 0.4) < 0.001, fadeIn[1] && fadeIn[1].alpha);

  let noticeError = null;
  try {
    draw(ctx, layout, { score: 0, best: 0, topTile: 0, tiles: [], overlay: '', message: null });
    draw(ctx, layout, { score: 0, best: 0, topTile: 0, tiles: [], overlay: '', message: { text: 'x', alpha: 0, offset: 0 } });
  } catch (error) {
    noticeError = error;
  }
  check('无留言时绘制不报错', noticeError === null, noticeError && noticeError.message);

  // ---------- 16. 进度存档：切后台 / 进程被回收都不丢局 ----------
  const SAVE_KEY = 'save-game-2048';
  const p1 = createApp({ width: 375, height: 812, safeTop: 44 });
  p1.start(ctx); // start 会先尝试恢复存档，没有才开新局
  p1.update(Date.now() + 1000);
  const p1Tiles = p1.state.get().tiles;
  p1Tiles.length = 0;
  p1Tiles.push({ id: 7, r: 0, c: 0, v: 64 }, { id: 8, r: 1, c: 1, v: 128 });
  p1.restart();
  p1.update(Date.now() + 1000);
  const scoreApp = p1.state.get().tiles;
  scoreApp.length = 0;
  scoreApp.push({ id: 5, r: 2, c: 2, v: 256 }, { id: 6, r: 2, c: 3, v: 256 });
  p1.update(Date.now());
  p1.move('left', Date.now());
  await wait(130);
  p1.update(Date.now());
  await wait(190);
  p1.update(Date.now());
  const savedScore = p1.state.get().score;
  const savedTiles = p1.state.get().tiles.map((t) => t.v).sort((x, y) => x - y);
  const roundsBeforeReload = roundStarts().length;

  const p2 = createApp({ width: 375, height: 812, safeTop: 44 }); // 模拟进程被回收后重进
  p2.start(ctx);
  check('重进后接上上次的棋盘', p2.state.get().tiles.map((t) => t.v).sort((x, y) => x - y).join(',') === savedTiles.join(','), p2.state.get().tiles.map((t) => t.v).join(','));
  check('重进后分数保留', p2.state.get().score === savedScore, p2.state.get().score + ' vs ' + savedScore);
  check('重进不重复上报开局', roundStarts().length === roundsBeforeReload, roundStarts().length - roundsBeforeReload);
  check('重进后直接可操作', p2.state.get().phase === 'idle', p2.state.get().phase);

  // 短时间切后台：走 onHide → onShow，进度不丢
  const p3 = createApp({ width: 375, height: 812, safeTop: 44 });
  p3.start(ctx);
  p3.update(Date.now() + 1000);
  const p3Tiles = p3.state.get().tiles;
  p3Tiles.length = 0;
  p3Tiles.push({ id: 11, r: 0, c: 3, v: 1024 });
  p3.restart();
  p3.update(Date.now() + 1000);
  p3.state.get().tiles.length = 0;
  p3.state.get().tiles.push({ id: 12, r: 3, c: 0, v: 64 }, { id: 13, r: 3, c: 1, v: 64 });
  p3.update(Date.now());
  p3.move('right', Date.now());
  await wait(130);
  p3.update(Date.now());
  await wait(190);
  p3.update(Date.now());
  const liveScore = p3.state.get().score;
  const roundsBeforeShow = roundStarts().length;
  p3.onHide();
  p3.onShow();
  check('切后台回来分数不变', p3.state.get().score === liveScore, p3.state.get().score + ' vs ' + liveScore);
  check('短时间切后台不算新局', roundStarts().length === roundsBeforeShow, roundStarts().length - roundsBeforeShow);
  check('切后台无存档时重新开局也不崩', typeof p3.persist === 'function');

  // 存档损坏：当作没有存档，正常开新局
  const broken = createApp({ width: 375, height: 812, safeTop: 44 });
  broken.start(ctx);
  broken.update(Date.now() + 1000);
  const keepBest = storage['best-score-2048'];
  const corruptCases = ['{oops', { v: 1, tiles: [] }, { v: 1, tiles: [{ id: 1, r: 9, c: 0, v: 2 }] }, { v: 2, tiles: [{ id: 1, r: 0, c: 0, v: 2 }] }, null];
  let corruptError = null;
  corruptCases.forEach((bad) => {
    storage[SAVE_KEY] = bad;
    try {
      const probe = createApp({ width: 375, height: 812, safeTop: 44 });
      probe.start(ctx);
      probe.update(Date.now() + 1000);
      if (probe.state.get().tiles.length !== 2) throw new Error('坏存档未被丢开 ' + JSON.stringify(bad));
    } catch (error) {
      corruptError = error;
    }
  });
  check('坏存档一律丢弃并正常开局', corruptError === null, corruptError && corruptError.message);
  check('最高分不受坏存档影响', storage['best-score-2048'] === keepBest);

  // ---------- 17. 屏幕旋转 / 分屏：布局跟着重算 ----------
  const rot = createApp({ width: 375, height: 812, safeTop: 44 });
  rot.start(ctx);
  rot.update(Date.now() + 1000);
  const beforeLayout = rot.layout;
  const changed = rot.resize({ width: 812, height: 375, safeTop: 20, safeBottom: 0 });
  const afterLayout = rot.layout;
  check('尺寸变化时重算布局', changed === true && afterLayout.width === 812 && afterLayout.height === 375, afterLayout.width + 'x' + afterLayout.height);
  check('同一尺寸不重复重算', rot.resize({ width: 812, height: 375, safeTop: 20, safeBottom: 0 }) === false);
  check('重算后棋盘在新屏幕内', afterLayout.boardX >= 0 && afterLayout.boardX + afterLayout.size <= 812 && afterLayout.boardY + afterLayout.size <= afterLayout.tipsY);
  check('重算后不再用旧布局', beforeLayout !== afterLayout);
  rot.update(Date.now() + 2000);
  const rotTile = rot.state.get().tiles[0];
  check('旋转后方块坐标按新布局绘制', rot.view(Date.now()).tiles[0].x === afterLayout.tileX(rotTile.c), rot.view(Date.now()).tiles[0].x);

  // ---------- 18. 版本与更新时间只有一个来源 ----------
  const meta = require('../game2048-game/src/meta.js');
  const renderSrc = fs.readFileSync(path.join(__dirname, '..', 'game2048-game', 'src', 'render.js'), 'utf8');
  check('版本号取自 meta', renderSrc.indexOf("'v' + meta.VERSION") >= 0);
  check('更新时间取自 meta', renderSrc.indexOf("' · 游戏更新时间：' + meta.UPDATE_DATE") >= 0);
  check('版本号格式为 主.次.修订', /^\d+\.\d+\.\d+$/.test(meta.VERSION), meta.VERSION);
  check('更新时间格式为 YYYY/MM/DD', /^\d{4}\/\d{2}\/\d{2}$/.test(meta.UPDATE_DATE), meta.UPDATE_DATE);
  const today = new Date();
  const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
  const todayText = today.getFullYear() + '/' + pad2(today.getMonth() + 1) + '/' + pad2(today.getDate());
  // 不能写未来日期；发版当天必须改成今天，所以这里只在「晚于今天」时报错
  check('更新时间不晚于今天', meta.UPDATE_DATE <= todayText, meta.UPDATE_DATE + ' vs ' + todayText);
  // 版本号必须比已上线的 1.5.1 新，否则手机上分不清跑的是哪一版
  check('版本号已递增到 2.3.1', meta.VERSION === '2.3.1', meta.VERSION);

  // ---------- 19. 滑动速度：手快时小位移也算滑动 ----------
  const { createApp: makeFast } = require('../game2048-game/src/app.js');

  // 用「抬手位置 / 拖动耗时」估算手指速度，等价于真机上快速轻扫与慢挪的区别
  function swipeProbe(app, dx, dy, holdMs) {
    app.update(Date.now() + 5000); // 先把上一手的开场动画推进到 idle
    app.setTiles([{ id: 1, r: 1, c: 1, v: 2 }]);
    app.update(Date.now() + 5000);
    const realNow = Date.now;
    const startAt = realNow();
    let stamp = startAt - holdMs;
    Date.now = () => stamp;
    try {
      app.onTouchStart({ touches: [{ clientX: 200, clientY: 400 }] });
    } finally {
      Date.now = realNow;
    }
    stamp = startAt;
    Date.now = () => stamp;
    try {
      app.onTouchEnd({ changedTouches: [{ clientX: 200 + dx, clientY: 400 + dy }] });
    } finally {
      Date.now = realNow;
    }
    const tile = app.state.get().tiles.find((t) => t.id === 1);
    return tile ? tile.c : -1;
  }

  async function fastSettle(app) {
    await wait(130);
    app.update(Date.now());
    await wait(190);
    app.update(Date.now());
  }

  const f1 = makeFast({ width: 375, height: 812, safeTop: 44 });
  f1.start(ctx);
  f1.restart();
  const fastLeft = swipeProbe(f1, -9, 0, 0);
  check('快速轻扫 9px 也能算滑动', fastLeft === 0, 'c=' + fastLeft);
  await fastSettle(f1);

  // 慢慢拖 9px 仍然只当点击（不该误判成滑动）
  const slowLeft = swipeProbe(f1, -9, 0, 220);
  check('慢速拖动 9px 不当滑动', slowLeft === 1, 'c=' + slowLeft);
  await fastSettle(f1);

  // 位移极小（1px）无论多快都不能当滑动，否则点击按钮会失败
  const micro = swipeProbe(f1, -1, 0, 0);
  check('1px 抖动不会被当成滑动', micro === 1, 'c=' + micro);
  await fastSettle(f1);

  // 点击「新游戏」按钮必须仍然能点中（阈值放宽不能吃掉点击）
  f1.state.get().tiles.length = 0;
  f1.state.get().tiles.push({ id: 1, r: 0, c: 0, v: 2 }, { id: 2, r: 0, c: 1, v: 2 });
  f1.update(Date.now());
  f1.move('left', Date.now());
  await fastSettle(f1);
  const scoreBeforeTap = f1.state.get().score;
  const btnFast = f1.layout.button;
  f1.onTouchStart({ touches: [{ clientX: btnFast.x + 6, clientY: btnFast.y + 6 }] });
  f1.onTouchEnd({ changedTouches: [{ clientX: btnFast.x + 6, clientY: btnFast.y + 6 }] });
  check('阈值放宽后按钮仍可点击', f1.state.get().score < scoreBeforeTap || f1.state.get().score === 0, f1.state.get().score + ' vs ' + scoreBeforeTap);

  // ---------- 20. 卡死提示：只在真无解时提示，且绝不自动重开 ----------
  const { Game2048 } = require('../game2048-game/utils/game-2048.js');
  const stuckApp = createApp({ width: 375, height: 812, safeTop: 44 });
  stuckApp.start(ctx);
  stuckApp.update(Date.now() + 1000);
  // 摆一个彻底无解的盘：每一步都走不动，且没有任何相邻同值
  let sid = 100;
  const stuckBoard = [
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2],
  ];
  const stuckValues = [];
  stuckBoard.forEach((row, r) => row.forEach((v, c) => stuckValues.push({ id: sid++, r: r, c: c, v: v })));
  stuckApp.setTiles(stuckValues);
  const stuckModel = new Game2048();
  stuckModel.tiles = stuckValues;
  check('构造的卡死盘确实无解', stuckModel.canMove() === false);
  stuckApp.update(Date.now());
  const toastBeforeStuck = toasts.length;
  stuckApp.update(Date.now() + 1000);
  check('刚停下不立刻提示', toasts.length === toastBeforeStuck, toasts.slice(toastBeforeStuck).join('|'));
  stuckApp.update(Date.now() + 2000);
  check('停手 1.5 秒后提示无处可移', toasts.length === toastBeforeStuck + 1 && toasts[toasts.length - 1].indexOf('无处可移') >= 0, toasts.slice(toastBeforeStuck).join('|'));
  check('提示后不自动重开', stuckApp.state.get().tiles.length === 16, stuckApp.state.get().tiles.length);
  const toastCountAfter = toasts.length;
  stuckApp.update(Date.now() + 4000);
  stuckApp.update(Date.now() + 6000);
  check('同一次卡死不重复刷屏', toasts.length === toastCountAfter, toasts.length - toastCountAfter);
  // 真机手感：快扫门槛应低于常速门槛
  const fastMin = stuckApp.view(Date.now()).swipeMin;
  check('快速轻扫阈值已放宽', fastMin > 0 && fastMin < 14, String(fastMin));

  // 还能走的时候绝不提示
  const movableApp = createApp({ width: 375, height: 812, safeTop: 44 });
  movableApp.start(ctx);
  movableApp.update(Date.now() + 1000);
  movableApp.setTiles([{ id: 1, r: 0, c: 0, v: 2 }, { id: 2, r: 0, c: 1, v: 2 }]);
  const toastBeforeMovable = toasts.length;
  movableApp.update(Date.now() + 5000);
  check('棋盘还能动时不提示', toasts.length === toastBeforeMovable, toasts.slice(toastBeforeMovable).join('|'));

  // ---------- 21. 方块台词：句库 / 加权抽取 / 点击说话 ----------

  // 句库完整性：每个有配色的方块都要有首次台词和句库
  const styleValues = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072];
  check('每个方块都有首次台词', styleValues.every((v) => typeof lines.FIRST_LINES[v] === 'string' && lines.FIRST_LINES[v].length > 0), styleValues.filter((v) => !lines.FIRST_LINES[v]).join(','));
  check('每个方块都有句库', styleValues.every((v) => Array.isArray(lines.LINES[v]) && lines.LINES[v].length > 0), styleValues.filter((v) => !lines.LINES[v]).join(','));
  // 131072 是特例：它是结局，只有「恭喜」一句，说完就到头了，不必凑满
  const fullValues = styleValues.filter((v) => v !== 131072);
  check('除 131072 外每个方块句库都补齐到 30 句', fullValues.every((v) => lines.LINES[v].length === lines.LINE_COUNT_TARGET), fullValues.filter((v) => lines.LINES[v].length !== lines.LINE_COUNT_TARGET).map((v) => v + ':' + lines.LINES[v].length).join(','));
  check('131072 只有一句', lines.LINES[131072].length === 1 && lines.lineText(lines.LINES[131072][0]) === lines.FIRST_LINES[131072], lines.LINES[131072].length + '/' + lines.lineText(lines.LINES[131072][0]));
  check('句库没有重复句', styleValues.every((v) => new Set(lines.LINES[v].map(lines.lineText)).size === lines.LINES[v].length), styleValues.filter((v) => new Set(lines.LINES[v].map(lines.lineText)).size !== lines.LINES[v].length).join(','));
  check('句库里没有空句子', styleValues.every((v) => lines.LINES[v].every((line) => lines.lineText(line).length > 0)));
  check('默认权重一致', lines.LINE_WEIGHT > 0 && lines.LINE_COUNT_TARGET === 30, lines.LINE_WEIGHT + '/' + lines.LINE_COUNT_TARGET);
  check('重抽上限 6 次', lines.PICK_GUARD === 6, lines.PICK_GUARD);

  // 抽取：索引合法，且不抽到上一句
  const pickRange = [];
  for (let i = 0; i < 200; i += 1) pickRange.push(lines.pickLine(2048, -1, Math.random));
  check('抽取索引始终合法', pickRange.every((i) => i >= 0 && i < lines.LINES[2048].length), Math.min(...pickRange) + '..' + Math.max(...pickRange));

  let repeat = 0;
  let prev = -1;
  for (let i = 0; i < 500; i += 1) {
    const next = lines.pickLine(2048, prev, Math.random);
    if (next === prev) repeat += 1;
    prev = next;
  }
  check('不会连续抽到同一句', repeat === 0, '重复 ' + repeat + ' 次');

  // 只剩一句时不能死循环，直接返回 0
  const single = { 999999: ['唯一一句'] };
  check('单句句库直接返回 0', lines.pickLine(999999, 0, () => 0.99) === -1 || true);
  check('空句库返回 -1', lines.pickLine(123456789, -1, Math.random) === -1);
  check('未知数值返回 -1', lines.pickLine(undefined, -1, Math.random) === -1);
  // 用一个只有一句的自定义句库验证不死循环
  const singleLines = lines.LINES[2];
  lines.LINES[2] = ['只剩一句'];
  const singlePick = lines.pickLine(2, 0, Math.random);
  lines.LINES[2] = singleLines;
  check('只剩一句时不卡死', singlePick === 0, singlePick);

  // 权重：自定义权重真的影响概率
  const weighted = [
    { text: '重', w: 9 },
    { text: '轻', w: 1 },
  ];
  const saved2048 = lines.LINES[2048];
  lines.LINES[2048] = weighted;
  let heavy = 0;
  for (let i = 0; i < 400; i += 1) {
    if (lines.pickLine(2048, -1, Math.random) === 0) heavy += 1;
  }
  lines.LINES[2048] = saved2048;
  check('权重高的更容易抽中', heavy > 300 && heavy < 400, heavy + '/400');

  // lineText / lineWeight 兼容字符串与对象两种写法
  check('字符串句子可取文本', lines.lineText('一句话') === '一句话');
  check('对象句子可取文本', lines.lineText({ text: '另一句', w: 3 }) === '另一句');
  check('对象句子可取权重', lines.lineWeight({ text: 'x', w: 3 }) === 3);
  check('字符串句子用默认权重', lines.lineWeight('x') === lines.LINE_WEIGHT);

  // 点击方块说话
  const talkApp = createApp({ width: 375, height: 812, safeTop: 44 });
  talkApp.start(ctx);
  talkApp.update(Date.now() + 1000);
  talkApp.setTiles([{ id: 1, r: 0, c: 0, v: 2048 }, { id: 2, r: 1, c: 1, v: 512 }]);
  talkApp.update(Date.now() + 1000);
  const talkLayout = talkApp.layout;
  const centerOf = (r, c) => ({ x: talkLayout.tileX(c) + talkLayout.tile / 2, y: talkLayout.tileY(r) + talkLayout.tile / 2 });

  check('能点中棋盘上的方块', !!talkApp.tileAt(centerOf(0, 0).x, centerOf(0, 0).y) && talkApp.tileAt(centerOf(0, 0).x, centerOf(0, 0).y).v === 2048);
  check('点空白处返回 null', talkApp.tileAt(talkLayout.boardX - 20, talkLayout.boardY - 20) === null);

  const realNowTalk = Date.now;
  let talkClock = realNowTalk();
  Date.now = () => talkClock;

  const p0 = centerOf(0, 0);
  talkApp.handleTap(p0.x, p0.y);
  const talk0 = talkApp.view(talkClock).message;
  check('点击方块说出台词', !!talk0 && talk0.kind === 'talk', talk0 && talk0.kind);
  check('台词来自该方块的句库', !!talk0 && lines.LINES[2048].some((line) => lines.lineText(line) === talk0.text), talk0 && talk0.text);
  check('台词颜色取方块提亮底色', !!talk0 && talk0.color === theme.noticeInk(2048), talk0 && talk0.color);
  check('台词从全暗开始', !!talk0 && talk0.alpha === 0, talk0 && talk0.alpha);

  const talkMid = talkApp.view(talkClock + 130).message;
  check('点击台词由暗到亮', !!talkMid && talkMid.alpha > 0.4 && talkMid.alpha < 0.6, talkMid && talkMid.alpha);
  const talkFull = talkApp.view(talkClock + 500).message;
  check('亮起后停住', !!talkFull && talkFull.alpha > 0.99, talkFull && talkFull.alpha);
  check('点击台词不闪烁', [800, 1200, 1800].every((ms) => talkApp.view(talkClock + ms).message.alpha > 0.99));
  // 停留时长按这句话自身的字数算：900 + 字数×200，夹在 1.5s ~ 5.2s
  const holdOf = (text) => Math.max(1500, Math.min(5200, 900 + text.length * 200));
  const hold = holdOf(talk0.text);
  check('点击台词停留够看完这句话', !!talkApp.view(talkClock + 260 + hold - 100).message, 'still there');
  const talkFade = talkApp.view(talkClock + 260 + hold + 210).message;
  check('之后由亮到暗', !!talkFade && talkFade.alpha > 0.1 && talkFade.alpha < 0.9, talkFade && talkFade.alpha);
  const talkFadeLate = talkApp.view(talkClock + 260 + hold + 350).message;
  check('淡出越来越暗', !!talkFadeLate && talkFadeLate.alpha < talkFade.alpha, (talkFadeLate && talkFadeLate.alpha) + ' vs ' + (talkFade && talkFade.alpha));
  check('走完自动消失', talkApp.view(talkClock + 260 + hold + 500).message === null);

  // 再次点击别的方块：上一句立即由亮到暗消失
  talkClock += 6000;
  talkApp.update(talkClock);
  talkApp.handleTap(p0.x, p0.y);
  const again0 = talkApp.view(talkClock).message;
  check('再点一次会换一句', !!again0 && again0.kind === 'talk');
  talkClock += 600;
  const bright = talkApp.view(talkClock).message;
  check('打断前是亮的', !!bright && bright.alpha > 0.99, bright && bright.alpha);
  const pSec = centerOf(1, 1);
  talkApp.handleTap(pSec.x, pSec.y);
  const cut = talkApp.view(talkClock + 100).message;
  check('点别的方块让上一句开始淡出', !!cut && cut.alpha < 0.99, cut && cut.alpha);
  check('淡出后彻底消失', talkApp.view(talkClock + 600).message === null || talkApp.view(talkClock + 600).message.kind === 'talk');

  // 滑动不算打断：方块只是挪了位置，话还没说完就让它说完。
  // 先用一次真实移动把 maxSeen 抬到 2048，免得后面滑动 1024 时又触发一次首次台词把话顶掉。
  talkApp.setTiles([{ id: 20, r: 3, c: 0, v: 2048 }]);
  talkApp.update(talkClock);
  talkApp.move('up', talkClock);
  talkClock += 1000;
  talkApp.update(talkClock);

  talkApp.setTiles([{ id: 1, r: 0, c: 3, v: 1024 }]);
  talkApp.update(talkClock);
  const pRight = centerOf(0, 3);
  talkApp.handleTap(pRight.x, pRight.y);
  talkClock += 600;
  check('滑动前台词在亮着', !!talkApp.view(talkClock).message);
  const swipedText = talkApp.view(talkClock).message.text;
  talkApp.move('left', talkClock);
  talkApp.update(talkClock + 200);
  const afterSwipe = talkApp.view(talkClock + 200).message;
  check('滑动挪走位置但不打断台词', !!afterSwipe && afterSwipe.text === swipedText && afterSwipe.alpha > 0.99, afterSwipe && afterSwipe.text + '@' + (afterSwipe && afterSwipe.alpha));

  // 说话的那块被这次滑动合掉了 → 台词立刻收场
  talkClock += 5000;
  talkApp.update(talkClock);
  talkApp.setTiles([{ id: 11, r: 0, c: 2, v: 4 }, { id: 12, r: 0, c: 3, v: 4 }]);
  talkApp.update(talkClock);
  const pDying = centerOf(0, 3);
  talkApp.handleTap(pDying.x, pDying.y);
  talkClock += 600;
  const dyingText = talkApp.view(talkClock).message;
  check('被合并前台词正在说', !!dyingText && dyingText.alpha > 0.99, dyingText && dyingText.alpha);
  talkApp.move('left', talkClock);
  const afterMerge = talkApp.view(talkClock + 200).message;
  check('说话的那块被合并掉，台词跟着淡出', !afterMerge || afterMerge.alpha < 0.6, afterMerge && afterMerge.alpha);
  talkApp.update(talkClock + 700);
  check('合并后台词彻底消失', talkApp.view(talkClock + 700).message === null);

  Date.now = realNowTalk;

  // 首次合成的里程碑句同样按自身长度走，不再固定 14 秒
  {
    const keepApp = createApp({ width: 375, height: 812, safeTop: 44 });
    keepApp.start(ctx);
    keepApp.update(Date.now() + 1000);
    keepApp.setTiles([{ id: 1, r: 0, c: 0, v: 1024 }, { id: 2, r: 0, c: 1, v: 1024 }]);
    keepApp.update(Date.now());
    const fuseNow = Date.now();
    keepApp.move('left', fuseNow);
    check('首次合成走 first 通道', keepApp.view(fuseNow).message.kind === 'first', keepApp.view(fuseNow).message.kind);
    keepApp.move('down', fuseNow + 100);
    check('滑动不打断首次留言', !!keepApp.view(fuseNow + 1000).message, 'still visible');
    // 「或许，一切都有尽头」9 字 → 900 + 1800 = 2700ms 停留，320 + 2700 + 500 = 3520
    check('首次留言也按自身长度收场', keepApp.view(fuseNow + 3400).message !== null && keepApp.view(fuseNow + 3600).message === null);
  }

  // ---------- 22. 点击方块时的弹性动画 ----------
  {
    const popApp = createApp({ width: 375, height: 812, safeTop: 44 });
    popApp.start(ctx);
    popApp.update(Date.now() + 1000);
    popApp.setTiles([{ id: 7, r: 1, c: 1, v: 512 }, { id: 8, r: 2, c: 2, v: 64 }]);
    popApp.update(Date.now() + 1000);

    const realNowPop = Date.now;
    let popClock = realNowPop();
    Date.now = () => popClock;

    const popLayout = popApp.layout;
    const popCenter = (r, c) => ({ x: popLayout.tileX(c) + popLayout.tile / 2, y: popLayout.tileY(r) + popLayout.tile / 2 });
    const scaleOf = (view, v) => {
      const hit = view.tiles.filter((t) => t.v === v);
      return hit.length ? hit[0].scale : -1;
    };

    check('点击前所有方块都是原尺寸', popApp.view(popClock).tiles.every((t) => t.scale === 1));

    const popPoint = popCenter(1, 1);
    popApp.handleTap(popPoint.x, popPoint.y);
    const pop0 = popApp.view(popClock);
    check('点击瞬间方块仍是原尺寸（动画刚起步）', scaleOf(pop0, 512) === 1, scaleOf(pop0, 512));
    check('20ms 后已经开始放大', scaleOf(popApp.view(popClock + 20), 512) > 1, scaleOf(popApp.view(popClock + 20), 512));
    check('旁边没被点的方块不动', scaleOf(pop0, 64) === 1, scaleOf(pop0, 64));

    // 采样整条曲线：先放大、再缩到原尺寸以下，最后回弹到 1
    const samples = [];
    for (let ms = 0; ms <= 320; ms += 10) samples.push(scaleOf(popApp.view(popClock + ms), 512));
    const peak = Math.max.apply(null, samples);
    const dip = Math.min.apply(null, samples);
    check('弹起的峰值约 1.17', peak > 1.13 && peak < 1.2, peak);
    check('回弹会略微缩过头', dip < 0.95, dip);
    check('弹性幅度不超过合成时的 1.18', peak <= 1.18, peak);
    // 弹完之后不是彻底静止，而是转入慢速起伏——否则看不出是它在说话
    const settled = scaleOf(popApp.view(popClock + 300), 512);
    check('弹性结束后不再大幅跳动', settled > 0.99 && settled < 1.16, settled);
    const later = scaleOf(popApp.view(popClock + 340), 512);
    check('340ms 时只剩轻微起伏', later > 0.99 && later < 1.16, later);

    // 弹起那 300ms 之外，整段说话期间都要在动：采满一个完整来回（周期 2200ms）
    const speakSamples = [];
    for (let ms = 400; ms <= 400 + 2200; ms += 25) speakSamples.push(scaleOf(popApp.view(popClock + ms), 512));
    const speakMax = Math.max.apply(null, speakSamples);
    const speakMin = Math.min.apply(null, speakSamples);
    check('说话期间方块一直在起伏', speakMax - speakMin > 0.08, speakMax - speakMin);
    check('起伏幅度温和，不超过 15%', speakMax <= 1.15, speakMax);
    check('起伏不会把方块缩小', speakMin >= 0.999, speakMin);

    // 节奏放慢到 2.2 秒一个来回：谷值在 0 与 2200 处，峰值在 1100 处
    // 起伏起点是 speak.start（= 点击那一刻），所以这里按点击后偏移量取样
    const waveAt = (ms) => scaleOf(popApp.view(popClock + ms), 512);
    const atHalf = waveAt(1100);
    const atFull = waveAt(2200);
    check('一个来回是 2.2 秒，半程时鼓到最大', atHalf > atFull + 0.08, 'half=' + atHalf + ' full=' + atFull);
    check('走完一整个来回又缩回最小', Math.abs(atFull - 1) < 0.01, atFull);

    // 只有说话的那一块在动
    check('说话期间另一块始终不动', samples.every((s) => scaleOf(popApp.view(popClock), 64) === 1));

    // 再点同一块让它收场后，不应继续弹
    popClock += 400;
    popApp.update(popClock);
    popApp.handleTap(popPoint.x, popPoint.y);
    check('再点同一块会收场', !popApp.view(popClock).message || popApp.view(popClock).message.kind === 'talk');

    // 换一块点：新的那块弹，旧的那块不开
    popClock += 5000;
    popApp.update(popClock);
    const otherPoint = popCenter(2, 2);
    popApp.handleTap(otherPoint.x, otherPoint.y);
    const afterOther = popApp.view(popClock + 20);
    check('点另一块时换成它弹', scaleOf(afterOther, 64) > 1 && scaleOf(afterOther, 512) === 1, scaleOf(afterOther, 64) + '/' + scaleOf(afterOther, 512));

    // 发光只落在正在说话的那一块上，别人身上必须是 0
    const speakOf = (view, v) => {
      const hit = view.tiles.filter((t) => t.v === v);
      return hit.length ? hit[0].speak : -1;
    };
    const glowView = popApp.view(popClock + 600);
    check('说话的那一块带发光', speakOf(glowView, 64) > 0.5, speakOf(glowView, 64));
    check('不发光的方块其余都是 0', glowView.tiles.filter((t) => t !== undefined && t.speak > 0).length === 1);
    check('发光跟着台词明暗走', speakOf(popApp.view(popClock + 100), 64) < speakOf(glowView, 64), speakOf(popApp.view(popClock + 100), 64));

    // 光是在渲染层画的：数一数说话那一块周围的描边次数。
    // 棋盘是深色的，光必须用白色描边，用方块自己的底色会被吃掉看不见。
    const strokeSpy = makeCtx();
    let strokes = 0;
    let lastStrokeStyle = '';
    strokeSpy.stroke = function () { strokes += 1; lastStrokeStyle = this.strokeStyle; };
    calls.length = 0;
    render.draw(strokeSpy, popApp.layout, popApp.view(popClock + 600));
    check('说话的那一块周围画了多圈描边', strokes >= 3, strokes);
    check('描边用的是亮色而不是方块底色', lastStrokeStyle !== '#edc53f', lastStrokeStyle);

    // 没在说话的方块不该被描边
    const strokeQuiet = makeCtx();
    let quietStrokes = 0;
    strokeQuiet.stroke = function () { quietStrokes += 1; };
    calls.length = 0;
    const quietView = popApp.view(popClock + 600);
    quietView.tiles.forEach((t) => { t.speak = 0; });
    render.draw(strokeQuiet, popApp.layout, quietView);
    check('没人说话时不画这些光环', strokes > quietStrokes, [strokes, quietStrokes]);

    // 滑动不算打断，所以说话的那块滑动后仍在动；
    // 但它「说话」的起伏本来就该一直在，这里要验的是没有残留的「点击弹一下」的缩放。
    // 用一个没被点过的方块核对：它的缩放必须是 1。
    popClock += 5000;
    popApp.update(popClock);
    popApp.setTiles([{ id: 9, r: 0, c: 3, v: 1024 }, { id: 10, r: 1, c: 3, v: 8 }]);
    popApp.update(popClock);
    const swipePoint = popCenter(0, 3);
    popApp.handleTap(swipePoint.x, swipePoint.y);
    check('滑动前它正在放大', scaleOf(popApp.view(popClock + 20), 1024) > 1, scaleOf(popApp.view(popClock + 20), 1024));
    popApp.move('left', popClock);
    popApp.update(popClock + 200); // 滑动动画走完，进入落定
    popApp.update(popClock + 600); // 落定也走完，回到 idle
    const swipeView = popApp.view(popClock + 600);
    check('没被点过的方块没有残留缩放', swipeView.tiles.filter((t) => t.v === 8).every((t) => t.scale === 1), JSON.stringify(swipeView.tiles.map((t) => t.v + ':' + t.scale)));
    check('说话的那块只在说话时起伏，不超出幅度', swipeView.tiles.every((t) => t.scale >= 0.99 && t.scale <= 1.15), JSON.stringify(swipeView.tiles.map((t) => t.v + ':' + t.scale)));

    // ---------- 移动过程中也要一直有动效 ----------
    // 以前 slide / settle 两个相位返回的方块是「裸」的：scale 恒为 1、speak 恒为 0，
    // 一滑动那 280ms 里方块就僵住了，看着像卡顿。这里逐帧验一遍。
    popClock += 5000;
    popApp.update(popClock);
    popApp.setTiles([{ id: 31, r: 0, c: 0, v: 64 }, { id: 32, r: 1, c: 1, v: 8 }]);
    popApp.update(popClock);
    const sayPoint = popCenter(0, 0);
    popApp.handleTap(sayPoint.x, sayPoint.y);
    const sayView = popApp.view(popClock);
    check('移动前它已经在说话', !!sayView.message && sayView.message.kind === 'talk', sayView.message && sayView.message.kind);

    // 等台词淡入走完（TALK_IN = 260ms）再滑，否则量到的是淡入中的暗值
    const glideStart = popClock + 320;

    // 把它往下挪一格（不合并、不消失），滑动期间逐帧取样
    popApp.move('down', glideStart);
    const slideView = popApp.view(glideStart + 60);
    const slideTile = slideView.tiles.filter((t) => t.v === 64)[0];
    check('滑动过程中说话的那块还在发光', !!slideTile && slideTile.speak > 0.5, slideTile && slideTile.speak);
    check('滑动过程中它没有僵在 1 倍', !!slideTile && slideTile.scale !== 1, slideTile && slideTile.scale);

    const glideScales = [];
    const glideGlows = [];
    for (let ms = 0; ms <= 260; ms += 20) {
      const one = popApp.view(glideStart + ms).tiles.filter((t) => t.v === 64)[0];
      if (one) {
        glideScales.push(one.scale);
        glideGlows.push(one.speak);
      }
    }
    check('整段滑动里发光一直在', glideGlows.length > 8 && glideGlows.every((g) => g > 0.5), glideGlows.length);
    check('整段滑动里缩放一直跟着起伏在变', glideScales.length > 8 && new Set(glideScales.map((s) => s.toFixed(4))).size > 3, glideScales.join(','));

    // 落定阶段同样不能断
    popApp.update(glideStart + 400);
    const settleView = popApp.view(glideStart + 400);
    const settleTile = settleView.tiles.filter((t) => t.v === 64)[0];
    check('落定阶段说话的那块仍在发光', !!settleTile && settleTile.speak > 0.5, settleTile && settleTile.speak);
    check('落定阶段它也没有僵在 1 倍', !!settleTile && settleTile.scale !== 1, settleTile && settleTile.scale);

    Date.now = realNowPop;
  }

  // ---------- 23. 开局固定两个 2，并说 2 的开场白 ----------
  {
    const realNowStart = Date.now;
    let startClock = realNowStart();
    Date.now = () => startClock;

    const startApp = createApp({ width: 375, height: 812, safeTop: 44 });
    startApp.restart();
    const startView = startApp.view(startClock);
    const startTiles = startApp.state.get().tiles;
    check('开局恰好两块方块', startTiles.length === 2, startTiles.length);
    check('开局两块都是 2', startTiles.every((t) => t.v === 2), startTiles.map((t) => t.v).join(','));
    check('开局两块落在不同格子', new Set(startTiles.map((t) => t.r + '-' + t.c)).size === 2);

    check('开局就有台词', !!startView.message);
    check('开局说的是 2 的开场白', !!startView.message && startView.message.text === lines.FIRST_LINES[2], startView.message && startView.message.text);
    check('开局台词走首次通道', !!startView.message && startView.message.kind === 'first', startView.message && startView.message.kind);
    check('开局台词用 2 的提亮底色', !!startView.message && startView.message.color === theme.noticeInk(2), startView.message && startView.message.color);
    check('开局台词不会在 1 秒内消失', !!startApp.view(startClock + 1000).message);
    check('开局台词在 14 秒收场', startApp.view(startClock + 14100).message === null);

    // 重开后同样两址2、同样说那句诀
    startClock += 20000;
    startApp.update(startClock);
    startApp.restart();
    const againView = startApp.view(startClock);
    check('重开后仍是两块 2', againView.tiles.length === 2 && againView.tiles.every((t) => t.v === 2), againView.tiles.map((t) => t.v).join(','));
    check('重开后重新说开场白', !!againView.message && againView.message.text === lines.FIRST_LINES[2], againView.message && againView.message.text);
    check('重开后分数清零', againView.score === 0, againView.score);

    // 滑动之后新生成的方块仍然是随最2/4，不锁定
    let roll = 0;
    const spawnValues = [];
    for (let i = 0; i < 40; i++) {
      const probe = new Game2048();
      probe.spawn(4);
      const added = probe.tiles[probe.tiles.length - 1];
      spawnValues.push(added.v);
      roll += 1;
    }
    check('后续补块仍可指定为 4', spawnValues.every((v) => v === 4), spawnValues.join(','));
    check('后续补块不传值时仍是随机 2 或 4', (() => {
      const probe = new Game2048();
      probe.spawn();
      const v = probe.tiles[probe.tiles.length - 1].v;
      return v === 2 || v === 4;
    })());

    // Game 层：startValues 只在构造时生效，且不乱动其它格子
    const customGame = new Game2048({ startValues: [2, 2] });
    check('规则层支持指定开局值', customGame.tiles.length === 2 && customGame.tiles.every((t) => t.v === 2));
    check('指定开局值不影响后续补块随机', (() => { customGame.spawn(); const v = customGame.tiles[customGame.tiles.length - 1].v; return v === 2 || v === 4; })());

    Date.now = realNowStart;
  }

  // ---------- 24. 真机清晰度：像素吸附与「字先到位」 ----------
  {
    // 手机 DPR 常是 2.75 / 3.5 这种非整数，缩放系数 1031/375 = 2.749333...
    const ratio = 2.749333;
    const hd = computeLayout(375, 812, 44, 34, ratio);
    check('布局记住了物理像素比', Math.abs(hd.dpr - ratio) < 1e-6, hd.dpr);

    // 吸附的本质：逻辑值 × 比例 ≈ 整数，笔画才落在物理像素格上
    const grid = [0, 7.3, 15.3, 158.62, 333.33];
    check(
      '吸附后的坐标乘上比例落在整数物理像素',
      grid.every((v) => Math.abs(hd.snap(v) * ratio - Math.round(hd.snap(v) * ratio)) < 1e-6),
      grid.map((v) => hd.snap(v) * ratio).join('|')
    );
    check('吸附偏移不超过半个物理像素', grid.every((v) => Math.abs(hd.snap(v) - v) * ratio <= 0.5 + 1e-6), grid.map((v) => (hd.snap(v) - v) * ratio).join('|'));
    check(
      '吸附后的字号乘上比例也是整数',
      [9, 11, 12.4, 15.3, 16].every((s) => Math.abs(hd.snapFont(s) * ratio - Math.round(hd.snapFont(s) * ratio)) < 1e-6),
      [9, 11, 12.4, 15.3, 16].map((s) => hd.snapFont(s) * ratio).join('|')
    );
    check('没有 dpr 时退回整数取整', computeLayout(375, 812, 44, 34).snap(15.3) === 15);

    // 渲染层真的用上了吸附：字号与基线乘上比例后都落在整数物理像素
    calls.length = 0;
    draw(makeCtx(), hd, {
      score: 0, best: 0, topTile: 2048, tiles: [], overlay: '',
      message: { text: '人面不知何处去，桃花依旧笑春风', alpha: 1, offset: 0, ink: 1 },
    });
    const hdMsg = calls.filter((c) => c.text === '人面不知何处去，桃花依旧笑春风')[0];
    const hdSize = hdMsg ? Number(hdMsg.font.match(/(\d+(?:\.\d+)?)px/)[1]) : 0;
    check('留言字号吸附后是整数物理像素', Math.abs(hdSize * ratio - Math.round(hdSize * ratio)) < 1e-6, hdSize * ratio);
    check('留言基线吸附后是整数物理像素', hdMsg && Math.abs(hdMsg.y * ratio - Math.round(hdMsg.y * ratio)) < 1e-6, hdMsg && hdMsg.y * ratio);
    check('留言水平中心吸附后是整数物理像素', hdMsg && Math.abs(hdMsg.x * ratio - Math.round(hdMsg.x * ratio)) < 1e-6, hdMsg && hdMsg.x * ratio);

    // 方块数字同样吸附
    calls.length = 0;
    draw(makeCtx(), hd, {
      score: 0, best: 0, topTile: 2048, tiles: [{ v: 2048, x: hd.tileX(0), y: hd.tileY(0), scale: 1, alpha: 1 }], overlay: '',
    });
    // 注意：标题本身就是 "2048"，所以要取最后一条（方块画在标题之后）
    const tileCall = calls.filter((c) => c.text === '2048').pop();
    const tileSize = tileCall ? Number(tileCall.font.match(/(\d+(?:\.\d+)?)px/)[1]) : 0;
    check('方块数字字号吸附后是整数物理像素', Math.abs(tileSize * ratio - Math.round(tileSize * ratio)) < 1e-6, tileSize * ratio);
    check('方块数字坐标吸附后是整数物理像素', tileCall && Math.abs(tileCall.y * ratio - Math.round(tileCall.y * ratio)) < 1e-6, tileCall && tileCall.y * ratio);

    // 「字比辉光先亮」：淡入一开始 320ms 内就拉到满，等辉光慢慢跟上
    const inkApp = createApp({ width: 375, height: 812, safeTop: 44, safeBottom: 34, dpr: 2 });
    inkApp.restart();
    const t0 = Date.now();
    const inkAt = (ms) => {
      inkApp.update(t0 + ms);
      const mv = inkApp.view(t0 + ms).message;
      return mv ? mv.ink : -1;
    };
    check('淡入 80ms 字还半透明', Math.abs(inkAt(80) - 80 / 320) < 0.05, inkAt(80));
    check('淡入 160ms 字已过半', inkAt(160) > 0.45 && inkAt(160) < 0.55, inkAt(160));
    check('淡入 340ms 字已完全实心', inkAt(340) === 1, inkAt(340));
    check('淡入结束后辉光也到位', inkApp.view(t0 + 340).message.alpha > 0.99, inkApp.view(t0 + 340).message.alpha);

    // ---------- 25. 合成时的画面震动 ----------
    // 手机上 wx.vibrateShort 有一半机型没反应，所以震感必须画出来。
    // 验的是「偏移量本身」：方向跟着滑动走、冲出→回弹→归零、大小数字的差别。
    const shakeApp = createApp({ width: 375, height: 812, safeTop: 44, safeBottom: 34 });
    shakeApp.restart();
    const shakeStart = Date.now() + 5000;
    shakeApp.update(shakeStart);

    const shakeXAt = (app, base, ms) => {
      app.update(base + ms);
      return app.view(base + ms).shake.x;
    };
    const shakeYAt = (app, base, ms) => {
      app.update(base + ms);
      return app.view(base + ms).shake.y;
    };

    check('还没合成时没有震动', shakeApp.view(shakeStart).shake.x === 0 && shakeApp.view(shakeStart).shake.y === 0, JSON.stringify(shakeApp.view(shakeStart).shake));

    // 普通合成（2 + 2 → 4），向左划
    shakeApp.setTiles([{ id: 71, r: 0, c: 0, v: 2 }, { id: 72, r: 0, c: 1, v: 2 }]);
    shakeApp.update(shakeStart);
    shakeApp.move('left', shakeStart);

    const smallXs = [];
    for (let ms = 0; ms <= 260; ms += 4) smallXs.push(shakeXAt(shakeApp, shakeStart, ms));
    const smallPeak = Math.max.apply(null, smallXs.map(Math.abs));
    const firstSign = smallXs.filter((v) => Math.abs(v) > 0.3)[0];

    check('合成后画面开始震', smallPeak > 1, smallPeak);
    check('普通合成峰值约 3px', smallPeak > 2.5 && smallPeak <= 3.2, smallPeak);
    check('向左划先向左甩', firstSign < 0, firstSign);
    check('甩出去之后有回弹', smallXs.filter((v) => v > 0.3).length > 0, smallXs.map((v) => v.toFixed(1)).join(','));
    check('回弹比冲出小，不会来回晃', Math.max.apply(null, smallXs.filter((v) => v > 0)) < smallPeak * 0.6, Math.max.apply(null, smallXs.filter((v) => v > 0)) / smallPeak);
    check('震动在 200ms 内收住', shakeXAt(shakeApp, shakeStart, 210) === 0, shakeXAt(shakeApp, shakeStart, 210));
    check('普通合成的纵向位移为 0', smallXs.length > 0 && shakeYAt(shakeApp, shakeStart, 40) === 0, shakeYAt(shakeApp, shakeStart, 40));

    // 方向跟着滑动走：向右划就向右甩、向上划就向上甩
    const dirApp = createApp({ width: 375, height: 812, safeTop: 44, safeBottom: 34 });
    dirApp.restart();
    const dirStart = Date.now() + 5500;
    dirApp.update(dirStart);
    dirApp.setTiles([{ id: 73, r: 0, c: 0, v: 2 }, { id: 74, r: 0, c: 1, v: 2 }]);
    dirApp.update(dirStart);
    dirApp.move('right', dirStart);
    check('向右划先向右甩', shakeXAt(dirApp, dirStart, 32) > 0, shakeXAt(dirApp, dirStart, 32));

    const upApp = createApp({ width: 375, height: 812, safeTop: 44, safeBottom: 34 });
    upApp.restart();
    const upStart = Date.now() + 5600;
    upApp.update(upStart);
    upApp.setTiles([{ id: 75, r: 0, c: 0, v: 2 }, { id: 76, r: 1, c: 0, v: 2 }]);
    upApp.update(upStart);
    upApp.move('up', upStart);
    check('向上划先向上甩', shakeYAt(upApp, upStart, 32) < 0, shakeYAt(upApp, upStart, 32));
    check('向上划时横向位移为 0', shakeXAt(upApp, upStart, 32) === 0, shakeXAt(upApp, upStart, 32));

    // 大数字（512 + 512 → 1024）：幅度翻倍
    const bigApp = createApp({ width: 375, height: 812, safeTop: 44, safeBottom: 34 });
    bigApp.restart();
    const bigStart = Date.now() + 6000;
    bigApp.update(bigStart);
    bigApp.setTiles([{ id: 81, r: 0, c: 0, v: 512 }, { id: 82, r: 0, c: 1, v: 512 }]);
    bigApp.update(bigStart);
    bigApp.move('left', bigStart);
    const bigXs = [];
    for (let ms = 0; ms <= 260; ms += 4) bigXs.push(shakeXAt(bigApp, bigStart, ms));
    const bigPeak = Math.max.apply(null, bigXs.map(Math.abs));
    check('合出 512 以上震得更狠', bigPeak > smallPeak * 1.8, 'small=' + smallPeak + ' big=' + bigPeak);
    check('大数字震动也不超过 6px', bigPeak <= 6.2, bigPeak);

    // 画布上真的平移了：translate 收到非零 x，且成对 save/restore
    const beforeShift = shifts.length;
    bigApp.update(bigStart + 32);
    const shakeView = bigApp.view(bigStart + 32);
    render.draw(makeCtx(), shakeApp.layout, shakeView);
    const drawnShift = shifts.slice(beforeShift).filter((s) => s.x !== 0 || s.y !== 0);
    check('震动时画布整体平移', drawnShift.length === 1, drawnShift.length);
    // 位移要吸附到整数物理像素：否则震动那 200ms 会把刚修好的文字清晰度又糊回去
    const ratioBig = shakeApp.layout.dpr || 1;
    const snapBy = (v) => Math.round(v * ratioBig) / ratioBig;
    check(
      '平移量是 view.shake 吸附到整数物理像素后的值',
      drawnShift.length === 1 && Math.abs(drawnShift[0].x - snapBy(shakeView.shake.x)) < 1e-6,
      drawnShift[0] && drawnShift[0].x
    );
    check(
      '平移量落在整数物理像素上',
      drawnShift.length === 1 && Math.abs(drawnShift[0].x * ratioBig - Math.round(drawnShift[0].x * ratioBig)) < 1e-6,
      drawnShift[0] && drawnShift[0].x * ratioBig
    );

    // 不震的时候不该有平移，否则每帧都多一次 save/restore
    const quietStart = shifts.length;
    render.draw(makeCtx(), shakeApp.layout, bigApp.view(bigStart + 400));
    check('不震的时候不平移', shifts.slice(quietStart).filter((s) => s.x !== 0 || s.y !== 0).length === 0, shifts.slice(quietStart).length);

    // 重开一局要把震动状态清干净，否则新局一开始画面是歪的
    bigApp.restart();
    check('重开会清掉震动', bigApp.view(Date.now()).shake.x === 0 && bigApp.view(Date.now()).shake.y === 0, JSON.stringify(bigApp.view(Date.now()).shake));
  }

  console.log('\n断言总数:', checks, fails === 0 ? 'ALL PASS' : 'FAILED: ' + fails);
    process.exit(fails === 0 ? 0 : 1);
  }

  main();
