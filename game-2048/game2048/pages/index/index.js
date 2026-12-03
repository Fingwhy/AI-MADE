const { Game2048 } = require('../../utils/game-2048.js');

const BEST_KEY = 'best-score-2048';
const TILE = 149;
const GAP = 16;
const PAD = 20;
const PITCH = TILE + GAP;
const MOVE_MS = 110;
const SWIPE_MIN = 18;

// 2048 之后继续开新档位配色，131072 以上统一走 tile-mega，不设数值上限
function valueClass(value) {
  return value <= 131072 ? 'tile-' + value : 'tile-mega';
}

// 位数越多字越小，保证任意大数都不溢出方块
function sizeClass(value) {
  const length = String(value).length;
  if (length <= 2) return 'size-lg';
  if (length === 3) return 'size-md';
  if (length === 4) return 'size-sm';
  if (length === 5) return 'size-xs';
  if (length === 6) return 'size-2xs';
  return 'size-3xs';
}

function touchPoint(touch) {
  const x = typeof touch.clientX === 'number' ? touch.clientX : touch.pageX;
  const y = typeof touch.clientY === 'number' ? touch.clientY : touch.pageY;
  return { x: x, y: y };
}

Page({
  data: {
    score: 0,
    best: 0,
    tiles: [],
    bgCells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    overlay: '',
    topTile: 0,
  },

  onLoad() {
    this.game = new Game2048();
    this.locked = false;
    this.maxSeen = this.game.maxTile();
    this.animFlip = 0;
    this.startPoint = null;
    this.timer = null;

    let best = 0;
    try {
      best = Number(wx.getStorageSync(BEST_KEY)) || 0;
    } catch (error) {
      best = 0;
    }
    this.storedBest = best;

    this.setData({
      best: best,
      topTile: this.maxSeen,
      tiles: this.withSpawnAnimation(this.renderTiles(this.game.tiles)),
    });
  },

  onUnload() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  },

  renderTiles(tiles) {
    return tiles.map((tile) => ({
      id: tile.id,
      v: tile.v,
      x: PAD + tile.c * PITCH,
      y: PAD + tile.r * PITCH,
      cls: valueClass(tile.v),
      size: sizeClass(tile.v),
      anim: '',
      z: 2,
    }));
  },

  withSpawnAnimation(tiles) {
    this.animFlip = this.animFlip ? 0 : 1;
    const suffix = this.animFlip ? 'b' : 'a';
    return tiles.map((tile) => ({
      id: tile.id,
      v: tile.v,
      x: tile.x,
      y: tile.y,
      cls: tile.cls,
      size: tile.size,
      anim: 'pop-' + suffix,
      z: 3,
    }));
  },

  onTouchStart(event) {
    const touch = event.touches && event.touches[0];
    if (!touch) return;
    const point = touchPoint(touch);
    this.startPoint = { x: point.x, y: point.y };
  },

  onTouchEnd(event) {
    if (!this.startPoint) return;
    const touch = event.changedTouches && event.changedTouches[0];
    const start = this.startPoint;
    this.startPoint = null;
    if (!touch) return;

    const point = touchPoint(touch);
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      this.handleMove(dx > 0 ? 'right' : 'left');
    } else {
      this.handleMove(dy > 0 ? 'down' : 'up');
    }
  },

  handleMove(direction) {
    if (this.locked || this.data.overlay) return;

    const game = this.game;
    const before = game.snapshot();
    const plan = game.move(direction);
    if (!plan) return;

    this.locked = true;

    const positionById = {};
    plan.moves.forEach((item) => {
      positionById[item.id] = item;
    });
    plan.vanish.forEach((item) => {
      positionById[item.id] = item;
    });
    const removedById = {};
    plan.removed.forEach((id) => {
      removedById[id] = true;
    });

    const stageOne = before.tiles.map((tile) => {
      const target = positionById[tile.id] || tile;
      return {
        id: tile.id,
        v: tile.v,
        x: PAD + target.c * PITCH,
        y: PAD + target.r * PITCH,
        cls: valueClass(tile.v),
        size: sizeClass(tile.v),
        anim: '',
        z: removedById[tile.id] ? 1 : 2,
      };
    });

    const best = Math.max(this.data.best, game.score);
    this.setData({
      tiles: stageOne,
      score: game.score,
      best: best,
    });
    this.commitBest(best);

    if (plan.gained > 0) {
      try {
        wx.vibrateShort({ type: 'light' });
      } catch (error) {
        // 部分机型不支持震动，忽略即可
      }
    }

    this.timer = setTimeout(() => {
      this.timer = null;
      this.finishMove(plan);
    }, MOVE_MS);
  },

  finishMove(plan) {
    const game = this.game;
    this.animFlip = this.animFlip ? 0 : 1;
    const suffix = this.animFlip ? 'b' : 'a';
    const mergedById = {};
    plan.merges.forEach((item) => {
      mergedById[item.id] = true;
    });
    const spawnId = plan.spawn ? plan.spawn.id : -1;

    const tiles = game.tiles.map((tile) => {
      let anim = '';
      if (tile.id === spawnId) anim = 'pop-' + suffix;
      else if (mergedById[tile.id]) anim = 'merge-' + suffix;
      return {
        id: tile.id,
        v: tile.v,
        x: PAD + tile.c * PITCH,
        y: PAD + tile.r * PITCH,
        cls: valueClass(tile.v),
        size: sizeClass(tile.v),
        anim: anim,
        z: anim ? 3 : 2,
      };
    });

    const best = Math.max(this.data.best, game.score);
    const top = game.maxTile();
    const patch = {
      tiles: tiles,
      score: game.score,
      best: best,
      topTile: top,
    };

    if (top > this.maxSeen) {
      this.maxSeen = top;
      if (top >= 2048) this.celebrate(top);
    }
    if (!game.canMove()) patch.overlay = 'lose';

    this.setData(patch);
    this.commitBest(best);
    this.locked = false;
  },

  commitBest(best) {
    if (best <= this.storedBest) return;
    this.storedBest = best;
    try {
      wx.setStorageSync(BEST_KEY, best);
    } catch (error) {
      // 存储失败不影响游戏进行
    }
  },

  handleRestart() {
    if (this.game.score > 0) {
      wx.showModal({
        title: '重新开始',
        content: '当前进度会丢失，确定重新开始吗？',
        confirmText: '重新开始',
        cancelText: '继续游戏',
        success: (res) => {
          if (res.confirm) this.restart();
        },
      });
      return;
    }
    this.restart();
  },

  handleRestartNow() {
    this.restart();
  },

  celebrate(value) {
    try {
      wx.showToast({ title: '达成 ' + value + '！继续挑战', icon: 'none', duration: 1400 });
    } catch (error) {
      // 提示失败不影响继续游戏
    }
  },

  restart() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.game.reset();
    this.locked = false;
    this.maxSeen = this.game.maxTile();
    this.startPoint = null;
    this.setData({
      tiles: this.withSpawnAnimation(this.renderTiles(this.game.tiles)),
      score: 0,
      topTile: this.game.maxTile(),
      overlay: '',
    });
  },

  noop() {},
});
