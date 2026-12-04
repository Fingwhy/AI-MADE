/**
 * 纯绘制层：只读取 view 数据往 canvas 上画，不改任何游戏状态。
 * 布局由调用方传入，切成窗口大小变化时直接换掉即可。
 */

const theme = require('./theme.js');
const meta = require('./meta.js');

const COLORS = theme.COLORS;

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, color) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawBackground(ctx, layout) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
}

function drawHeader(ctx, layout) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = COLORS.text;
  ctx.font = 'bold ' + layout.titleSize + 'px sans-serif';
  ctx.fillText('2048', layout.boardX, layout.headerTop + layout.titleSize);
}

function drawNewGameButton(ctx, layout) {
  const btn = layout.button;
  fillRoundRect(ctx, btn.x, btn.y, btn.w, btn.h, btn.h / 2, 'rgba(255,255,255,0.07)');
  roundRect(ctx, btn.x, btn.y, btn.w, btn.h, btn.h / 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#d6dceb';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('新游戏', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
}

function drawScoreCards(ctx, layout, view) {
  const cards = [
    { x: layout.boardX, label: '得分', value: view.score },
    { x: layout.boardX + layout.cardW + layout.cardGap, label: '最高分', value: view.best },
  ];

  cards.forEach((card) => {
    fillRoundRect(ctx, card.x, layout.cardTop, layout.cardW, layout.cardH, 12, COLORS.panel);
    roundRect(ctx, card.x, layout.cardTop, layout.cardW, layout.cardH, 12);
    ctx.strokeStyle = COLORS.panelBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COLORS.muted;
    ctx.font = '11px sans-serif';
    ctx.fillText(card.label, card.x + 14, layout.cardTop + 20);

    ctx.fillStyle = COLORS.text;
    const valueSize = String(card.value).length > 6 ? 20 : 24;
    ctx.font = 'bold ' + valueSize + 'px sans-serif';
    ctx.fillText(String(card.value), card.x + 14, layout.cardTop + layout.cardH - 12);
  });
}

function drawBoard(ctx, layout) {
  fillRoundRect(ctx, layout.boardX, layout.boardY, layout.size, layout.size, 18, COLORS.board);

  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      fillRoundRect(
        ctx,
        layout.tileX(c),
        layout.tileY(r),
        layout.tile,
        layout.tile,
        Math.max(6, layout.tile * 0.09),
        COLORS.cell
      );
    }
  }
}

function drawTiles(ctx, layout, tiles) {
  const base = layout.tile;
  const radius = Math.max(6, base * 0.09);
  const snap = typeof layout.snap === 'function' ? layout.snap : function (v) { return Math.round(v); };
  const snapFont = typeof layout.snapFont === 'function' ? layout.snapFont : function (v) { return Math.round(v); };

  tiles.forEach((tile) => {
    const scale = tile.scale === undefined ? 1 : tile.scale;
    const alpha = tile.alpha === undefined ? 1 : tile.alpha;
    if (scale <= 0.01 || alpha <= 0.01) return;

    const w = base * scale;
    const x = tile.x + (base - w) / 2;
    const y = tile.y + (base - w) / 2;
    const style = theme.tileStyle(tile.v);

    // 正在说话的那一块：在它外面罩一圈白亮的光。
    // 光必须画在方块之前，否则会被不透明的底盖住，只剩边上一圈毛刺。
    // 用白色而不是方块自身的颜色——棋盘是深色，任何底色铺上去都会被吞掉，
    // 只有白边在深底上始终有对比度。外圈再叠两圈逐层变淡的描边，
    // 因为手机上的模糊半径会被 DPR 吃掉，光靠 shadowBlur 看不出层次。
    if (tile.speak > 0.01) {
      const halo = Math.max(2, base * 0.05);
      const lit = 0.25 + 0.75 * tile.speak;

      ctx.save();
      ctx.globalAlpha = alpha * lit;
      ctx.strokeStyle = COLORS.notice;
      ctx.lineWidth = Math.max(5, base * 0.1);
      ctx.shadowColor = COLORS.noticeGlow;
      ctx.shadowBlur = halo * 6;
      roundRect(ctx, x, y, w, w, radius * scale);
      ctx.stroke();

      ctx.shadowBlur = halo * 2;
      ctx.globalAlpha = alpha * lit * 0.7;
      ctx.lineWidth = Math.max(3, base * 0.05);
      roundRect(ctx, x, y, w, w, radius * scale);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.globalAlpha = alpha * lit * 0.35;
      ctx.lineWidth = Math.max(1.5, base * 0.022);
      roundRect(ctx, x, y, w, w, radius * scale);
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = alpha;
    }

    ctx.globalAlpha = alpha;
    fillRoundRect(ctx, x, y, w, w, radius * scale, style.bg);

    if (scale > 0.45) {
      // 字号吸附到整数物理像素：canvas 对非整数字号会自己栅格化，笔画容易发虚；
      // 坐标同样吸附，字才落在像素格上，真机上明显更实
      const raw = theme.tileFontSize(tile.v, base) * scale;
      const fontSize = snapFont(raw);
      ctx.fillStyle = style.fg;
      ctx.font = 'bold ' + fontSize + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(tile.v), snap(x + w / 2), snap(y + w / 2 + 1));
    }
    ctx.globalAlpha = 1;
  });
}

// 句子太长时自动缩字，保证再长的文案也留在棋盘宽度以内（9px 只是兜底，现有文案用不到）
function noticeFontSize(layout, text) {
  const maxWidth = layout.size - 28;
  const length = String(text).length || 1;
  const base = layout.noticeSize;
  const fitted = Math.floor(maxWidth / length);
  return Math.max(9, Math.min(base, fitted));
}

// 合成里程碑 / 点击方块的台词：落在按钮行与棋盘之间的空白带正中。
// 颜色与辉光取这句话所属方块本体的底色（message.color），没有就退回默认白色。
//
// 清晰度是关键：真机上 DPR 通常 2~3，shadowBlur 会跟着放大成一团雾，
// 于是分成两笔——先画一层很薄的辉光，再压一层完全不带阴影的实心字。
// 只画辉光层的话笔画边缘永远是虚的，那才是手机上「看不清」的真凶。
//
// 还有一处更要命的：不能拿「呼吸亮度」当 globalAlpha 去画实心字。
// 闪烁低谷时 alpha 只有 0.35，整句话连实心层一起变成 35% 透明，
// 笔画和深色底一混就没有实心感了。所以辉光层吃 alpha，
// 实心字吃 message.ink（淡入淡出才衰减，呼吸期间恒为 1）。
function drawMessage(ctx, layout, message) {
  if (!message || message.alpha <= 0.01) return;
  const offset = message.offset || 0;
  const glow = message.glow === undefined ? message.alpha : message.glow;
  // 没有 ink 就当作「字是实心的」：这是安全默认值。
  // 若退回用 alpha，任何忘了传 ink 的调用方都会重现「呼吸低谷整句发灰」的老问题。
  const inkAlpha = message.ink === undefined ? 1 : message.ink;
  const snap = typeof layout.snap === 'function' ? layout.snap : function (v) { return Math.round(v); };
  const snapFont = typeof layout.snapFont === 'function' ? layout.snapFont : function (v) { return Math.round(v); };
  // 字号吸附到整数物理像素：非整数字号会让 canvas 自己栅格化字形，笔画粗细不匀
  const fontSize = snapFont(noticeFontSize(layout, message.text));
  // 坐标同样吸附，避免基线骑在物理像素缝上
  const x = snap(layout.width / 2);
  const y = snap(layout.noticeY + offset);
  const ink = message.color || COLORS.notice;
  // 有方块底色时辉光也用同一个颜色；没指定就沿用原来的冷白辉光，柔和一些
  const glowColor = message.color || COLORS.noticeGlow;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + fontSize + 'px sans-serif';
  ctx.fillStyle = ink;

  // 第一笔：一点点光晕。只为了在深色底上「托」一下字，不再自成一层雾。
  // 半径压到字号的两成，随呼吸轻微起伏；再大就盖回字上了。
  ctx.globalAlpha = message.alpha;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = fontSize * 0.22 * (0.3 + 0.7 * glow);
  ctx.fillText(message.text, x, y);

  // 第二笔：关掉阴影重画一遍，这一遍才是玩家真正读的字
  ctx.globalAlpha = inkAlpha;
  ctx.shadowBlur = 0;
  ctx.fillText(message.text, x, y);

  ctx.restore();
  ctx.globalAlpha = 1;
}

// 右下角三行，自上而下：当前时间 / 版本与更新时间 / 操作说明，右对齐到棋盘右边界。
// 版本号放在最前面，方便一眼确认手机上跑的是哪一版。
function drawTips(ctx, layout, view) {
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';

  // 第一行：当前时间，比下面两行亮一点、大一点，一眼能看到
  if (view && view.clock) {
    ctx.fillStyle = COLORS.muted;
    ctx.font = '12px sans-serif';
    ctx.fillText('当前时间 ' + view.clock, layout.tipsRight, layout.tipsClockY);
  }

  ctx.fillStyle = COLORS.mutedDim;
  ctx.font = '11px sans-serif';
  ctx.fillText('v' + meta.VERSION + ' · 游戏更新时间：' + meta.UPDATE_DATE, layout.tipsRight, layout.tipsMetaY);

  ctx.fillStyle = COLORS.mutedDim;
  ctx.font = '11px sans-serif';
  ctx.fillText('滑动屏幕移动方块，相同数字相撞即合并', layout.tipsRight, layout.tipsTextY);
}

function drawOverlay(ctx, layout, view) {
  fillRoundRect(ctx, layout.boardX, layout.boardY, layout.size, layout.size, 18, COLORS.overlay);

  const cx = layout.width / 2;
  const cy = layout.boardY + layout.size / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.text;
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('无处可移', cx, cy - 34);

  ctx.fillStyle = COLORS.muted;
  ctx.font = '13px sans-serif';
  ctx.fillText('本局得分 ' + view.score + '  ·  最大方块 ' + view.topTile, cx, cy - 6);

  const btn = layout.overlayButton;
  fillRoundRect(ctx, btn.x, btn.y, btn.w, btn.h, btn.h / 2, COLORS.accent);
  ctx.fillStyle = COLORS.accentText;
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('再来一局', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
}

function draw(ctx, layout, view) {
  drawBackground(ctx, layout);

  // 合成时的画面震动：整块内容顺着滑动方向甩一下再弹回来，背景不跟着动，
  // 这样看起来像「内容被这一下推过去又弹回来」，而不是「屏幕在无规律地晃」。
  // 位移要吸附到整数物理像素——2.1.6 花了不少功夫才把文字从半像素上拉回来，
  // 这里要是不吸附，震动那 200ms 里字会重新糊掉。
  const snap = typeof layout.snap === 'function' ? layout.snap : function (v) { return Math.round(v); };
  const shake = view.shake || { x: 0, y: 0 };
  const shakeX = snap(shake.x || 0);
  const shakeY = snap(shake.y || 0);
  if (shakeX || shakeY) {
    ctx.save();
    ctx.translate(shakeX, shakeY);
  }

  drawHeader(ctx, layout);
  drawScoreCards(ctx, layout, view);
  drawNewGameButton(ctx, layout);
  drawBoard(ctx, layout);
  drawTiles(ctx, layout, view.tiles);
  if (view.message) drawMessage(ctx, layout, view.message);
  drawTips(ctx, layout, view);

  if (shake) ctx.restore();
  if (view.overlay) drawOverlay(ctx, layout, view);
}

module.exports = {
  draw: draw,
  roundRect: roundRect,
};
