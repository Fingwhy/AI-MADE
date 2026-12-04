/**
 * 台词清晰度对比页：针对「手机上刚出现时特别模糊」这一次的问题。
 *
 * 结论：熄灭辉光不是根本原因，把「呼吸亮度」当 globalAlpha 去画实心字才是。
 * 闪烁低谷时 alpha 只有 0.35，整句话连实心层一起变成 35% 透明，
 * 笔画和深色底一混就没有实心感了。
 *
 * 这里把「呼吸低谷」那一刻的旧画法 / 新画法并排画出来，并附带 2.6 倍放大。
 * 只是临时诊断工具，不参与打包。
 */

const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..', '..', 'game2048-game');

function read(dir, name) {
  return fs.readFileSync(path.join(ROOT, dir, name), 'utf8');
}

const sources = {
  'theme.js': read('src', 'theme.js'),
};

const html = `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<title>台词清晰度对比</title>
<style>
  html, body { margin: 0; background: #0f1117; color: #f6f2e8;
    font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; }
  .wrap { padding: 16px 12px 28px; }
  h1 { font-size: 15px; font-weight: 600; margin: 0 0 4px; }
  p.note { font-size: 11px; color: #818c9d; margin: 0 0 16px; line-height: 1.6; }
  .row { margin-bottom: 18px; }
  .label { font-size: 11px; color: #818c9d; margin-bottom: 6px; }
  .label b { color: #f0a144; font-weight: 600; }
  canvas { display: block; width: 100%; border-radius: 8px; background: #191d26; }
  .scale { font-size: 10px; color: #5c6577; margin-top: 4px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>呼吸低谷时的台词：旧画法 vs 新画法</h1>
  <p class="note">两边都是「闪烁最低点」那一帧（alpha = 0.35），辉光强度完全一样。差别只在实心字吃不吃这个 alpha。</p>

  <div class="row">
    <div class="label"><b>旧画法</b>：整段文字统一 globalAlpha = 0.35，实心层也一起变半透明</div>
    <canvas id="old"></canvas>
    <div class="scale">字只有 35% 不透明 → 笔画和深色底混在一起，看着发灰、发糊</div>
  </div>

  <div class="row">
    <div class="label"><b>新画法</b>：辉光层吃 alpha = 0.35，实心字恒为 1.0</div>
    <canvas id="next"></canvas>
    <div class="scale">光晕照样明暗呼吸，但字始终是实心的 → 任何时刻都读得清</div>
  </div>

  <div class="row">
    <div class="label">笔画边缘放大 2.6 倍</div>
    <canvas id="zoom"></canvas>
    <div class="scale">左边旧画法，右边新画法。旧画法的笔画中间能透出背景色</div>
  </div>

  <h1 style="margin-top:26px">辉光强度：2.1.3 的 0.5×字号 vs 现在的 0.22×字号</h1>
  <p class="note">2.1.3 已经把实心字单独画了一层，但辉光半径还是字号的一半。真机上 DPR 2~3，那半层光会被放大成一片雾，压在字上就是「光效太强」。</p>

  <div class="row">
    <div class="label"><b>2.1.3</b>：shadowBlur = 字号 × 0.5</div>
    <canvas id="glowOld"></canvas>
    <div class="scale">光晕铺得很开，字被包在一团亮雾里，边缘发毛</div>
  </div>

  <div class="row">
    <div class="label"><b>现在</b>：shadowBlur = 字号 × 0.22</div>
    <canvas id="glowNext"></canvas>
    <div class="scale">只在字背后托一层，笔画边界清楚，仍然是「亮着的」</div>
  </div>

  <div class="row">
    <div class="label">同样放大 2.6 倍看边缘</div>
    <canvas id="glowZoom"></canvas>
    <div class="scale">左边 2.1.3 的雾、右边现在的干净边缘</div>
  </div>
</div>
<script>
const sources = ${JSON.stringify(sources)};
const cache = {};
function load(name) {
  if (!cache[name]) {
    const module = { exports: {} };
    new Function('module', 'exports', 'require', sources[name])(module, module.exports, () => ({}));
    cache[name] = module.exports;
  }
  return cache[name];
}
const theme = load('theme.js');

const TEXT = '你好呀，我是[2]，以后我们会经常见到';
const INK = theme.noticeInk(2);
const GLOW = INK;
const DPR = Math.min(3, window.devicePixelRatio || 1);
// 闪烁低谷的亮度，和 app.js 里的 MESSAGE_BLINK_FLOOR 一致
const FLOOR = 0.35;

function setup(id, cssW, cssH) {
  const cv = document.getElementById(id);
  cv.width = Math.round(cssW * DPR);
  cv.height = Math.round(cssH * DPR);
  cv.style.height = cssH + 'px';
  const ctx = cv.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = '#191d26';
  ctx.fillRect(0, 0, cssW, cssH);
  return { ctx, cssW, cssH };
}

// mode: 'old'  = 2.1.3 及以前：辉光半径 0.5×字号，且实心字也吃 alpha
//       'next' = 2.1.4：辉光压到 0.22×字号，只有辉光吃 alpha，实心字恒 1
function paint(ctx, cx, y, fontSize, mode) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + fontSize + 'px sans-serif';
  ctx.fillStyle = INK;
  ctx.shadowColor = GLOW;
  const x = Math.round(cx);
  const old = mode === 'old';
  const glowBlur = fontSize * (old ? 0.5 : 0.22) * (0.3 + 0.7 * FLOOR);

  ctx.globalAlpha = FLOOR;
  ctx.shadowBlur = glowBlur;
  ctx.fillText(TEXT, x, y);

  ctx.globalAlpha = old ? FLOOR : 1;
  ctx.shadowBlur = 0;
  ctx.fillText(TEXT, x, y);
  ctx.restore();
}

const oldBox = setup('old', 351, 74);
paint(oldBox.ctx, oldBox.cssW / 2, 37, 13, 'old');

const nextBox = setup('next', 351, 74);
paint(nextBox.ctx, nextBox.cssW / 2, 37, 13, 'next');

// 放大对比：左右两块，各自把字的中间一段放大 2.6 倍铺满
const zoom = document.getElementById('zoom');
const ZW = 351, ZH = 96, FACTOR = 2.6, HALF = (ZW - 6) / 2;
zoom.width = Math.round(ZW * DPR);
zoom.height = Math.round(ZH * DPR);
zoom.style.height = ZH + 'px';
const zctx = zoom.getContext('2d');
zctx.setTransform(DPR, 0, 0, DPR, 0, 0);
zctx.fillStyle = '#191d26';
zctx.fillRect(0, 0, ZW, ZH);

function paintZoomed(mode, originX) {
  zctx.save();
  zctx.beginPath();
  zctx.rect(originX, 0, HALF, ZH);
  zctx.clip();
  zctx.fillStyle = '#191d26';
  zctx.fillRect(originX, 0, HALF, ZH);
  zctx.translate(originX + HALF / 2, ZH / 2);
  zctx.scale(FACTOR, FACTOR);
  paint(zctx, 0, 0, 13, mode);
  zctx.restore();
}
paintZoomed('old', 0);
paintZoomed('next', HALF + 6);

zctx.strokeStyle = 'rgba(255,255,255,0.16)';
zctx.beginPath();
zctx.moveTo(HALF + 3, 0);
zctx.lineTo(HALF + 3, ZH);
zctx.stroke();

// 辉光强度对比：只在半径上不同，实心字都是满的（看「光」本身）
function paintGlow(ctx, cx, y, fontSize, blurRatio) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + fontSize + 'px sans-serif';
  ctx.fillStyle = INK;
  ctx.shadowColor = GLOW;
  const x = Math.round(cx);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = fontSize * blurRatio;
  ctx.fillText(TEXT, x, y);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.fillText(TEXT, x, y);
  ctx.restore();
}

const glowOldBox = setup('glowOld', 351, 74);
paintGlow(glowOldBox.ctx, glowOldBox.cssW / 2, 37, 13, 0.5);

const glowNextBox = setup('glowNext', 351, 74);
paintGlow(glowNextBox.ctx, glowNextBox.cssW / 2, 37, 13, 0.22);

const glowZoom = document.getElementById('glowZoom');
glowZoom.width = Math.round(ZW * DPR);
glowZoom.height = Math.round(ZH * DPR);
glowZoom.style.height = ZH + 'px';
const gzctx = glowZoom.getContext('2d');
gzctx.setTransform(DPR, 0, 0, DPR, 0, 0);
gzctx.fillStyle = '#191d26';
gzctx.fillRect(0, 0, ZW, ZH);

function paintGlowZoom(blurRatio, originX) {
  gzctx.save();
  gzctx.beginPath();
  gzctx.rect(originX, 0, HALF, ZH);
  gzctx.clip();
  gzctx.fillStyle = '#191d26';
  gzctx.fillRect(originX, 0, HALF, ZH);
  gzctx.translate(originX + HALF / 2, ZH / 2);
  gzctx.scale(FACTOR, FACTOR);
  paintGlow(gzctx, 0, 0, 13, blurRatio);
  gzctx.restore();
}
paintGlowZoom(0.5, 0);
paintGlowZoom(0.22, HALF + 6);

gzctx.strokeStyle = 'rgba(255,255,255,0.16)';
gzctx.beginPath();
gzctx.moveTo(HALF + 3, 0);
gzctx.lineTo(HALF + 3, ZH);
gzctx.stroke();
</script>
</body>
</html>
`;

fs.writeFileSync(path.join(__dirname, 'glow-compare.html'), html);
console.log('written:', path.join(__dirname, 'glow-compare.html'));
