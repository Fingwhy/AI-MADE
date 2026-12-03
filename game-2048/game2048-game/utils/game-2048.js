/**
 * 2048 核心逻辑（纯数据，不依赖微信 API）
 * 页面与本地测试都通过 require 复用同一份实现。
 */

const SIZE = 4;

const DIRECTIONS = {
  left: { axis: 'row', reverse: false },
  right: { axis: 'row', reverse: true },
  up: { axis: 'col', reverse: false },
  down: { axis: 'col', reverse: true },
};

function clampIndex(value, max) {
  const index = Math.floor(value);
  if (!Number.isFinite(index) || index < 0) return 0;
  return index >= max ? max - 1 : index;
}

function Game2048(options) {
  const opts = options || {};
  this.size = SIZE;
  this.random = typeof opts.random === 'function' ? opts.random : Math.random;
  // 开局固定发牌，例如 [2, 2] 就是「开局两个 2」；不传则按标准 2048 随机 2 或 4。
  // 记在实例上，重开时 reset() 不带参数也会继续沿用。
  this.startValues = Array.isArray(opts.startValues) ? opts.startValues.slice() : null;
  this.reset();
}

Game2048.prototype.reset = function reset() {
  this.tiles = [];
  this.score = 0;
  this.nextId = 1;
  const start = this.startValues;
  if (start && start.length) {
    start.forEach((value) => this.spawn(value));
  } else {
    this.spawn();
    this.spawn();
  }
  return this;
};

Game2048.prototype.emptyCells = function emptyCells() {
  const occupied = {};
  this.tiles.forEach((tile) => {
    occupied[tile.r + '-' + tile.c] = true;
  });
  const cells = [];
  // 按列优先枚举空格，与标准 2048 的空格遍历顺序保持一致
  for (let c = 0; c < SIZE; c += 1) {
    for (let r = 0; r < SIZE; r += 1) {
      if (!occupied[r + '-' + c]) cells.push({ r: r, c: c });
    }
  }
  return cells;
};

Game2048.prototype.spawn = function spawn(forcedValue) {
  const cells = this.emptyCells();
  if (!cells.length) return null;
  const cell = cells[clampIndex(this.random() * cells.length, cells.length)];
  const value = Number.isFinite(forcedValue) ? forcedValue : this.random() < 0.9 ? 2 : 4;
  const tile = { id: this.nextId, r: cell.r, c: cell.c, v: value };
  this.nextId += 1;
  this.tiles.push(tile);
  return tile;
};

Game2048.prototype.grid = function grid() {
  const rows = [];
  for (let r = 0; r < SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < SIZE; c += 1) row.push(null);
    rows.push(row);
  }
  this.tiles.forEach((tile) => {
    rows[tile.r][tile.c] = tile;
  });
  return rows;
};

/**
 * 沿某个方向移动。
 * 返回 null 表示该方向无法移动；否则返回动画与结算所需的分阶段数据：
 * moves  —— 存活方块的新位置（第一阶段，值不变）
 * vanish —— 被合并吃掉方块的落点（第一阶段，滑到目标后消失）
 * merges —— 存活方块合并后的值与位置（第二阶段）
 * removed / gained / spawn / score
 */
Game2048.prototype.move = function move(direction) {
  const vector = DIRECTIONS[direction];
  if (!vector) return null;

  const grid = this.grid();
  const moves = [];
  const vanish = [];
  const merges = [];
  const removed = [];
  let gained = 0;
  let moved = false;

  for (let line = 0; line < SIZE; line += 1) {
    const cells = [];
    for (let k = 0; k < SIZE; k += 1) {
      const index = vector.reverse ? SIZE - 1 - k : k;
      const r = vector.axis === 'row' ? line : index;
      const c = vector.axis === 'row' ? index : line;
      if (grid[r][c]) cells.push(grid[r][c]);
    }

    let write = 0;
    let i = 0;
    while (i < cells.length) {
      const current = cells[i];
      const next = cells[i + 1];
      const slot = vector.reverse ? SIZE - 1 - write : write;
      const nr = vector.axis === 'row' ? line : slot;
      const nc = vector.axis === 'row' ? slot : line;

      if (next && next.v === current.v) {
        const mergedValue = current.v * 2;
        merges.push({ id: current.id, r: nr, c: nc, v: mergedValue });
        moves.push({ id: current.id, r: nr, c: nc });
        vanish.push({ id: next.id, r: nr, c: nc });
        removed.push(next.id);
        gained += mergedValue;
        moved = true;
        i += 2;
      } else {
        moves.push({ id: current.id, r: nr, c: nc });
        if (current.r !== nr || current.c !== nc) moved = true;
        i += 1;
      }
      write += 1;
    }
  }

  if (!moved) return null;

  const positionById = {};
  moves.forEach((item) => {
    positionById[item.id] = item;
  });
  const mergedById = {};
  merges.forEach((item) => {
    mergedById[item.id] = item;
  });
  const removedById = {};
  removed.forEach((id) => {
    removedById[id] = true;
  });

  const nextTiles = [];
  this.tiles.forEach((tile) => {
    if (removedById[tile.id]) return;
    const position = positionById[tile.id];
    const merged = mergedById[tile.id];
    nextTiles.push({
      id: tile.id,
      r: position ? position.r : tile.r,
      c: position ? position.c : tile.c,
      v: merged ? merged.v : tile.v,
    });
  });

  this.tiles = nextTiles;
  this.score += gained;
  const spawned = this.spawn();

  return {
    direction: direction,
    moves: moves,
    vanish: vanish,
    merges: merges,
    removed: removed,
    gained: gained,
    spawn: spawned,
    score: this.score,
  };
};

Game2048.prototype.canMove = function canMove() {
  if (this.tiles.length < SIZE * SIZE) return true;
  const grid = this.grid();
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const value = grid[r][c].v;
      if (c + 1 < SIZE && grid[r][c + 1].v === value) return true;
      if (r + 1 < SIZE && grid[r + 1][c].v === value) return true;
    }
  }
  return false;
};

Game2048.prototype.maxTile = function maxTile() {
  return this.tiles.reduce((max, tile) => (tile.v > max ? tile.v : max), 0);
};

// 移动前的只读快照，供页面做「先滑到位、再合并」的两阶段渲染
Game2048.prototype.snapshot = function snapshot() {
  return {
    tiles: this.tiles.map((tile) => ({ id: tile.id, r: tile.r, c: tile.c, v: tile.v })),
    score: this.score,
  };
};

module.exports = {
  Game2048: Game2048,
  SIZE: SIZE,
};
