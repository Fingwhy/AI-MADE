'use strict';

/**
 * 传统 2048（Gabriele Cirulli 原版）规则的忠实移植，仅用于对照测试。
 * 坐标沿用原版：x = 列，y = 行；cells[x][y]。
 */

const SIZE = 4;

const VECTORS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

function Ref2048(rng) {
  this.size = SIZE;
  this.rng = rng || Math.random;
  this.reset();
}

Ref2048.prototype.reset = function reset() {
  this.cells = [];
  for (let x = 0; x < SIZE; x += 1) {
    const column = [];
    for (let y = 0; y < SIZE; y += 1) column.push(null);
    this.cells.push(column);
  }
  this.score = 0;
  this.won = false;
  this.over = false;
  // 原版 Start：连续放两个方块
  this.addRandomTile();
  this.addRandomTile();
  return this;
};

Ref2048.prototype.availableCells = function availableCells() {
  const cells = [];
  for (let x = 0; x < SIZE; x += 1) {
    for (let y = 0; y < SIZE; y += 1) {
      if (!this.cells[x][y]) cells.push({ x: x, y: y });
    }
  }
  return cells;
};

Ref2048.prototype.addRandomTile = function addRandomTile() {
  const cells = this.availableCells();
  if (!cells.length) return null;
  const cell = cells[Math.floor(this.rng() * cells.length)];
  const value = this.rng() < 0.9 ? 2 : 4;
  const tile = { x: cell.x, y: cell.y, value: value, mergedFrom: null };
  this.cells[cell.x][cell.y] = tile;
  return { r: cell.y, c: cell.x, v: value };
};

Ref2048.prototype.withinBounds = function withinBounds(pos) {
  return pos.x >= 0 && pos.x < SIZE && pos.y >= 0 && pos.y < SIZE;
};

Ref2048.prototype.cellContent = function cellContent(pos) {
  if (this.withinBounds(pos)) return this.cells[pos.x][pos.y];
  return null;
};

Ref2048.prototype.buildTraversals = function buildTraversals(vector) {
  const traversals = { x: [], y: [] };
  for (let pos = 0; pos < SIZE; pos += 1) {
    traversals.x.push(pos);
    traversals.y.push(pos);
  }
  if (vector.x === 1) traversals.x = traversals.x.reverse();
  if (vector.y === 1) traversals.y = traversals.y.reverse();
  return traversals;
};

Ref2048.prototype.findFarthestPosition = function findFarthestPosition(cell, vector) {
  let previous;
  let current = cell;
  do {
    previous = current;
    current = { x: previous.x + vector.x, y: previous.y + vector.y };
  } while (this.withinBounds(current) && !this.cellContent(current));
  return { farthest: previous, next: current };
};

Ref2048.prototype.movesAvailable = function movesAvailable() {
  return !!this.availableCells().length || this.tileMatchesAvailable();
};

Ref2048.prototype.tileMatchesAvailable = function tileMatchesAvailable() {
  for (let x = 0; x < SIZE; x += 1) {
    for (let y = 0; y < SIZE; y += 1) {
      const tile = this.cells[x][y];
      if (!tile) continue;
      for (const dir of ['right', 'down']) {
        const vector = VECTORS[dir];
        const other = this.cellContent({ x: x + vector.x, y: y + vector.y });
        if (other && other.value === tile.value) return true;
      }
    }
  }
  return false;
};

Ref2048.prototype.move = function move(direction) {
  const vector = VECTORS[direction];
  if (!vector) throw new Error('bad direction: ' + direction);

  const traversals = this.buildTraversals(vector);
  let moved = false;

  // prepareTiles：每步开始清空上一轮的合并标记
  for (let x = 0; x < SIZE; x += 1) {
    for (let y = 0; y < SIZE; y += 1) {
      if (this.cells[x][y]) this.cells[x][y].mergedFrom = null;
    }
  }

  for (let xi = 0; xi < traversals.x.length; xi += 1) {
    const x = traversals.x[xi];
    for (let yi = 0; yi < traversals.y.length; yi += 1) {
      const y = traversals.y[yi];
      const cell = { x: x, y: y };
      const tile = this.cellContent(cell);
      if (!tile) continue;

      const positions = this.findFarthestPosition(cell, vector);
      const next = this.cellContent(positions.next);

      if (next && next.value === tile.value && !next.mergedFrom) {
        const merged = {
          x: positions.next.x,
          y: positions.next.y,
          value: tile.value * 2,
          mergedFrom: [tile, next],
        };
        this.cells[positions.next.x][positions.next.y] = merged;
        this.cells[cell.x][cell.y] = null;
        tile.x = positions.next.x;
        tile.y = positions.next.y;
        this.score += merged.value;
        if (merged.value === 2048) this.won = true;
      } else {
        // moveTile：先清原位再落位（原位与目标相同时也不会丢）
        this.cells[cell.x][cell.y] = null;
        this.cells[positions.farthest.x][positions.farthest.y] = tile;
        tile.x = positions.farthest.x;
        tile.y = positions.farthest.y;
      }

      if (cell.x !== tile.x || cell.y !== tile.y) moved = true;
    }
  }

  let spawned = null;
  if (moved) {
    spawned = this.addRandomTile();
    if (!this.movesAvailable()) this.over = true;
  }

  return { moved: moved, spawned: spawned, board: this.board(), score: this.score };
};

Ref2048.prototype.board = function board() {
  const rows = [];
  for (let y = 0; y < SIZE; y += 1) {
    const row = [];
    for (let x = 0; x < SIZE; x += 1) row.push(this.cells[x][y] ? this.cells[x][y].value : 0);
    rows.push(row);
  }
  return rows;
};

Ref2048.prototype.setBoard = function setBoard(values) {
  for (let x = 0; x < SIZE; x += 1) {
    for (let y = 0; y < SIZE; y += 1) {
      const v = values[y][x];
      this.cells[x][y] = v ? { x: x, y: y, value: v, mergedFrom: null } : null;
    }
  }
  this.score = 0;
  return this;
};

module.exports = { Ref2048: Ref2048, SIZE: SIZE };
