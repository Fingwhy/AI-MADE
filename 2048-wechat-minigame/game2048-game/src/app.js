/**
 * 小游戏控制器：管状态机（滑动 → 结算）、输入、存储与渲染调度。
 * 游戏规则全部来自 utils/game-2048.js，和小程序版是同一份实现。
 */

const { Game2048 } = require('../utils/game-2048.js');
const { computeLayout, hitTest } = require('./layout.js');
const theme = require('./theme.js');
const lines = require('./lines.js');
const render = require('./render.js');

const BEST_KEY = 'best-score-2048';
const SAVE_KEY = 'save-game-2048';
const SLIDE_MS = 110;
const SETTLE_MS = 170;
const SWIPE_MIN = 14;
// 快速轻扫时阈值最多放宽到这个值（再小就容易把单击误判成滑动）
const SWIPE_MIN_FAST = 6;
// 停手这么久还完全走不动，才提示「无处可移」
const STUCK_NOTICE_MS = 1500;
const SAVE_VERSION = 1;
// 离开超过这个时长就算新的一局，上报 round_start，避免切后台回来多算开局
const SESSION_GAP_MS = 5 * 60 * 1000;

// 合成里程碑时在棋盘上方空白带浮现的一句话：原位淡入 2s → 慢速闪烁 10s → 原位淡出 2s
// 每个数值每局只出现一次（maxSeen 保证同一条不会重复触发）
// 台词本身在 src/lines.js 的 FIRST_LINES 里，这里只留节奏参数
const MESSAGE_IN = 2000;
const MESSAGE_BLINK = 10000;
const MESSAGE_BLINK_PERIOD = 2500; // 10s 正好 4 个完整起伏，结束时停在最亮处
const MESSAGE_BLINK_FLOOR = 0.35;
const MESSAGE_OUT = 2000;
const MESSAGE_TOTAL = MESSAGE_IN + MESSAGE_BLINK + MESSAGE_OUT;

// 点击方块冒出来的台词：只由暗到亮，停一会儿，再由亮到暗，不闪烁、不位移
const TALK_IN = 260;
const TALK_HOLD = 2600;
const TALK_OUT = 420;
const TALK_TOTAL = TALK_IN + TALK_HOLD + TALK_OUT;
// 点击方块时它自己弹一下，让人一眼看出「是这块在说话」
// 峰值约 1.17，和合成时的 1.18 是同一个手感
const TALK_POP = 300;
const TALK_POP_K = 0.2;

// 数据上报：开局一条、512 及以上每次合成一条，都带北京时间的绝对时间戳
// 事件与字段名需与 We分析「上报管理」中配置的一致
const REPORT_EVENT = 'tile_reach';
const ROUND_EVENT = 'round_start';
const REPORT_MIN_TILE = 512;

// 开局固定发两块 2，位置仍随机；这样新开一局的盘面永远一样，
// 也让「2」那句开场白每次都说得出来（见 startRound）。
const START_VALUES = [2, 2];

// 固定按东八区格式化，不跟着设备时区走，形如 2026-11-30 13:23:45
function beijingStamp(ms) {
  const d = new Date(ms + 8 * 3600 * 1000);
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return (
    d.getUTCFullYear() +
    '-' +
    pad(d.getUTCMonth() + 1) +
    '-' +
    pad(d.getUTCDate()) +
    ' ' +
    pad(d.getUTCHours()) +
    ':' +
    pad(d.getUTCMinutes()) +
    ':' +
    pad(d.getUTCSeconds())
  );
}

// 闪烁曲线：从 1 平滑呼吸到 FLOOR，再回到 1，不硬切、不刺眼
function blinkAlpha(t) {
  const wave = 0.5 + 0.5 * Math.cos((2 * Math.PI * t) / MESSAGE_BLINK_PERIOD);
  return MESSAGE_BLINK_FLOOR + (1 - MESSAGE_BLINK_FLOOR) * wave;
}

// 右下角的当前时间：只到分钟，形如 10:46。
// 与上报用的 beijingStamp 不同，这里跟随设备时区——玩家看到的是自己手机上的钟。
function clockText(ms) {
  const d = new Date(ms);
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}

// 点击方块时的弹性：先放大到约 1.12，回缩到约 0.93，再小幅反弹回 1。
// 用阻尼正弦一步算完，和合成时从 1.18 弹回 1 是同一套手感。
function popScale(t) {
  if (t <= 0 || t >= 1) return 1;
  return 1 + Math.sin(t * Math.PI * 3) * (1 - t) * TALK_POP_K;
}

function isPlainTile(tile) {
  return (
    tile &&
    Number.isFinite(tile.id) &&
    Number.isInteger(tile.r) &&
    Number.isInteger(tile.c) &&
    Number.isFinite(tile.v) &&
    tile.r >= 0 &&
    tile.r < 4 &&
    tile.c >= 0 &&
    tile.c < 4 &&
    tile.v >= 2
  );
}

// 存档只认自己写的格式，坏数据一律当没有，绝不让游戏起不来
function readSave(raw) {
  let data = raw;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch (error) {
      return null;
    }
  }
  if (!data || data.v !== SAVE_VERSION) return null;
  if (!Array.isArray(data.tiles) || !data.tiles.length || data.tiles.length > 16) return null;
  if (!data.tiles.every(isPlainTile)) return null;
  const ids = {};
  for (let i = 0; i < data.tiles.length; i += 1) {
    if (ids[data.tiles[i].id]) return null;
    ids[data.tiles[i].id] = true;
  }
  return {
    tiles: data.tiles.map((tile) => ({ id: tile.id, r: tile.r, c: tile.c, v: tile.v })),
    score: Number.isFinite(data.score) && data.score >= 0 ? data.score : 0,
    nextId: Number.isFinite(data.nextId) ? data.nextId : Math.max.apply(null, data.tiles.map((t) => t.id)) + 1,
    lost: !!data.lost,
    savedAt: Number.isFinite(data.savedAt) ? data.savedAt : 0,
  };
}

function createApp(screen) {
  let layout = computeLayout(screen.width, screen.height, screen.safeTop, screen.safeBottom);
  // 开局固定发两个 2（见 START_VALUES），不再随机
  const game = new Game2048({ startValues: START_VALUES });

  let best = 0;
  try {
    best = Number(wx.getStorageSync(BEST_KEY)) || 0;
  } catch (error) {
    best = 0;
  }
  let storedBest = best;
  let maxSeen = game.maxTile();

  let phase = 'idle';
  let phaseStart = 0;
  let slideList = [];
  let settleList = [];
  let pendingPlan = null;
  let overlay = '';
  let touch = null;
  let message = null;
  // 上一句还在淡出时，先把它记在这里，等它走完再顶上，避免两句话重叠
  let pendingTalk = null;
  // 每个数值各自记住上一句的索引，抽新句时避开它
  let lastPick = {};
  let roundStartAt = 0;
  let reachCount = {};
  let started = false;
  let lastMoveAt = Date.now();
  let stuckNotice = null;
  let stuckNotified = false;
  // 正在说话的那块：id 与起跳时刻，用来算它自己的弹性缩放
  let talkTileId = -1;
  let talkPopAt = 0;

  function saveBest(value) {
    if (value <= storedBest) return;
    storedBest = value;
    try {
      wx.setStorageSync(BEST_KEY, value);
    } catch (error) {
      // 存储失败不影响游戏
    }
  }

  // 进度存档：每次落定与进后台时写一份，下次进来接着玩
  function persist() {
    try {
      wx.setStorageSync(SAVE_KEY, {
        v: SAVE_VERSION,
        tiles: game.tiles.map((tile) => ({ id: tile.id, r: tile.r, c: tile.c, v: tile.v })),
        score: game.score,
        nextId: game.nextId,
        lost: overlay === 'lose',
        savedAt: Date.now(),
      });
    } catch (error) {
      // 存储失败不影响游戏
    }
  }

  // 用存档里的棋盘覆盖当前棋盘，返回存档本身（含 savedAt）
  function loadSave(saved) {
    game.tiles = saved.tiles.map((tile) => ({ id: tile.id, r: tile.r, c: tile.c, v: tile.v }));
    game.score = saved.score;
    game.nextId = saved.nextId;
    return saved;
  }

  function alert(title) {
    try {
      wx.showToast({ title: title, icon: 'none', duration: 1400 });
    } catch (error) {
      // 提示失败忽略
    }
  }

  function vibrate() {
    try {
      wx.vibrateShort({ type: 'light' });
    } catch (error) {
      // 部分机型不支持
    }
  }

  // 小游戏用 wx.reportEvent 上报自定义事件；老环境或小程序版回退到 reportAnalytics。
  // 两者都不存在时（开发者工具早期版本）静默跳过，绝不影响游戏。
  function report(eventName, data) {
    try {
      if (typeof wx.reportEvent === 'function') {
        wx.reportEvent(eventName, data);
        return;
      }
      if (typeof wx.reportAnalytics === 'function') {
        wx.reportAnalytics(eventName, data);
      }
    } catch (error) {
      // 上报失败绝不影响游戏
    }
  }

  // 512 及以上：每次合成上报一条，带绝对时间（北京时间）与当时的分数
  function reportMilestones(plan, now) {
    plan.merges.forEach((item) => {
      if (item.v < REPORT_MIN_TILE) return;
      reachCount[item.v] = (reachCount[item.v] || 0) + 1;
      report(REPORT_EVENT, {
        tile_val: item.v, // 合出的数值：512 / 1024 / 2048 …
        seq_no: reachCount[item.v], // 本局第几次合出该数值
        reach_ts: beijingStamp(now), // 达成时刻，北京时间，精确到秒
        score_now: game.score,
      });
    });
  }

  // 把留言换算成当前帧的透明度；全程原地不动，结束后返回 null。
  // kind = 'first'：首次合成，淡入 → 闪烁 → 淡出，共 14s
  // kind = 'talk' ：点击方块，暗 → 亮 → 停几秒 → 暗，不闪烁
  // fadeAt 一旦被写上，就从那一刻的亮度开始快速淡出，用于「滑动或再点一下打断」
  function messageView(now) {
    if (!message) return null;
    const talk = message.kind === 'talk';
    const total = talk ? TALK_TOTAL : MESSAGE_TOTAL;
    const elapsed = now - message.start;

    let alpha;
    if (message.fadeAt) {
      // 被打断：从打断瞬间的亮度线性归零，不再往下走原有节奏
      const from = alphaAt(message, message.fadeAt);
      const progress = (now - message.fadeAt) / TALK_OUT;
      if (progress >= 1) return null;
      alpha = Math.max(0, from * (1 - progress));
    } else {
      if (elapsed >= total) return null;
      alpha = alphaAt(message, now);
    }

    return {
      text: message.text,
      alpha: alpha,
      offset: 0,
      glow: alpha,
      color: message.color,
      kind: message.kind,
    };
  }

  // 某一时刻这句留言该有多亮（不考虑打断）
  function alphaAt(msg, now) {
    const elapsed = now - msg.start;
    if (msg.kind === 'talk') {
      if (elapsed < TALK_IN) return Math.max(0, elapsed) / TALK_IN;
      if (elapsed < TALK_IN + TALK_HOLD) return 1;
      const progress = (elapsed - TALK_IN - TALK_HOLD) / TALK_OUT;
      return Math.max(0, 1 - progress);
    }
    if (elapsed < MESSAGE_IN) {
      // 原位逐渐显现：不位移，纯粹由透明到不透明
      return Math.max(0, elapsed) / MESSAGE_IN;
    }
    if (elapsed < MESSAGE_IN + MESSAGE_BLINK) return blinkAlpha(elapsed - MESSAGE_IN);
    // 闪烁结束时正停在最亮处，淡出从 1 平滑归零，同样不位移
    const progress = (elapsed - MESSAGE_IN - MESSAGE_BLINK) / MESSAGE_OUT;
    return Math.max(0, 1 - progress);
  }

  // 首次合成：固定那句，颜色取这个方块本体的底色
  function showMessage(now, text, value) {
    // 新里程碑会顶掉还在播放的上一条，重新从淡入开始
    message = { start: now, text: text, color: theme.noticeInk(value), kind: 'first', fadeAt: 0, tileId: 0 };
    pendingTalk = null;
  }

  // 点击方块：从该方块句库里抽一句，颜色同样是它本体的底色
  function showTalk(now, value) {
    const index = lines.pickLine(value, lastPick[value], Math.random);
    if (index < 0) return false;
    lastPick[value] = index;
    const next = {
      start: now,
      text: lines.lineText(lines.LINES[value][index]),
      color: theme.noticeInk(value),
      kind: 'talk',
      fadeAt: 0,
      tileId: 0,
    };
    if (message && !message.fadeAt) {
      // 上一句还在，先让它淡出，这一句等它走完再上，避免两句话叠在一起
      message.fadeAt = now;
      pendingTalk = next;
    } else {
      message = next;
      pendingTalk = null;
    }
    return true;
  }

  // 滑动或点空白处：正在说的那句立即由亮到暗消失。
  // 首次合成的里程碑句不打断，按原节奏走满 14s（用户要求「首次的话停留很久」）。
  function dismissMessage(now) {
    pendingTalk = null;
    if (message && message.kind === 'talk' && !message.fadeAt) message.fadeAt = now;
  }

  // 正在说话的那块按 popScale 弹一下；其余方块保持原样
  function tileScale(tile, now) {
    if (tile.id !== talkTileId) return 1;
    const t = (now - talkPopAt) / TALK_POP;
    if (t < 0 || t >= 1) return 1;
    return popScale(t);
  }

  function idleTiles(now) {
    return game.tiles.map((tile) => ({
      v: tile.v,
      x: layout.tileX(tile.c),
      y: layout.tileY(tile.r),
      scale: tileScale(tile, now),
      alpha: 1,
    }));
  }

  function viewTiles(now) {
    if (phase === 'slide') {
      const t = Math.min(1, (now - phaseStart) / SLIDE_MS);
      const eased = easeOut(t);
      return slideList.map((item) => ({
        v: item.v,
        x: item.fromX + (item.toX - item.fromX) * eased,
        y: item.fromY + (item.toY - item.fromY) * eased,
        scale: 1,
        alpha: 1,
      }));
    }
    if (phase === 'settle') {
      const t = Math.min(1, (now - phaseStart) / SETTLE_MS);
      const eased = easeOut(t);
      return settleList.map((item) => ({
        v: item.v,
        x: item.x,
        y: item.y,
        scale: item.from + (1 - item.from) * eased,
        alpha: 1,
      }));
    }
    return idleTiles(now);
  }

  function beginSettle(now) {
    const merged = {};
    if (pendingPlan) {
      pendingPlan.merges.forEach((item) => {
        merged[item.id] = true;
      });
    }
    const spawnId = pendingPlan && pendingPlan.spawn ? pendingPlan.spawn.id : -1;

    settleList = game.tiles.map((tile) => {
      let from = 1;
      if (tile.id === spawnId) from = 0.3;
      else if (merged[tile.id]) from = 1.18;
      return { v: tile.v, x: layout.tileX(tile.c), y: layout.tileY(tile.r), from: from };
    });
    phase = 'settle';
    phaseStart = now;
  }

  function endSettle() {
    phase = 'idle';
    settleList = [];
    pendingPlan = null;
    if (!game.canMove()) overlay = 'lose';
    persist();
  }

  function move(direction, now) {
    if (phase !== 'idle' || overlay) return false;

    const before = game.snapshot();
    const plan = game.move(direction);
    if (!plan) return false;
    lastMoveAt = now;
    // 滑动会打断正在说的台词，让它直接淡出
    dismissMessage(now);

    const targets = {};
    plan.moves.forEach((item) => {
      targets[item.id] = item;
    });
    plan.vanish.forEach((item) => {
      targets[item.id] = item;
    });

    slideList = before.tiles.map((tile) => {
      const target = targets[tile.id] || tile;
      return {
        v: tile.v,
        fromX: layout.tileX(tile.c),
        fromY: layout.tileY(tile.r),
        toX: layout.tileX(target.c),
        toY: layout.tileY(target.r),
      };
    });

    phase = 'slide';
    phaseStart = now;
    pendingPlan = plan;

    const top = game.maxTile();
    if (top > maxSeen) {
      maxSeen = top;
      // 每个方块第一次出现时固定说一句，用棋盘上方的留言代替 toast，不打断操作
      if (lines.FIRST_LINES[top]) showMessage(now, lines.FIRST_LINES[top], top);
      else if (top > 131072) alert('达成 ' + top + '！继续挑战');
    }
    if (plan.gained > 0) vibrate();
    reportMilestones(plan, now);

    best = Math.max(best, game.score);
    saveBest(best);
    return true;
  }

  function startRound() {
    const begun = Date.now();
    overlay = '';
    pendingPlan = null;
    slideList = [];
    message = null;
    pendingTalk = null;
    lastPick = {};
    roundStartAt = begun;
    reachCount = {};
    lastMoveAt = begun;
    stuckNotice = null;
    stuckNotified = false;
    talkTileId = -1;
    talkPopAt = 0;
    report(ROUND_EVENT, { start_ts: beijingStamp(begun) }); // 开局时刻，北京时间
    maxSeen = game.maxTile();
    settleList = game.tiles.map((tile) => ({
      v: tile.v,
      x: layout.tileX(tile.c),
      y: layout.tileY(tile.r),
      from: 0.3,
    }));
    phase = 'settle';
    phaseStart = begun;
    persist();
    // 开局的两块 2 已经在盘上了，所以「2」的开场白不会由 maxSeen 触发，
    // 这里主动说一次；同样是 first 通道，滑动不会打断它。
    if (lines.FIRST_LINES[2]) showMessage(begun, lines.FIRST_LINES[2], 2);
  }

  // 接着上次的存档继续，不重新开局（不重复上报 round_start）
  function resume(saved) {
    overlay = saved.lost ? 'lose' : '';
    pendingPlan = null;
    slideList = [];
    settleList = [];
    message = null;
    pendingTalk = null;
    reachCount = {};
    stuckNotice = null;
    stuckNotified = false;
    talkTileId = -1;
    talkPopAt = 0;
    lastMoveAt = Date.now();
    roundStartAt = saved.savedAt;
    phase = 'idle';
    phaseStart = Date.now();
    maxSeen = game.maxTile();
  }

  function restart() {
    game.reset();
    startRound();
  }

  // 启动时优先恢复存档；没有存档才开新局
  function boot() {
    let saved = null;
    try {
      saved = readSave(wx.getStorageSync(SAVE_KEY));
    } catch (error) {
      saved = null;
    }
    if (saved) {
      loadSave(saved);
      resume(saved);
      return;
    }
    startRound();
  }

  // 离开太久才回来算新的一局，短时间切后台只是继续
  function onShow() {
    const now = Date.now();
    let saved = null;
    try {
      saved = readSave(wx.getStorageSync(SAVE_KEY));
    } catch (error) {
      saved = null;
    }
    // 只有「内存里的棋盘已空」或「存档比内存新」时才回滚存档，避免正常切后台吞掉当前进度
    const stale = !game.tiles.length || (saved && saved.score > game.score);
    if (saved && stale) {
      loadSave(saved);
      resume(saved);
      const gap = saved.savedAt ? now - saved.savedAt : 0;
      if (gap > SESSION_GAP_MS || !roundStartAt) {
        roundStartAt = now;
        report(ROUND_EVENT, { start_ts: beijingStamp(now) });
        persist();
      }
    } else if (!started) {
      startRound();
    }
    // 后台期间定时器可能被挂起，动画时间轴直接拉到当前时刻
    if (phase !== 'idle') phaseStart = Math.min(phaseStart, now - 1000);
    lastMoveAt = now; // 回来之后重新开始计时，不当场弹「无处可移」
  }

  // 进后台：动画立即收尾再存档，回来时不会卡在半途
  function onHide() {
    if (phase === 'slide' || phase === 'settle') endSettle();
    persist();
  }

  function roundStarted() {
    return started;
  }

  // 屏幕旋转 / 分屏：按新尺寸重算布局，棋盘坐标随之更新
  function resize(next) {
    if (!next || !next.width || !next.height) return false;
    const width = next.width;
    const height = next.height;
    if (width === layout.width && height === layout.height) return false;
    layout = computeLayout(width, height, next.safeTop, next.safeBottom);
    // 落定中的方块位置是按旧布局算的，换成新布局后直接落到终态
    if (phase === 'slide' || phase === 'settle') endSettle();
    return true;
  }

  function restartWithConfirm() {
    if (game.score <= 0) {
      restart();
      return;
    }    try {
      wx.showModal({
        title: '重新开始',
        content: '当前进度会丢失，确定重新开始吗？',
        confirmText: '重新开始',
        cancelText: '继续游戏',
        success: function onResult(res) {
          if (res.confirm) restart();
        },
      });
    } catch (error) {
      restart();
    }
  }

  // 点击落点落在哪个方块上；点空白返回 null
  function tileAt(x, y) {
    if (x < layout.boardX || x > layout.boardX + layout.size) return null;
    if (y < layout.boardY || y > layout.boardY + layout.size) return null;
    const step = layout.tile + layout.gap;
    const c = Math.floor((x - layout.boardX - layout.pad + layout.gap / 2) / step);
    const r = Math.floor((y - layout.boardY - layout.pad + layout.gap / 2) / step);
    if (r < 0 || r > 3 || c < 0 || c > 3) return null;
    for (let i = 0; i < game.tiles.length; i += 1) {
      const tile = game.tiles[i];
      if (tile.r === r && tile.c === c) return tile;
    }
    return null;
  }

  function handleTap(x, y) {
    if (overlay) {
      if (hitTest(layout.overlayButton, x, y)) restart();
      return;
    }
    if (hitTest(layout.button, x, y)) {
      restartWithConfirm();
      return;
    }
    // 点方块 → 说一句；点别处 → 让正在说的那句消失
    const tile = phase === 'idle' ? tileAt(x, y) : null;
    if (tile) {
      const now = Date.now();
      if (message && message.kind === 'talk' && !message.fadeAt) {
        // 同一句还在亮着，再点同一个方块就当是让它收场
        if (message.tileId === tile.id) {
          dismissMessage(now);
          return;
        }
      }
      showTalk(now, tile.v);
      message.tileId = tile.id;
      // 台词开始的同时，这块方块自己弹一下，明确「是它在说话」
      talkTileId = tile.id;
      talkPopAt = now;
      return;
    }
    dismissMessage(Date.now());
  }

  function onTouchStart(event) {
    const point = event.touches && event.touches[0];
    if (!point) return;
    touch = { x: point.clientX, y: point.clientY, at: Date.now() };
  }

  // 快速轻扫：手指在很短时间里划出 9~13px 也要算滑动。
  // 用「总位移 / 拖动耗时」估速度，快扫的门槛降到 SWIPE_MIN_FAST，慢挪仍是 14px，
  // 既救手感，又不会把「按住后慢慢挪」或单击误判成滑动。
  function swipeThreshold(distance, duration) {
    const speed = distance / Math.max(duration, 30);
    if (speed <= 0.05) return SWIPE_MIN; // 慢挪：原阈值
    const relaxed = SWIPE_MIN - (speed - 0.05) * 55;
    return Math.max(SWIPE_MIN_FAST, Math.min(SWIPE_MIN, relaxed));
  }

  function onTouchEnd(event) {
    if (!touch) return;
    const point = event.changedTouches && event.changedTouches[0];
    const start = touch;
    touch = null;
    if (!point) return;
    if (stuckNotice) stuckNotice = null; // 任何操作都先撤掉「无处可移」提示

    const dx = point.clientX - start.x;
    const dy = point.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const distance = Math.max(absX, absY);
    const now = Date.now();

    if (distance < swipeThreshold(distance, now - start.at)) {
      handleTap(start.x, start.y);
      return;
    }

    if (absX > absY) move(dx > 0 ? 'right' : 'left', now);
    else move(dy > 0 ? 'down' : 'up', now);
    lastMoveAt = now;
  }

  function update(now) {
    // 一句走完：清掉；如果中途点过别的方块，把排队的那句顶上
    if (message) {
      const total = message.kind === 'talk' ? TALK_TOTAL : MESSAGE_TOTAL;
      const done = message.fadeAt
        ? now - message.fadeAt >= TALK_OUT
        : now - message.start >= total;
      if (done) {
        message = pendingTalk;
        pendingTalk = null;
      }
    } else if (pendingTalk) {
      message = pendingTalk;
      pendingTalk = null;
    }
    if (phase === 'slide' && now - phaseStart >= SLIDE_MS) beginSettle(now);
    else if (phase === 'settle' && now - phaseStart >= SETTLE_MS) endSettle();

    // 确实卡死（全盘无解）时才提示；只是这一下走不动不算，绝不自动重开。
    // stuckNotified 保证同一局只提示一次，不会在用户思考时反复弹。
    if (stuckNotice && now - stuckNotice.start >= STUCK_NOTICE_MS) stuckNotice = null;
    if (
      !stuckNotice &&
      !stuckNotified &&
      !overlay &&
      phase === 'idle' &&
      game.tiles.length > 0 &&
      now - lastMoveAt >= STUCK_NOTICE_MS
    ) {
      if (!game.canMove()) {
        stuckNotice = { start: now };
        stuckNotified = true;
        alert('这局暂时无处可移，可点上方「新游戏」重开');
      }
      lastMoveAt = now; // 每 STUCK_NOTICE_MS 最多判一次，不在每帧里重复扫盘
    }
  }

  function view(now) {
    return {
      score: game.score,
      best: Math.max(best, game.score),
      topTile: game.maxTile(),
      tiles: viewTiles(now),
      overlay: overlay,
      message: messageView(now),
      clock: clockText(now),
      playable: game.canMove(),
      swipeMin: swipeThreshold(10, 60),
    };
  }

  function start(ctx) {
    started = true;
    boot();
    wx.onTouchStart(onTouchStart);
    wx.onTouchEnd(onTouchEnd);

    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : function fallback(callback) {
            return setTimeout(function tick() {
              callback(Date.now());
            }, 16);
          };

    function frame() {
      const now = Date.now();
      update(now);
      render.draw(ctx, layout, view(now));
      raf(frame);
    }
    raf(frame);
  }

  return {
    get layout() {
      return layout;
    },
    state: {
      get: function get() {
        return {
          phase: phase,
          overlay: overlay,
          score: game.score,
          best: best,
          tiles: game.tiles,
          lastMoveAt: lastMoveAt,
          playable: game.canMove(),
          message: message,
        };
      },
    },
    move: move,
    restart: restart,
    restartWithConfirm: restartWithConfirm,
    handleTap: handleTap,
    tileAt: tileAt,
    // 供测试摆盘：整体替换棋盘，不动分数与阶段
    setTiles: function setTiles(list) {
      game.tiles = list.map((tile) => ({ id: tile.id, r: tile.r, c: tile.c, v: tile.v }));
      return game.tiles.length;
    },
    onTouchStart: onTouchStart,
    onTouchEnd: onTouchEnd,
    update: update,
    view: view,
    start: start,
    onShow: onShow,
    onHide: onHide,
    resize: resize,
    persist: persist,
  };
}

module.exports = { createApp: createApp };
