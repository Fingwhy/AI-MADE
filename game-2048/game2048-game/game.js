/**
 * 微信小游戏入口：创建 Canvas、适配像素比、启动主循环。
 */

const { createApp } = require('./src/app.js');

function readScreen() {
  const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
  const width = info.windowWidth || info.screenWidth;
  const height = info.windowHeight || info.screenHeight;
  const dpr = info.pixelRatio || 1;
  const safeTop = info.safeArea && info.safeArea.top ? info.safeArea.top : 20;
  const screenHeight = info.screenHeight || height;
  const safeBottom =
    info.safeArea && typeof info.safeArea.bottom === 'number'
      ? Math.max(0, screenHeight - info.safeArea.bottom)
      : 0;
  return { width: width, height: height, dpr: dpr, safeTop: safeTop, safeBottom: safeBottom };
}

const screen = readScreen();

const canvas = wx.createCanvas();
canvas.width = Math.floor(screen.width * screen.dpr);
canvas.height = Math.floor(screen.height * screen.dpr);

const ctx = canvas.getContext('2d');
ctx.scale(screen.dpr, screen.dpr);

const app = createApp(screen);

// 屏幕旋转 / 分屏时重算布局并重设画布尺寸，否则画面会被拉伸
if (typeof wx.onWindowResize === 'function') {
  wx.onWindowResize(function handleResize() {
    const next = readScreen();
    canvas.width = Math.floor(next.width * next.dpr);
    canvas.height = Math.floor(next.height * next.dpr);
    ctx.setTransform(next.dpr, 0, 0, next.dpr, 0, 0);
    app.resize(next);
  });
}

// 切后台存档、回前台恢复（小游戏进程被回收后重进也走 onShow）
if (typeof wx.onHide === 'function') wx.onHide(function handleHide() { app.onHide(); });
if (typeof wx.onShow === 'function') wx.onShow(function handleShow() { app.onShow(); });

app.start(ctx);
