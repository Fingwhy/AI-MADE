/**
 * 根据屏幕尺寸算出所有绘制与点击区域，渲染和输入共用同一份几何数据。
 * 「新游戏」紧贴最高分卡片下方、与卡片同宽同右边界。
 * noticeY 是按钮行与棋盘之间空白带的正中，供合成 2048 的留言使用。
 */

function computeLayout(width, height, safeTop, safeBottom) {
  const margin = Math.round(Math.min(width * 0.05, 22));
  const headerTop = Math.round((safeTop || 20) + 8);
  const titleSize = Math.round(Math.min(36, width * 0.1));
  const cardTop = headerTop + titleSize + 16;
  const cardH = Math.round(Math.min(56, width * 0.15));

  const buttonH = 34;
  const buttonY = cardTop + cardH + 10;
  const contentTop = buttonY + buttonH;

  const tipsY = Math.round(height - (safeBottom || 0) - 24);
  const tipsClockY = tipsY - 32; // 右下角第一行（最上）：当前时间
  const tipsMetaY = tipsY - 16; // 右下角第二行：版本与游戏更新时间
  const tipsTextY = tipsY; // 右下角第三行（最底）：操作说明
  const contentBottom = tipsClockY - 12; // 棋盘可用下边界，给右下角三行文字让位

  const maxBoard = width - margin * 2;
  const available = contentBottom - contentTop - 14; // 底部再留 14，避免棋盘顶到右下角文字
  // 兜底下限不能用宽度的比例：横屏或分屏时高度才是瓶颈，按比例会把棋盘顶到屏幕外
  const minSize = Math.min(Math.round(width * 0.45), Math.round(height * 0.3));
  const size = Math.floor(Math.max(Math.min(maxBoard, available), minSize));

  const boardX = Math.round((width - size) / 2);
  const tipsRight = boardX + size; // 右下角文字与棋盘右边界对齐
  const pad = Math.round(size * 0.032);
  const gap = Math.round(size * 0.032);
  const tile = (size - pad * 2 - gap * 3) / 4;
  const cardGap = 8;
  const cardW = (size - cardGap) / 2;

  const symmetricY = contentTop + Math.max(14, Math.round((contentBottom - contentTop - size) / 2));

  // 合成 2048 时的留言：安放在按钮行与棋盘之间的空白带正中
  const noticeY = Math.round((contentTop + symmetricY) / 2);
  const noticeSize = Math.round(Math.min(16, width * 0.043));

  return {
    width: width,
    height: height,
    margin: margin,
    headerTop: headerTop,
    titleSize: titleSize,
    cardTop: cardTop,
    cardH: cardH,
    cardW: cardW,
    cardGap: cardGap,
    boardTop: symmetricY,
    boardX: boardX,
    boardY: symmetricY,
    size: size,
    pad: pad,
    gap: gap,
    tile: tile,
    tipsY: tipsY,
    tipsTextY: tipsTextY,
    tipsMetaY: tipsMetaY,
    tipsClockY: tipsClockY,
    tipsRight: tipsRight,
    noticeY: noticeY,
    noticeSize: noticeSize,
    button: {
      x: Math.round(boardX + cardW + cardGap),
      y: buttonY,
      w: Math.round(cardW),
      h: buttonH,
    },
    tileX: function tileX(c) {
      return boardX + pad + c * (tile + gap);
    },
    tileY: function tileY(r) {
      return symmetricY + pad + r * (tile + gap);
    },
    overlayButton: {
      x: Math.round(width / 2 - 66),
      y: Math.round(symmetricY + size / 2 + 22),
      w: 132,
      h: 40,
    },
  };
}

function hitTest(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

module.exports = {
  computeLayout: computeLayout,
  hitTest: hitTest,
};
