'use strict';

// 在 Node 里模拟小程序运行时，验证页面交互层（不含渲染）
const path = require('path');

const storage = {};
const toasts = [];
const modals = [];

global.wx = {
  getStorageSync: (key) => (key in storage ? storage[key] : ''),
  setStorageSync: (key, value) => {
    storage[key] = value;
  },
  vibrateShort: () => {},
  showToast: (opt) => toasts.push(opt.title),
  showModal: (opt) => modals.push(opt),
};
global.toasts = toasts;

let def = null;
global.Page = (definition) => {
  def = definition;
};

require(path.join(__dirname, '..', 'game2048', 'pages', 'index', 'index.js'));

function makePage() {
  const page = Object.assign({}, def);
  page.data = JSON.parse(JSON.stringify(def.data));
  page.setData = function setData(patch) {
    Object.keys(patch).forEach((key) => {
      this.data[key] = patch[key];
    });
  };
  return page;
}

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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function swipe(page, dx, dy) {
  const start = { clientX: 200, clientY: 400 };
  page.onTouchStart({ touches: [start] });
  page.onTouchEnd({ changedTouches: [{ clientX: start.clientX + dx, clientY: start.clientY + dy }] });
}

function setIdleBoard(page, values) {
  page.game.tiles = [];
  page.game.score = 0;
  page.game.nextId = 1;
  values.forEach((row, r) => {
    row.forEach((v, c) => {
      if (v) {
        page.game.tiles.push({ id: page.game.nextId, r: r, c: c, v: v });
        page.game.nextId += 1;
      }
    });
  });
  page.setData({ tiles: page.renderTiles(page.game.tiles), score: 0, overlay: '' });
}

(async () => {
  // ---------- 页面结构：确认没有非标准能力 ----------
  check('页面数据不含撤销状态', !('canUndo' in def.data), Object.keys(def.data).join(','));
  check('页面不含撤销处理函数', typeof def.handleUndo !== 'function');

  // ---------- 开局 ----------
  const first = makePage();
  first.onLoad();
  check('开局两块', first.data.tiles.length === 2, first.data.tiles.length);
  check('开局得分 0', first.data.score === 0);

  // ---------- 四方向滑动映射 ----------
  const cases = [
    { dir: '左', dx: -80, dy: 0, expect: { r: 1, c: 0 } },
    { dir: '右', dx: 80, dy: 0, expect: { r: 1, c: 3 } },
    { dir: '上', dx: 0, dy: -80, expect: { r: 0, c: 1 } },
    { dir: '下', dx: 0, dy: 80, expect: { r: 3, c: 1 } },
  ];
  for (const item of cases) {
    const page = makePage();
    page.onLoad();
    setIdleBoard(page, [[0, 0, 0, 0], [0, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    page.game.tiles[0].id = 42;
    page.setData({ tiles: page.renderTiles(page.game.tiles) });
    swipe(page, item.dx, item.dy);
    const moved = page.data.tiles.find((t) => t.id === 42);
    check(
      '滑动' + item.dir + '方向',
      moved && moved.x === 20 + item.expect.c * 165 && moved.y === 20 + item.expect.r * 165,
      moved ? JSON.stringify({ x: moved.x, y: moved.y }) : 'missing'
    );
  }

  // ---------- 轻微位移不触发 ----------
  const tiny = makePage();
  tiny.onLoad();
  setIdleBoard(tiny, [[0, 0, 0, 0], [0, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const beforeTiny = JSON.stringify(tiny.data.tiles);
  swipe(tiny, 6, -4);
  check('位移小于阈值不移动', JSON.stringify(tiny.data.tiles) === beforeTiny);

  // ---------- 合并得分与最高分落盘 ----------
  const mergePage = makePage();
  mergePage.onLoad();
  setIdleBoard(mergePage, [[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  swipe(mergePage, -80, 0);
  await wait(140);
  const merged = mergePage.game.tiles.find((t) => t.r === 0 && t.c === 0);
  check('合并后得到 4', merged && merged.v === 4, JSON.stringify(merged));
  check('得分 +4', mergePage.data.score === 4, mergePage.data.score);
  check('最高分同步', mergePage.data.best === 4 && storage['best-score-2048'] === 4, JSON.stringify(storage));

  // ---------- 合成 2048 不再拦截，继续往下玩 ----------
  const win = makePage();
  win.onLoad();
  setIdleBoard(win, [[1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  toasts.length = 0;
  win.handleMove('left');
  await wait(140);
  check('合成 2048 不弹阻塞层', win.data.overlay === '', win.data.overlay);
  check('合成 2048 只给轻提示', toasts.length === 1 && /2048/.test(toasts[0]), toasts.join('|'));
  check('2048 方块仍在场上', win.data.topTile === 2048, win.data.topTile);

  // 继续往上合：2048 + 2048 → 4096，仍然不拦截
  setIdleBoard(win, [[2048, 2048, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  win.maxSeen = 2048;
  toasts.length = 0;
  win.handleMove('left');
  await wait(140);
  const bigTile = win.data.tiles.find((t) => t.v === 4096);
  check('4096 可正常合成', !!bigTile, JSON.stringify(win.data.tiles.map((t) => t.v)));
  check('4096 有独立配色', bigTile && bigTile.cls === 'tile-4096', bigTile && bigTile.cls);
  check('4096 也不弹阻塞层', win.data.overlay === '', win.data.overlay);
  check('4096 里程碑提示', toasts.some((t) => /4096/.test(t)), toasts.join('|'));

  // ---------- 无上限：字号与配色一直可用 ----------
  const extremes = [
    { v: 16384, cls: 'tile-16384', size: 'size-xs' },
    { v: 131072, cls: 'tile-131072', size: 'size-2xs' },
    { v: 262144, cls: 'tile-mega', size: 'size-2xs' },
    { v: 1048576, cls: 'tile-mega', size: 'size-3xs' },
  ];
  const extremePage = makePage();
  extremePage.onLoad();
  setIdleBoard(extremePage, [[16384, 131072, 262144, 1048576], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const rendered = extremePage.data.tiles;
  extremes.forEach((item) => {
    const tile = rendered.find((t) => t.v === item.v);
    check(
      item.v + ' 渲染正常（配色/字号）',
      tile && tile.cls === item.cls && tile.size === item.size,
      tile ? tile.cls + ' ' + tile.size : 'missing'
    );
  });

  // ---------- 死局 ----------
  const lose = makePage();
  lose.onLoad();
  setIdleBoard(lose, [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]);
  lose.game.score = 512;
  lose.finishMove({ merges: [], removed: [], moves: [], vanish: [], gained: 0, spawn: null });
  check('无路可走弹结束', lose.data.overlay === 'lose', lose.data.overlay);
  const frozen = JSON.stringify(lose.data.tiles);
  lose.handleMove('left');
  await wait(140);
  check('结束后滑动无效', JSON.stringify(lose.data.tiles) === frozen);

  // ---------- 新游戏 ----------
  lose.handleRestartNow();
  check('再来一局重置分数', lose.data.score === 0);
  check('再来一局两块', lose.data.tiles.length === 2);
  check('再来一局清空浮层', lose.data.overlay === '');

  const confirmPage = makePage();
  confirmPage.onLoad();
  setIdleBoard(confirmPage, [[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  confirmPage.game.score = 100;
  modals.length = 0;
  confirmPage.handleRestart();
  check('有进度时重开先确认', modals.length === 1);
  modals[0].success({ confirm: false });
  check('取消后保留进度', confirmPage.game.score === 100);
  confirmPage.handleRestart();
  modals[1].success({ confirm: true });
  check('确认后重新开局', confirmPage.game.score === 0 && confirmPage.data.tiles.length === 2);

  // ---------- 连续对局稳定性 ----------
  const stress = makePage();
  stress.onLoad();
  const dirs = ['left', 'up', 'right', 'down'];
  for (let i = 0; i < 120; i += 1) {
    stress.handleMove(dirs[i % 4]);
    await wait(125);
    if (stress.data.overlay) stress.handleContinue();
  }
  const positions = stress.data.tiles.map((t) => (t.x - 20) / 165 + ',' + (t.y - 20) / 165);
  check('连续 120 步后坐标仍对齐', stress.data.tiles.every((t) => (t.x - 20) % 165 === 0 && (t.y - 20) % 165 === 0));
  check('连续 120 步后无重叠', new Set(positions).size === positions.length, positions.join('|'));
  check('连续 120 步后方块数不超过 16', stress.data.tiles.length <= 16, stress.data.tiles.length);

  console.log('\n断言总数:', checks, fails === 0 ? '→ ALL PASS' : '→ FAILED: ' + fails);
  process.exit(fails === 0 ? 0 : 1);
})();
