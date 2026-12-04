/**
 * 全过程演示构建器：把真实的 app / layout / render / theme / 规则层内联成一个页面，
 * 用假的 wx 接口驱动同一套状态机，完整回放「合成 2048 → 淡入 → 闪烁 10s → 淡出」。
 *
 * 时间轴由页面自己推进（按帧累加），因此切到后台再回来会接着播，而不是直接跳到结束。
 * 支持 ?at=毫秒 冻结在某一帧，方便截图核对。
 * 仅用于演示，不参与小游戏上传。
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', 'game2048-game');
const OUT = path.join(__dirname, 'demo-2048.html');

function read(...parts) {
  return fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
}

const sources = {
  'game-2048.js': read('utils', 'game-2048.js'),
  'theme.js': read('src', 'theme.js'),
  'meta.js': read('src', 'meta.js'),
  'layout.js': read('src', 'layout.js'),
  'lines.js': read('src', 'lines.js'),
  'render.js': read('src', 'render.js'),
  'app.js': read('src', 'app.js'),
};

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>2048 留言 · 全过程演示</title>
<style>
  html, body { margin: 0; height: 100%; background: #0b0d12; overflow: hidden; }
  body {
    display: flex; align-items: center; justify-content: center; padding: 20px; box-sizing: border-box;
    font: 13px/1.5 -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; color: #8d97a8;
  }
  #wrap { display: flex; flex-direction: column; align-items: center; gap: 16px; }
  .stage { position: relative; }
  canvas { display: block; border-radius: 16px; box-shadow: 0 22px 60px rgba(0,0,0,.55); }

  #finger {
    position: absolute; width: 34px; height: 34px; margin: -17px 0 0 -17px;
    border-radius: 50%; pointer-events: none; opacity: 0;
    background: radial-gradient(circle, rgba(255,255,255,.5) 0%, rgba(255,255,255,.1) 55%, rgba(255,255,255,0) 72%);
    box-shadow: 0 0 0 1px rgba(255,255,255,.22) inset;
  }
  #finger.swipe { animation: swipeLeft .56s cubic-bezier(.36,.02,.28,1) forwards; }
  @keyframes swipeLeft {
    0%   { opacity: 0; transform: translate(0, 0) scale(.7); }
    18%  { opacity: 1; transform: translate(0, 0) scale(1); }
    100% { opacity: 0; transform: translate(-116px, 0) scale(.86); }
  }

  .hud { width: 375px; }
  .row { display: flex; align-items: center; gap: 12px; margin-bottom: 9px; }
  button {
    appearance: none; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.06);
    color: #dfe5ef; border-radius: 999px; padding: 5px 14px; font: inherit; cursor: pointer;
  }
  button:hover { background: rgba(255,255,255,.12); }
  #phase { flex: 1; font-size: 12px; }
  .seg { display: flex; border: 1px solid rgba(255,255,255,.14); border-radius: 999px; overflow: hidden; }
  .seg button { border: 0; border-radius: 0; background: transparent; padding: 4px 11px; font-size: 12px; color: #7f8a9c; }
  .seg button.on { background: rgba(255,255,255,.14); color: #e8eef8; }
  #alpha { font: 11px/1 ui-monospace, monospace; color: #6d7787; }

  .track { position: relative; height: 4px; border-radius: 2px; background: #1a1f29; display: flex; }
  .zone { height: 100%; }
  .zone.in { width: 14.29%; background: #46536a; border-radius: 2px 0 0 2px; }
  .zone.blink { width: 71.43%; background: #2b3548; }
  .zone.out { width: 14.29%; background: #46536a; border-radius: 0 2px 2px 0; }
  #head {
    position: absolute; top: -3px; left: 0; width: 2px; height: 10px; border-radius: 1px;
    background: #cfe1ff; box-shadow: 0 0 8px rgba(207,225,255,.9);
  }
  .legend { display: flex; justify-content: space-between; margin-top: 7px; font-size: 10.5px; color: #5f6a7c; }
  .legend b { color: #8f9bad; font-weight: 500; }
</style>
</head>
<body>
<div id="wrap">
  <div class="stage">
    <canvas id="game"></canvas>
    <div id="finger"></div>
  </div>
  <div class="hud">
    <div class="row">
      <button id="replay">重播</button>
      <span class="seg">
        <button data-scene="1">开局</button>
        <button data-scene="2048" class="on">2048</button>
        <button data-scene="4096">4096</button>
        <button data-scene="8192">8192</button>
        <button data-scene="16384">16384</button>
      </span>
      <span id="phase">准备中</span>
      <span id="alpha">α —</span>
    </div>
    <div class="row">
      <button id="tap">点一下方块</button>
      <span id="hint">点击方块会让它弹一下并说话</span>
    </div>
    <div class="track">
      <div class="zone in"></div><div class="zone blink"></div><div class="zone out"></div>
      <div id="head"></div>
    </div>
    <div class="legend"><b>淡入 0.32s / 停留 0.9s + 0.2s×字数（1.5~5.2s）/ 淡出 0.5s</b><b>点击台词：亮起 0.26s / 同样按字数 / 淡出 0.42s</b></div>
  </div>
</div>

<script>
const sources = ${JSON.stringify(sources)};

const cache = {};
function load(name) {
  if (cache[name]) return cache[name].exports;
  const module = { exports: {} };
  cache[name] = module;
  const req = (p) => load(p.split('/').pop().replace(/^\\.\\//, ''));
  new Function('module', 'exports', 'require', sources[name])(module, module.exports, req);
  return module.exports;
}
load('game-2048.js');
load('theme.js');
load('layout.js');
load('render.js');

// ---------- 假 wx ----------
const store = {};
const touchHandlers = {};
window.wx = {
  getStorageSync: function (key) { return key in store ? store[key] : ''; },
  setStorageSync: function (key, value) { store[key] = value; },
  onTouchStart: function (fn) { touchHandlers.start = fn; },
  onTouchEnd: function (fn) { touchHandlers.end = fn; },
  showToast: function () {},
  showModal: function (opt) { if (opt && opt.success) opt.success({ confirm: true }); },
  vibrateShort: function () {},
};

const { createApp } = load('app.js');
const render = load('render.js');
const { computeLayout } = load('layout.js');

const W = 375;
const H = 812;
// headless 截图拿不到真机 DPR，用 ?dpr=3 手动模拟手机（默认 1 便于看布局）
const dprParam = Number(new URLSearchParams(location.search).get('dpr') || 0);
const dpr = dprParam > 0 ? Math.min(4, dprParam) : Math.min(3, window.devicePixelRatio || 1);
const canvas = document.getElementById('game');
canvas.style.width = W + 'px';
canvas.style.height = H + 'px';
canvas.width = Math.floor(W * dpr);
canvas.height = Math.floor(H * dpr);

const ctx = canvas.getContext('2d');
ctx.scale(dpr, dpr);

// 和 game.js 一样，把实际生效的缩放系数交给 app，字号与坐标才能吸附到整数物理像素
const app = createApp({ width: W, height: H, safeTop: 44, safeBottom: 34, dpr: dpr, scale: canvas.width / W });
const layout = computeLayout(W, H, 44, 34);

// 左滑即可合成的两种盘面：2048 关与 4096 关
const BOARDS = {
  2048: [
    [1024, 1024, 8, 0],
    [2, 4, 8, 16],
    [32, 64, 128, 0],
    [512, 1024, 2, 0],
  ],
  4096: [
    [2048, 2048, 8, 0],
    [2, 4, 8, 16],
    [32, 64, 128, 0],
    [512, 1024, 2, 0],
  ],
  8192: [
    [4096, 4096, 8, 0],
    [2, 4, 8, 16],
    [32, 64, 128, 0],
    [512, 1024, 2, 0],
  ],
  16384: [
    [8192, 8192, 8, 0],
    [2, 4, 8, 16],
    [32, 64, 128, 0],
    [512, 1024, 2, 0],
  ],
};

// scene=1 是「刚开局」：不摆盘面，直接看 app 自己发的两块 2 和开场白
const FRESH_SCENE = 1;
const sceneParam = Number(new URLSearchParams(location.search).get('scene'));
let scene = sceneParam === FRESH_SCENE || BOARDS[sceneParam] ? sceneParam : 2048;

function setBoard(values) {
  const tiles = app.state.get().tiles;
  tiles.length = 0;
  let id = 1000;
  values.forEach(function (row, r) {
    row.forEach(function (v, c) {
      if (v) tiles.push({ id: id++, r: r, c: c, v: v });
    });
  });
}

const finger = document.getElementById('finger');
finger.style.left = layout.boardX + layout.size / 2 + 'px';
finger.style.top = layout.boardY + layout.size / 2 + 'px';

const phaseEl = document.getElementById('phase');
const alphaEl = document.getElementById('alpha');
const headEl = document.getElementById('head');
const zoneIn = document.querySelector('.zone.in');
const zoneBlink = document.querySelector('.zone.blink');
const zoneOut = document.querySelector('.zone.out');

// 时间轴按当前这句话自身的时长来画：停留时长跟着字数走
const TIMING = {
  MESSAGE_IN: 320,
  MESSAGE_OUT: 500,
  TALK_IN: 260,
  TALK_OUT: 420,
  HOLD_BASE: 900,
  HOLD_PER_CHAR: 200,
  HOLD_MIN: 1500,
  HOLD_MAX: 5200,
};

function spanOf(message) {
  const talk = !!message && message.kind === 'talk';
  const hold = message
    ? Math.max(TIMING.HOLD_MIN, Math.min(TIMING.HOLD_MAX, TIMING.HOLD_BASE + message.text.length * TIMING.HOLD_PER_CHAR))
    : TIMING.HOLD_MIN;
  return {
    inMs: talk ? TIMING.TALK_IN : TIMING.MESSAGE_IN,
    holdMs: hold,
    outMs: talk ? TIMING.TALK_OUT : TIMING.MESSAGE_OUT,
  };
}

const SWIPE_AT = 360;
const MOVE_AT = 900;

// ---------- 演示时钟：按帧累加，切后台就停，回来接着播 ----------
let clock = Date.now();
let epoch = clock;
let lastWall = 0;
let messageAt = 0;
let swiped = false;
let moved = false;
let finished = false;
let paused = false;

const freezeAt = Number(new URLSearchParams(location.search).get('at') || 0);
// ?tap=毫秒&hold=毫秒：开局点一下最大的方块，并把画面停在点击后的第几毫秒
// （headless 截图里 rAF 推进很慢，所以直接在首帧摆好，不依赖时长累加）
const tapAt = Number(new URLSearchParams(location.search).get('tap') || 0);
const holdMs = Number(new URLSearchParams(location.search).get('hold') || 0);

function fmt(n) { return n.toFixed(2); }

function play() {
  clock = Date.now();
  epoch = clock;
  lastWall = 0;
  messageAt = 0;
  swiped = false;
  moved = false;
  finished = false;
  paused = false;

  finger.classList.remove('swipe');

  app.restart();
  if (scene === FRESH_SCENE) {
    // 开局自带两块 2 和 2 的开场白；默认停在刚亮起的时候，可用 ?at= 指定时刻
    messageAt = clock;
    clock += freezeAt || 3000;
    phaseEl.textContent = '刚开新局 · 两块 2';
    alphaEl.textContent = 'α —';
    headEl.style.left = '0%';
    app.update(clock);
    updateHud();
    paused = true;
    return;
  }
  setBoard(BOARDS[scene]);
  app.update(clock + 1000); // 跳过开局入场，直接展示成局盘面
  phaseEl.textContent = '准备向左滑动';
  alphaEl.textContent = 'α —';
  headEl.style.left = '0%';

  // 截图模式：把滑动脚本同步跑完再定格。
  // headless 里 rAF 帧数很少，靠 frame() 累加时间经常走不到 900ms 那一步。
  if (freezeAt >= MOVE_AT) {
    swiped = true;
    moved = true;
    messageAt = epoch + MOVE_AT;
    app.move('left', epoch + MOVE_AT);
    clock = epoch + freezeAt;
    app.update(clock);
    paused = true;
  }

  // 截图模式：开局就把「点一下最大的方块」这一下做掉，再把画面停住。
  // 这里临时把 Date.now 钉在同一个时刻，保证 app 内部记的起跳时间和演示时钟一致。
  if (tapAt && holdMs) {
    const tiles = app.state.get().tiles;
    if (tiles.length) {
      const realNow = Date.now;
      const base = clock;
      let now = base;
      Date.now = function () { return now; };

      let top = tiles[0];
      tiles.forEach(function (t) { if (t.v > top.v) top = t; });
      app.handleTap(layout.tileX(top.c) + layout.tile / 2, layout.tileY(top.r) + layout.tile / 2);

      now = base + holdMs;
      clock = now;
      messageAt = base;
      app.update(clock);

      Date.now = realNow;
      paused = true;
    }
  }
}

function frame() {
  requestAnimationFrame(frame);

  // 按真实时间推进（单帧最多补 120ms）：切后台或掉帧都不会把时间甩出去
  const wall = Date.now();
  if (lastWall && !paused) clock += Math.min(wall - lastWall, 120);
  lastWall = wall;

  // 停住的场景（开局定格、?at= 定格）不要再跑滑动脚本
  if (paused) {
    app.update(clock);
    render.draw(ctx, layout, app.view(clock));
    updateHud();
    return;
  }

  const elapsed = clock - epoch;

  if (!swiped && elapsed >= SWIPE_AT) {
    swiped = true;
    finger.classList.add('swipe');
    phaseEl.textContent = '向左滑动';
  }

  if (!moved && elapsed >= MOVE_AT) {
    moved = true;
    messageAt = clock;
    app.move('left', clock);
  }

  if (freezeAt && elapsed >= freezeAt) {
    clock = epoch + freezeAt;
    paused = true;
  }

  app.update(clock);
  render.draw(ctx, layout, app.view(clock));
  updateHud();
}

function updateHud() {
  if (!messageAt) return;
  const t = clock - messageAt;
  const view = app.view(clock);
  const message = view.message;
  const talk = !!message && message.kind === 'talk';

  // 时间轴按这句话自己的时长切换：淡入 → 停留 → 淡出
  const span = spanOf(message);
  const inMs = span.inMs;
  const blinkMs = span.holdMs;
  const outMs = span.outMs;
  const total = inMs + blinkMs + outMs;

  const progress = Math.max(0, Math.min(1, t / total));
  headEl.style.left = (progress * 100).toFixed(3) + '%';
  alphaEl.textContent = message ? 'α ' + fmt(message.alpha) : 'α —';
  zoneIn.style.width = (inMs / total * 100).toFixed(2) + '%';
  zoneBlink.style.width = (blinkMs / total * 100).toFixed(2) + '%';
  zoneOut.style.width = (outMs / total * 100).toFixed(2) + '%';

  if (!message && t > 0) {
    if (!talk) finished = true;
    phaseEl.textContent = talk ? '台词已消失' : '已消失 · 全程 ' + fmt(total / 1000) + 's';
    document.title = phaseEl.textContent + ' | ' + alphaEl.textContent;
    return;
  }

  if (t < inMs) phaseEl.textContent = (talk ? '台词淡入 · ' : '淡入中 · ') + fmt(t / 1000) + 's';
  else if (t < inMs + blinkMs) phaseEl.textContent = (talk ? '台词亮着 · ' : '停留 · ') + fmt((t - inMs) / 1000) + 's / ' + fmt(blinkMs / 1000) + 's';
  else phaseEl.textContent = (talk ? '台词淡出 · ' : '淡出中 · ') + fmt((t - inMs - blinkMs) / 1000) + 's';
  document.title = phaseEl.textContent + ' | ' + alphaEl.textContent;
}

// 点一下盘面上最大的那块，看它弹一下并冒出台词
function tapBiggest() {
  const tiles = app.state.get().tiles;
  if (!tiles.length) return;
  let top = tiles[0];
  tiles.forEach(function (t) { if (t.v > top.v) top = t; });
  // 演示时钟与真实时钟对一下表，弹性动画才落在预期的位置上
  clock = Date.now();
  app.handleTap(layout.tileX(top.c) + layout.tile / 2, layout.tileY(top.r) + layout.tile / 2);
  messageAt = clock;
}

document.getElementById('replay').addEventListener('click', play);
document.getElementById('tap').addEventListener('click', tapBiggest);

canvas.addEventListener('click', function (event) {
  const rect = canvas.getBoundingClientRect();
  const scale = W / rect.width;
  clock = Date.now();
  app.handleTap((event.clientX - rect.left) * scale, (event.clientY - rect.top) * scale);
  messageAt = clock;
});

Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (btn) {
  btn.addEventListener('click', function () {
    scene = Number(btn.getAttribute('data-scene'));
    Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (other) {
      other.classList.toggle('on', other === btn);
    });
    play();
  });
});
document.addEventListener('visibilitychange', function () {
  if (!document.hidden && finished) play();
});

function fit() {
  const natural = 812 + 16 + 62;
  const scale = Math.max(0.5, Math.min(1, (window.innerHeight - 36) / natural));
  document.getElementById('wrap').style.zoom = scale;
}
window.addEventListener('resize', fit);
fit();

play();
requestAnimationFrame(frame);
</script>
</body>
</html>
`;

fs.writeFileSync(OUT, html);
console.log('written:', OUT, Math.round(html.length / 1024) + 'KB');
