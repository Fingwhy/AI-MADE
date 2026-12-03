/**
 * 视觉预览构建器：把 src/ 下真实的 layout / theme / render 内联进一个 HTML，
 * 在浏览器里按单场景绘制，用来核对像素位置与观感。
 * 只做验收，不参与小程序上传（在 game2048-game 目录之外）。
 *
 * 用法：notice-preview.html#a | #b | #c
 */

const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..', 'game2048-game', 'src');
const OUT = path.join(__dirname, 'notice-preview.html');

function read(name) {
  return fs.readFileSync(path.join(SRC, name), 'utf8');
}

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>2048 留言预览</title>
<style>
  html, body { margin: 0; background: #11141a; }
  body { display: inline-block; }
  canvas { display: block; }
  #diag { color: #8b95a6; font: 11px/1.6 ui-monospace, monospace; padding: 8px 12px; white-space: pre; }
</style>
</head>
<body>
<canvas id="stage"></canvas>
<pre id="diag"></pre>
<script>
const sources = {
  'theme.js': ${JSON.stringify(read('theme.js'))},
  'meta.js': ${JSON.stringify(read('meta.js'))},
  'layout.js': ${JSON.stringify(read('layout.js'))},
  'lines.js': ${JSON.stringify(read('lines.js'))},
  'render.js': ${JSON.stringify(read('render.js'))}
};

const cache = {};
function load(name) {
  if (cache[name]) return cache[name].exports;
  const module = { exports: {} };
  cache[name] = module;
  const req = (p) => load(p.replace('./', ''));
  new Function('module', 'exports', 'require', sources[name])(module, module.exports, req);
  return module.exports;
}

const theme = load('theme.js');
const { computeLayout } = load('layout.js');
const render = load('render.js');

const BOARD = [
  [2, 4, 8, 16],
  [32, 64, 128, 256],
  [512, 1024, 2048, 0],
  [0, 0, 0, 0],
];

const SCENES = {
  a: { w: 375, h: 812, top: 44, bottom: 34, alpha: 1, offset: 0, note: '375x812 呼吸最亮' },
  b: { w: 375, h: 812, top: 44, bottom: 34, alpha: 0.38, offset: 0, note: '375x812 呼吸最暗' },
  c: { w: 320, h: 568, top: 20, bottom: 0, alpha: 1, offset: 0, note: '320x568 最窄空白带' },
  d: { w: 320, h: 568, top: 20, bottom: 0, alpha: 0.38, offset: 0, note: '320x568 最暗' },
  // 16384 这一句最长（12 字），单看它在各尺寸下会不会顶到两边
  e: { w: 375, h: 812, top: 44, bottom: 34, alpha: 1, offset: 0, long: true, note: '375x812 16384 最长句' },
  f: { w: 320, h: 568, top: 20, bottom: 0, alpha: 1, offset: 0, long: true, note: '320x568 16384 最长句' },
  g: { w: 812, h: 375, top: 20, bottom: 0, alpha: 1, offset: 0, long: true, note: '812x375 横屏 16384 最长句' },
};

const LONG_TEXT = '人面不知何处去，桃花依旧笑春风';

const key = (location.hash || '').slice(1) || new URLSearchParams(location.search).get('v') || 'a';
const cfg = SCENES[key] || SCENES.a;

const dpr = Number(new URLSearchParams(location.search).get('dpr') || 2);
const canvas = document.getElementById('stage');
canvas.style.width = cfg.w + 'px';
canvas.style.height = cfg.h + 'px';
canvas.width = cfg.w * dpr;
canvas.height = cfg.h * dpr;

const ctx = canvas.getContext('2d');
ctx.scale(dpr, dpr);

const layout = computeLayout(cfg.w, cfg.h, cfg.top, cfg.bottom);
const tiles = [];
BOARD.forEach((row, r) => {
  row.forEach((v, c) => {
    if (v) tiles.push({ v: v, x: layout.tileX(c), y: layout.tileY(r), scale: 1, alpha: 1 });
  });
});

render.draw(ctx, layout, {
  score: 20480,
  best: 31120,
  topTile: cfg.long ? 16384 : 2048,
  tiles: tiles,
  overlay: '',
  clock: cfg.clock || '10:46',
  message: cfg.long
    ? { text: LONG_TEXT, alpha: cfg.alpha, offset: cfg.offset, glow: cfg.alpha, color: theme.noticeInk(16384) }
    : { text: '或许，一切都有尽头', alpha: cfg.alpha, offset: cfg.offset, glow: cfg.alpha, color: theme.noticeInk(2048) },
});

// 取文字区域最亮像素，确认颜色真的落到了画布上
const bandTop = layout.button.y + layout.button.h;
const bandBottom = layout.boardY;
const box = ctx.getImageData(0, Math.max(0, bandTop) * dpr, cfg.w * dpr, Math.max(1, (bandBottom - bandTop)) * dpr);
let brightest = { l: -1, hex: '-', x: 0, y: 0 };
for (let i = 0; i < box.data.length; i += 4) {
  const r = box.data[i], g = box.data[i + 1], b = box.data[i + 2];
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (l > brightest.l) {
    brightest = { l: Math.round(l), hex: '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('') };
  }
}

document.getElementById('diag').textContent =
  cfg.note +
  '\\nnoticeY=' + layout.noticeY + '  noticeSize=' + layout.noticeSize +
  '\\nblank band=' + bandTop + '..' + bandBottom + ' (h=' + (bandBottom - bandTop) + ')' +
  '\\nboard=' + layout.size + ' @ ' + layout.boardX + ',' + layout.boardY +
  '\\ntips=' + layout.tipsTextY + '/' + layout.tipsMetaY + '/' + layout.tipsClockY +
  '\\nbrightest pixel in band=' + brightest.hex + ' (luma ' + brightest.l + ')';

document.title = cfg.note + ' | y=' + layout.noticeY + ' | ' + brightest.hex;
</script>
</body>
</html>
`;

fs.writeFileSync(OUT, html);
console.log('written:', OUT);
