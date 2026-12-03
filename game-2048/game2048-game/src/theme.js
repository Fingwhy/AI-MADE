/**
 * 配色与字号：与小程序版保持同一套视觉，131072 以上走 tile-mega，不封顶。
 */

const COLORS = {
  bg: '#0f1117',
  board: '#191d26',
  cell: '#232834',
  text: '#f6f2e8',
  muted: '#818c9d',
  mutedDim: '#5c6577',
  panel: '#161a24',
  panelBorder: '#232a37',
  accent: '#f0a144',
  accentText: '#2a1405',
  overlay: 'rgba(9, 12, 18, 0.93)',
  buttonGhost: 'rgba(255,255,255,0.14)',
  notice: '#ffffff',
  noticeGlow: 'rgba(226,236,255,0.85)',
};

const TILE_STYLES = {
  2: { bg: '#ede4d4', fg: '#4b4238' },
  4: { bg: '#ebdcc0', fg: '#4b4238' },
  8: { bg: '#f2b179', fg: '#fffaf3' },
  16: { bg: '#f59563', fg: '#fffaf3' },
  32: { bg: '#f67c5f', fg: '#fffaf3' },
  64: { bg: '#f65e3b', fg: '#fffaf3' },
  128: { bg: '#edcf72', fg: '#fffdf4' },
  256: { bg: '#edcc61', fg: '#fffdf4' },
  512: { bg: '#edc850', fg: '#fffdf4' },
  1024: { bg: '#edc53f', fg: '#fffdf4' },
  2048: { bg: '#edc22e', fg: '#fffdf4' },
  4096: { bg: '#8b5cf6', fg: '#fffdf4' },
  8192: { bg: '#6355d8', fg: '#fffdf4' },
  16384: { bg: '#2f9fd0', fg: '#fffdf4' },
  32768: { bg: '#1f9d6b', fg: '#fffdf4' },
  65536: { bg: '#c65f3d', fg: '#fffdf4' },
  131072: { bg: '#d1477a', fg: '#fffdf4' },
};

const MEGA_STYLE = { bg: '#4d5566', fg: '#fffdf4' };

function tileStyle(value) {
  return TILE_STYLES[value] || MEGA_STYLE;
}

// 深色背景上直接拿方块底色当字色时，深紫、深蓝这类会发闷，按需往白里提一点，色相不变
const INK_MIN_LUMA = 0.72;

function parseHex(hex) {
  const s = String(hex || '').replace('#', '');
  if (s.length === 3) {
    return [parseInt(s[0] + s[0], 16), parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16)];
  }
  if (s.length !== 6) return null;
  const rgb = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  return rgb.some((v) => isNaN(v)) ? null : rgb;
}

function toHex(rgb) {
  return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function liftColor(hex, minLuma) {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const luma = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  const floor = minLuma === undefined ? INK_MIN_LUMA : minLuma;
  if (luma >= floor) return hex;
  const t = (floor - luma) / (1 - luma);
  return toHex(rgb.map((v) => v + (255 - v) * t));
}

// 台词用的字色：方块底色，暗到看不清时朝白色提亮
function noticeInk(value) {
  return liftColor(tileStyle(value).bg);
}

// 位数越多字越小，任意大数都不溢出方块
function tileFontSize(value, tileSize) {
  const length = String(value).length;
  if (length <= 2) return tileSize * 0.52;
  if (length === 3) return tileSize * 0.42;
  if (length === 4) return tileSize * 0.33;
  if (length === 5) return tileSize * 0.27;
  if (length === 6) return tileSize * 0.22;
  return tileSize * 0.18;
}

module.exports = {
  COLORS: COLORS,
  tileStyle: tileStyle,
  tileFontSize: tileFontSize,
  liftColor: liftColor,
  noticeInk: noticeInk,
  INK_MIN_LUMA: INK_MIN_LUMA,
};
