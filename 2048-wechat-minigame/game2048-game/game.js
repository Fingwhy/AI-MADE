/**
 * 微信小游戏入口：创建 Canvas、适配像素比、启动主循环。
 *
 * 清晰度要点：手机 DPR 常常是 2.75、3.5 这种非整数。
 * 主 canvas 必须按「逻辑尺寸 × DPR」铺满屏幕，否则被拉伸只会更糊；
 * 真正要治的是字形落点——逻辑坐标 15.3px 乘 2.75 得到 42.08 物理像素，
 * 笔画就骑在像素缝上被抗锯齿摊平。
 * 所以这里把真实比例交给 app，由渲染层把字号、坐标吸附到整数物理像素。
 */

const { createApp } = require('./src/app.js');

// DPR 上限：再高也看不出差别，反而吃显存、拖帧率
const MAX_DPR = 3;

function readScreen() {
  const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
  const width = info.windowWidth || info.screenWidth;
  const height = info.windowHeight || info.screenHeight;
  const dpr = Math.min(info.pixelRatio || 1, MAX_DPR);
  const safeTop = info.safeArea && info.safeArea.top ? info.safeArea.top : 20;
  const screenHeight = info.screenHeight || height;
  const safeBottom =
    info.safeArea && typeof info.safeArea.bottom === 'number'
      ? Math.max(0, screenHeight - info.safeArea.bottom)
      : 0;
  return { width: width, height: height, dpr: dpr, safeTop: safeTop, safeBottom: safeBottom };
}

// 画布物理尺寸 = 逻辑尺寸 × DPR（必须铺满，不能被拉伸）；
// 返回真正生效的缩放系数，供 app 把字号/坐标吸附到整数物理像素。
function fitCanvas(target, screen) {
  const dpr = screen.dpr || 1;
  const pxWidth = Math.round(screen.width * dpr);
  const pxHeight = Math.round(screen.height * dpr);
  target.width = pxWidth;
  target.height = pxHeight;
  const scaleX = pxWidth / screen.width;
  const scaleY = screen.height > 0 ? pxHeight / screen.height : scaleX;
  return { scaleX: scaleX, scaleY: scaleY, dpr: dpr };
}

const screen = readScreen();

const canvas = wx.createCanvas();
const fit = fitCanvas(canvas, screen);

const ctx = canvas.getContext('2d');
ctx.setTransform(fit.scaleX, 0, 0, fit.scaleY, 0, 0);

// 把「实际生效的缩放系数」交给 app：标称 dpr 2.75 与 canvas.width / 逻辑宽（1031/375）
// 并不完全相等，只有按真实系数吸附，逻辑坐标乘上去才真正落在整数物理像素上。
const app = createApp(Object.assign({}, screen, { scale: fit.scaleX }));

// 屏幕旋转 / 分屏时重算布局并重设画布尺寸，否则画面会被拉伸
if (typeof wx.onWindowResize === 'function') {
  wx.onWindowResize(function handleResize() {
    const next = readScreen();
    const nextFit = fitCanvas(canvas, next);
    ctx.setTransform(nextFit.scaleX, 0, 0, nextFit.scaleY, 0, 0);
    app.resize(Object.assign({}, next, { scale: nextFit.scaleX }));
  });
}

// 切后台存档、回前台恢复（小游戏进程被回收后重进也走 onShow）
if (typeof wx.onHide === 'function') wx.onHide(function handleHide() { app.onHide(); });
if (typeof wx.onShow === 'function') wx.onShow(function handleShow() { app.onShow(); });

app.start(ctx);
