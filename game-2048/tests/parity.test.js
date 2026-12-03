'use strict';

const { Game2048 } = require('../game2048/utils/game-2048.js');
const { Ref2048 } = require('./reference-2048.js');

let fails = 0;
let checks = 0;
function check(name, condition, extra) {
  checks += 1;
  if (!condition) {
    fails += 1;
    console.log('FAIL', name, extra === undefined ? '' : extra);
  } else {
    console.log('ok  ', name);
  }
}

function lcg(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 我的引擎 → 4x4 数值矩阵
function mineBoard(game) {
  const rows = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  game.tiles.forEach((t) => {
    rows[t.r][t.c] = t.v;
  });
  return rows;
}

function mineSetBoard(game, values) {
  game.tiles = [];
  game.score = 0;
  game.nextId = 1;
  values.forEach((row, r) => {
    row.forEach((v, c) => {
      if (v) {
        game.tiles.push({ id: game.nextId, r: r, c: c, v: v });
        game.nextId += 1;
      }
    });
  });
}

const DIRS = ['left', 'up', 'right', 'down'];

// ---------- 1. 经典行形态（与公认标准结果对照） ----------
const LINE_CASES = [
  { name: '[2,2,0,0] 左移 → [4,0,0,0] +4', before: [2, 2, 0, 0], dir: 'left', after: [4, 0, 0, 0], gained: 4 },
  { name: '[2,2,2,0] 左移 → [4,2,0,0] +4', before: [2, 2, 2, 0], dir: 'left', after: [4, 2, 0, 0], gained: 4 },
  { name: '[2,2,2,2] 左移 → [4,4,0,0] +8', before: [2, 2, 2, 2], dir: 'left', after: [4, 4, 0, 0], gained: 8 },
  { name: '[4,4,4,0] 左移 → [8,4,0,0] +8', before: [4, 4, 4, 0], dir: 'left', after: [8, 4, 0, 0], gained: 8 },
  { name: '[4,2,2,0] 左移 → [4,4,0,0] +4', before: [4, 2, 2, 0], dir: 'left', after: [4, 4, 0, 0], gained: 4 },
  { name: '[2,2,4,0] 左移 → [4,4,0,0] 但两 4 不再合并', before: [2, 2, 4, 0], dir: 'left', after: [4, 4, 0, 0], gained: 4 },
  { name: '[2,0,2,0] 左移 → [4,0,0,0]', before: [2, 0, 2, 0], dir: 'left', after: [4, 0, 0, 0], gained: 4 },
  { name: '[2,4,2,4] 左移 → 不动', before: [2, 4, 2, 4], dir: 'left', after: [2, 4, 2, 4], gained: 0 },
  { name: '[2,2,0,0] 右移 → [0,0,0,4]', before: [2, 2, 0, 0], dir: 'right', after: [0, 0, 0, 4], gained: 4 },
  { name: '[2,2,2,0] 右移 → [0,0,2,4]（贴右的合并）', before: [2, 2, 2, 0], dir: 'right', after: [0, 0, 2, 4], gained: 4 },
];

LINE_CASES.forEach((item) => {
  const game = new Game2048({ random: () => 0 });
  mineSetBoard(game, [item.before, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const ref = new Ref2048(() => 0);
  ref.setBoard([item.before, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);

  const gainedBefore = game.score;
  const plan = game.move(item.dir);
  ref.move(item.dir);

  // 排除本步新生成的方块，只看移动/合并结果
  const rows = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  game.tiles.forEach((t) => {
    if (plan && plan.spawn && t.id === plan.spawn.id) return;
    rows[t.r][t.c] = t.v;
  });

  check(item.name, JSON.stringify(rows[0]) === JSON.stringify(item.after), JSON.stringify({ got: rows[0], want: item.after }));
  check(item.name + ' 得分', game.score - gainedBefore === item.gained, game.score - gainedBefore);
  check(item.name + ' 与参考实现一致', JSON.stringify(mineBoard(game)) === JSON.stringify(ref.board()), JSON.stringify(ref.board()));
});

// ---------- 2. 逐帧对拍：同一随机种子、同一走法序列 ----------
function parityGame(seed, maxMoves) {
  const rngMine = lcg(seed);
  const rngRef = lcg(seed);
  const rngDir = lcg(seed ^ 0x9e3779b9);

  const mine = new Game2048({ random: rngMine });
  const ref = new Ref2048(rngRef);

  let moves = 0;
  let lastMine = JSON.stringify(mineBoard(mine));
  let lastRef = JSON.stringify(ref.board());

  for (let i = 0; i < maxMoves; i += 1) {
    if (!mine.canMove()) break;
    const dir = DIRS[Math.floor(rngDir() * 4) % 4];

    const plan = mine.move(dir);
    const refResult = ref.move(dir);

    const mineMoved = !!plan;
    if (mineMoved !== refResult.moved) {
      return { seed: seed, error: 'moved 不一致', dir: dir, mineMoved: mineMoved, refMoved: refResult.moved };
    }

    const mineJson = JSON.stringify(mineBoard(mine));
    const refJson = JSON.stringify(ref.board());
    if (mineJson !== refJson) {
      return { seed: seed, error: '棋盘不一致', dir: dir, mine: mineJson, ref: refJson };
    }
    if (mine.score !== ref.score) {
      return { seed: seed, error: '分数不一致', dir: dir, mine: mine.score, ref: ref.score };
    }
    if (plan) {
      const spawn = plan.spawn;
      const refSpawn = refResult.spawned;
      if (!spawn || !refSpawn || spawn.r !== refSpawn.r || spawn.c !== refSpawn.c || spawn.v !== refSpawn.v) {
        return {
          seed: seed,
          error: '新块不一致',
          dir: dir,
          mine: spawn,
          ref: refSpawn,
        };
      }
    }
    if (mine.canMove() !== ref.movesAvailable()) {
      return { seed: seed, error: '可移动判定不一致', dir: dir };
    }
    if (plan || refResult.moved) moves += 1;
  }

  return { moves: moves, score: mine.score, lastMine: lastMine, lastRef: lastRef };
}

const GAMES = 300;
let totalMoves = 0;
let maxScore = 0;
let parityError = null;
for (let seed = 1; seed <= GAMES; seed += 1) {
  const result = parityGame(seed * 7919, 2000);
  if (result.error) {
    parityError = result;
    break;
  }
  totalMoves += result.moves;
  maxScore = Math.max(maxScore, result.score);
}
check(
  GAMES + ' 局随机对拍（棋盘/分数/新块位置与数值/可移动判定）',
  parityError === null,
  parityError ? JSON.stringify(parityError) : ''
);
console.log('    共对拍步数:', totalMoves, '平均每局:', Math.round(totalMoves / GAMES), '最高分:', maxScore);

// ---------- 3. 新块分布统计 ----------
const statRng = lcg(20261127);
const statGame = new Game2048({ random: statRng });
const valueCount = { 2: 0, 4: 0 };
const cellCount = {};
const SPAWNS = 40000;
for (let i = 0; i < SPAWNS; i += 1) {
  statGame.tiles = [];
  statGame.nextId = 1;
  // 只留一个空位给末位统计用；这里统计空盘下的分布
  const tile = statGame.spawn();
  valueCount[tile.v] += 1;
  const key = tile.r + '-' + tile.c;
  cellCount[key] = (cellCount[key] || 0) + 1;
}
const fourRate = valueCount[4] / SPAWNS;
check('4 的出现概率接近 10%', Math.abs(fourRate - 0.1) < 0.01, (fourRate * 100).toFixed(2) + '%');
check('16 个格子均能生成新块', Object.keys(cellCount).length === 16, Object.keys(cellCount).join(' '));
const counts = Object.keys(cellCount).map((k) => cellCount[k]);
const expected = SPAWNS / 16;
const maxDev = Math.max(...counts.map((c) => Math.abs(c - expected))) / expected;
check('各格生成次数均匀（偏差 < 8%）', maxDev < 0.08, (maxDev * 100).toFixed(2) + '%');

// 空位唯一时必落该格；两个空位时各 50%
const forced = new Game2048({ random: lcg(7) });
forced.tiles = [];
for (let r = 0; r < 4; r += 1) {
  for (let c = 0; c < 4; c += 1) {
    if (!(r === 2 && c === 1)) forced.tiles.push({ id: 100 + r * 4 + c, r: r, c: c, v: 2 });
  }
}
const forcedTile = forced.spawn();
check('唯一空位必定落位', forcedTile.r === 2 && forcedTile.c === 1, JSON.stringify(forcedTile));

// ---------- 4. 标准行为细节 ----------
const noMove = new Game2048({ random: () => 0 });
mineSetBoard(noMove, [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]);
const beforeCount = noMove.tiles.length;
const noMovePlan = noMove.move('left');
check('无法移动时不生成新块、不加分', noMovePlan === null && noMove.tiles.length === beforeCount && noMove.score === 0);

const stuck = new Game2048({ random: () => 0 });
mineSetBoard(stuck, [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]);
check('满盘且无相邻相同 → 无路可走', stuck.canMove() === false);

const mergeFull = new Game2048({ random: () => 0 });
mineSetBoard(mergeFull, [[2, 2, 4, 8], [16, 32, 64, 128], [256, 512, 1024, 2], [4, 8, 16, 32]]);
const mergePlan = mergeFull.move('left');
check('满盘合并后腾出格子并补新块', mergeFull.tiles.length === 16 && mergePlan.gained === 4, mergeFull.tiles.length);

const twoStart = new Game2048({ random: lcg(99) });
check('开局恰好两个方块', twoStart.tiles.length === 2, twoStart.tiles.length);
check('开局方块只可能是 2 或 4', twoStart.tiles.every((t) => t.v === 2 || t.v === 4));

// 一次移动内同一方块不二次合并
const chain = new Game2048({ random: () => 0 });
mineSetBoard(chain, [[4, 4, 8, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
chain.move('left');
check('合并产物本步不再与后续方块合并', mineBoard(chain)[0].slice(0, 2).join(',') === '8,8', mineBoard(chain)[0].join(','));

console.log('\n断言总数:', checks, fails === 0 ? '→ ALL PASS' : '→ FAILED: ' + fails);
process.exit(fails === 0 ? 0 : 1);
