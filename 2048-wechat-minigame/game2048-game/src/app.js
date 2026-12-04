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

// 合成里程碑时在棋盘上方空白带浮现的一句话：原位淡入 → 停住 → 原位淡出。
// 每个数值每局只出现一次（maxSeen 保证同一条不会重复触发）
// 台词本身在 src/lines.js 的 FIRST_LINES 里，这里只留节奏参数。
// 停留多久不再固定，由这句话本身的长度决定（见下面的 talkHold）。
const MESSAGE_IN = 320;
// 字本身的不透明度只用 MESSAGE_INK_IN 就拉满，剩下的时间给辉光慢慢亮起来。
// 淡入全程做半透明的话，头几百毫秒一直是「灰字」，手机上看着就是糊。
const MESSAGE_INK_IN = 320;
const MESSAGE_OUT = 500;
// 停留期间辉光只轻轻起伏，幅度压得很小（不低于 0.72），字本身始终实心
const MESSAGE_BLINK_PERIOD = 2500;
const MESSAGE_BLINK_FLOOR = 0.72;

// 点击方块冒出来的台词：只由暗到亮，停一会儿，再由亮到暗，不闪烁、不位移
const TALK_IN = 260;
// 实心字比辉光先到位，和 MESSAGE_INK_IN 一个道理
const TALK_INK_IN = 140;
const TALK_OUT = 420;

// 台词停留多久，由这句话自己的长度决定：字多就多留一会儿，字少就别占着画面。
// 中文念一句大约每字 200ms，再给一拍反应时间；夹在 1.5s ~ 5.2s 之间，
// 再短的句子也来得及看清，再长的句子也不至于糊在屏幕上。
const HOLD_BASE = 900;
const HOLD_PER_CHAR = 200;
const HOLD_MIN = 1500;
const HOLD_MAX = 5200;

function talkHold(text) {
  const length = String(text || '').length;
  return Math.max(HOLD_MIN, Math.min(HOLD_MAX, HOLD_BASE + length * HOLD_PER_CHAR));
}

// 一句台词的总时长 = 淡入 + 停留 + 淡出，前后两头随通道不同
function holdOf(msg) {
  return msg.hold === undefined ? talkHold(msg.text) : msg.hold;
}

function totalOf(msg) {
  if (msg.kind === 'talk') return TALK_IN + holdOf(msg) + TALK_OUT;
  return MESSAGE_IN + holdOf(msg) + MESSAGE_OUT;
}
// 点击方块时它自己弹一下，让人一眼看出「是这块在说话」
// 峰值约 1.17，和合成时的 1.18 是同一个手感
const TALK_POP = 300;
const TALK_POP_K = 0.2;

// 说话期间那块方块要一直动，光弹一下会让人看不出是它在说。
// 慢一点的起伏：一个来回 SPEAK_PULSE 毫秒，幅度约 14%，
// 再配合外圈发光一起呼吸，视线一眼就能落回它身上。
// 周期别调太短——2.2 秒一个来回才是「慢慢说话」的感觉；1.1 秒像在赶时间，0.8 秒直接变成发抖。
const SPEAK_PULSE = 2200;
const SPEAK_PULSE_K = 0.14;

// 合成时的画面震动。
// 手机上 wx.vibrateShort 有一半机型没反应（iOS 尤其明显），光靠马达不保险，
// 所以把「震一下」直接画出来：整块内容甩一下，越甩越小。
// 时长必须短——超过 250ms 就开始晕，也盖住了下一步操作。
const SHAKE_MS = 200;
// 幅度按「冲出去那一下的峰值」算，普通合成够让人感觉到合上了；
// 合出 512 以上是真正的里程碑，幅度翻倍才有震撼感。
// 别再往上加了：有方向感之后，3px 已经很明显，再大会开始晕。
const SHAKE_AMP = 3;
const SHAKE_AMP_BIG = 6;
const SHAKE_BIG_TILE = 512;
// 阻尼系数与循环数：一起决定「冲出去多重、回弹几下、多久停」。
// 0.6 / 1.2 / 指数 1.2 的组合：35ms 冲到最大，114ms 弹到反方向最深（回弹约为峰值的
// 三分之一 —— 太少看不见，人只会觉得「推了一下」，感觉不到弹回来），200ms 基本归零。
const SHAKE_DAMPING = 0.6;
const SHAKE_CYCLES = 1.2;
const SHAKE_FALLOFF = 1.2;
// 由上面那条阻尼振荡曲线算出的峰值系数：曲线本身最大只到 0.6924，
// 除一下把峰值归一到 1，这样 SHAKE_AMP 就是「实际能看到的像素数」，调起来不用猜。
const SHAKE_PEAK = 0.6924;
// 震动方向跟着滑动方向走：往左划就先往左甩再弹回来。
const SHAKE_DIRS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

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
  let layout = computeLayout(screen.width, screen.height, screen.safeTop, screen.safeBottom, screen.dpr, screen.scale);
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
  // 画面震动：起震时刻、方向、当时的幅度（合出大数字时更狠）
  let shakeAt = 0;
  let shakeDir = { x: -1, y: 0 };
  let shakeAmp = 0;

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

  function vibrate(big) {
    try {
      // heavy 只在合出 512 以上时才用——普通合成也重震，玩十分钟手指就麻了
      wx.vibrateShort({ type: big ? 'heavy' : 'light' });
    } catch (error) {
      // 部分机型不支持
    }
  }

  // 画面震动的当前偏移。方向跟着滑动走：往左划就先往左甩、再弹回来。
  // 曲线是「一次带阻尼的衰减振荡」：0 → 冲出 → 反向回弹 → 归零，
  // 只回弹一次（第二次已经小到看不见），不会变成来回晃。
  function shakeOffset(now) {
    if (!shakeAt) return 0;
    const t = (now - shakeAt) / SHAKE_MS;
    if (t >= 1) return 0;
    if (t <= 0) return 0;
    const wave =
      Math.sin(Math.PI * 2 * SHAKE_CYCLES * t) *
      Math.exp(-SHAKE_DAMPING * t) *
      Math.pow(1 - t, SHAKE_FALLOFF);
    return (wave / SHAKE_PEAK) * shakeAmp;
  }

  // 横向与纵向的位移分开取：向左划只有 x 有值，向上划只有 y 有值。
  function shakeVector(now) {
    const value = shakeOffset(now);
    if (!value) return { x: 0, y: 0 };
    return { x: shakeDir.x * value, y: shakeDir.y * value };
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
  // 这句留言「字本身」该有多不透明：只在开头极短时间内拉满，之后一直是 1。
  // 辉光层的呼吸、闪烁都不影响它——手机上亮度低谷时整句话发灰就是这个原因。
  function inkAt(msg, now) {
    const elapsed = now - msg.start;
    if (msg.kind === 'talk') {
      if (elapsed < TALK_INK_IN) return Math.max(0, elapsed) / TALK_INK_IN;
      if (elapsed < TALK_IN + holdOf(msg)) return 1;
      return Math.max(0, 1 - (elapsed - TALK_IN - holdOf(msg)) / TALK_OUT);
    }
    if (elapsed < MESSAGE_INK_IN) return Math.max(0, elapsed) / MESSAGE_INK_IN;
    if (elapsed < MESSAGE_IN + holdOf(msg)) return 1;
    return Math.max(0, 1 - (elapsed - MESSAGE_IN - holdOf(msg)) / MESSAGE_OUT);
  }

  // kind = 'first'：首次合成，淡入 → 轻呼吸 → 淡出
  // kind = 'talk' ：点击方块，暗 → 亮 → 停一会儿 → 暗，不闪烁
  // 两个通道的停留时间都按这句话的长度算（见 talkHold），不再有「首次一律 14 秒」
  // fadeAt 一旦被写上，就从那一刻的亮度开始快速淡出，用于「被别的台词顶掉」
  //
  // alpha 是给人「明暗呼吸」看的包络，ink 是字本身的不透明度：
  // 只有淡入淡出、被打断时才让 ink 一起衰减，呼吸期间 ink 恒为 1。
  function messageView(now) {
    if (!message) return null;
    const view = readMessage(message, now);
    return view;
  }

  function readMessage(msg, now) {
    const total = totalOf(msg);
    const elapsed = now - msg.start;

    let alpha;
    let ink;
    if (msg.fadeAt) {
      // 被打断：从打断瞬间的亮度线性归零，不再往下走原有节奏
      const from = alphaAt(msg, msg.fadeAt);
      const fromInk = inkAt(msg, msg.fadeAt);
      const progress = (now - msg.fadeAt) / TALK_OUT;
      if (progress >= 1) return null;
      alpha = Math.max(0, from * (1 - progress));
      ink = Math.max(0, fromInk * (1 - progress));
    } else {
      if (elapsed >= total) return null;
      alpha = alphaAt(msg, now);
      ink = inkAt(msg, now);
    }

    return {
      text: msg.text,
      alpha: alpha,
      ink: ink,
      offset: 0,
      glow: alpha,
      color: msg.color,
      kind: msg.kind,
    };
  }

  // 某一时刻这句留言该有多亮（不考虑打断）
  function alphaAt(msg, now) {
    const elapsed = now - msg.start;
    const hold = holdOf(msg);
    if (msg.kind === 'talk') {
      if (elapsed < TALK_IN) return Math.max(0, elapsed) / TALK_IN;
      if (elapsed < TALK_IN + hold) return 1;
      const progress = (elapsed - TALK_IN - hold) / TALK_OUT;
      return Math.max(0, 1 - progress);
    }
    if (elapsed < MESSAGE_IN) {
      // 原位逐渐显现：不位移，纯粹由透明到不透明
      return Math.max(0, elapsed) / MESSAGE_IN;
    }
    // 停留期间只让辉光轻轻起伏，幅度很小（不低于 0.72），字本身始终实心
    if (elapsed < MESSAGE_IN + hold) return blinkAlpha(elapsed - MESSAGE_IN);
    const progress = (elapsed - MESSAGE_IN - hold) / MESSAGE_OUT;
    return Math.max(0, 1 - progress);
  }

  // 首次合成：固定那句，颜色取这个方块本体的底色。
  // tileId 是刚合出来的那一块——它也要跟着动，才看得出是谁在说话。
  function showMessage(now, text, value, tileId) {
    // 新里程碑会顶掉还在播放的上一条，重新从淡入开始
    message = {
      start: now,
      text: text,
      hold: talkHold(text),
      color: theme.noticeInk(value),
      kind: 'first',
      fadeAt: 0,
      tileId: tileId || 0,
    };
  }

  // 点击方块：从该方块句库里抽一句，颜色同样是它本体的底色
  // tileId 记下「是这一块在说」，方块本身的起伏与发光都靠它认人
  //
  // 不做排队：上一句还在说的时候点另一块，直接把旧台词换掉。
  // 排队会让用户点完没反应，得等前一句念完，手感很差。
  function showTalk(now, value, tileId) {
    const index = lines.pickLine(value, lastPick[value], Math.random);
    if (index < 0) return false;
    lastPick[value] = index;
    const text = lines.lineText(lines.LINES[value][index]);
    message = {
      start: now,
      text: text,
      hold: talkHold(text),
      color: theme.noticeInk(value),
      kind: 'talk',
      fadeAt: 0,
      tileId: tileId || 0,
    };
    return true;
  }

  // 让正在说的那句由亮到暗消失。
  // 只在「点空白处」和「说话的那一块被合并掉」时用；
  // 单纯滑动不算打断——方块只是挪了位置，话还没说完，就让它说完。
  function dismissMessage(now) {
    if (message && !message.fadeAt) message.fadeAt = now;
  }

  // 正在说话的那一块：跟着这句台词的明暗轻轻起伏，外圈再托一层光。
  // 认人靠 message.tileId，所以留言一收场动作自动停，不需要额外清理。
  function speakState(now) {
    if (!message || !message.tileId) return null;
    const view = messageView(now);
    if (!view) return null;
    return { id: message.tileId, level: view.alpha, start: message.start };
  }

  // 说话方块的动效因子。
  // 滑动、落定、静止三个阶段都要用它——只在静止时才有动作的话，
  // 一移动起来方块就「僵住」了，看着像卡顿。
  function speakPulse(id, now, speak) {
    if (!speak || speak.id !== id) return { scale: 1, glow: 0 };
    // 刚点那一下先按 popScale 弹一下（只有点出来的那个 id 才有起跳时刻），
    // 之后转入慢速起伏：相位从 0 起步，所以是「长起来」而不是「跳一下」
    const pop = id === talkTileId ? popScale((now - talkPopAt) / TALK_POP) : 1;
    const wave = 0.5 - 0.5 * Math.cos((2 * Math.PI * (now - speak.start)) / SPEAK_PULSE);
    return { scale: pop * (1 + wave * SPEAK_PULSE_K), glow: speak.level };
  }

  function tileView(tile, now, speak) {
    const pulse = speakPulse(tile.id, now, speak);
    return {
      v: tile.v,
      x: layout.tileX(tile.c),
      y: layout.tileY(tile.r),
      scale: pulse.scale,
      alpha: 1,
      speak: pulse.glow,
    };
  }

  function idleTiles(now) {
    const speak = speakState(now);
    return game.tiles.map((tile) => tileView(tile, now, speak));
  }

  function viewTiles(now) {
    const speak = speakState(now);
    if (phase === 'slide') {
      const t = Math.min(1, (now - phaseStart) / SLIDE_MS);
      const eased = easeOut(t);
      return slideList.map((item) => {
        const pulse = speakPulse(item.id, now, speak);
        return {
          v: item.v,
          x: item.fromX + (item.toX - item.fromX) * eased,
          y: item.fromY + (item.toY - item.fromY) * eased,
          scale: pulse.scale,
          alpha: 1,
          speak: pulse.glow,
        };
      });
    }
    if (phase === 'settle') {
      const t = Math.min(1, (now - phaseStart) / SETTLE_MS);
      const eased = easeOut(t);
      return settleList.map((item) => {
        const pulse = speakPulse(item.id, now, speak);
        return {
          v: item.v,
          x: item.x,
          y: item.y,
          // 落定的缩放是 0.3→1 或 1.18→1，说话起伏要叠在上面而不是被它盖掉
          scale: (item.from + (1 - item.from) * eased) * pulse.scale,
          alpha: 1,
          speak: pulse.glow,
        };
      });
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
      return { id: tile.id, v: tile.v, x: layout.tileX(tile.c), y: layout.tileY(tile.r), from: from };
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

    // 滑动本身不算打断：方块只是挪了位置，话还没说完就让它说完。
    // 只有「说话的那一块被这次滑动合掉了」才收场——
    // 要么它被别的块吃掉（removed），要么它自己变大了（merges），原来的声音就不该留在屏幕上。
    if (message && message.tileId) {
      const speaker = message.tileId;
      const eaten = plan.removed.indexOf(speaker) >= 0;
      const merged = plan.merges.some((item) => item.id === speaker);
      if (eaten || merged) dismissMessage(now);
    }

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
        id: tile.id,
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
      // 每个方块第一次出现时固定说一句，用棋盘上方的留言代替 toast，不打断操作。
      // 找一下这次是谁合出来的，让它自己也动起来——光有字看不出是哪一块。
      const maker = plan.merges.filter((item) => item.v === top)[0];
      if (lines.FIRST_LINES[top]) showMessage(now, lines.FIRST_LINES[top], top, maker ? maker.id : 0);
      else if (top > 131072) alert('达成 ' + top + '！继续挑战');
    }
    // 合成成功就震一下：马达 + 画面。
    // 画面这一下不依赖硬件，开发者工具里看不到的「震撼」在手机上也一定有。
    if (plan.gained > 0) {
      const biggest = plan.merges.reduce((max, item) => Math.max(max, item.v), 0);
      const big = biggest >= SHAKE_BIG_TILE;
      shakeAt = now;
      shakeDir = SHAKE_DIRS[direction] || SHAKE_DIRS.left;
      shakeAmp = big ? SHAKE_AMP_BIG : SHAKE_AMP;
      vibrate(big);
    }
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
    lastPick = {};
    roundStartAt = begun;
    reachCount = {};
    lastMoveAt = begun;
    stuckNotice = null;
    stuckNotified = false;
    talkTileId = -1;
    talkPopAt = 0;
    shakeAt = 0;
    shakeAmp = 0;
    shakeDir = { x: -1, y: 0 };
    report(ROUND_EVENT, { start_ts: beijingStamp(begun) }); // 开局时刻，北京时间
    maxSeen = game.maxTile();
    settleList = game.tiles.map((tile) => ({
      id: tile.id,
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
    // 挑其中一块跟着起伏，否则看不出这话是哪一块说的。
    if (lines.FIRST_LINES[2]) {
      const speaker = game.tiles.filter((tile) => tile.v === 2)[0];
      showMessage(begun, lines.FIRST_LINES[2], 2, speaker ? speaker.id : 0);
    }
  }

  // 接着上次的存档继续，不重新开局（不重复上报 round_start）
  function resume(saved) {
    overlay = saved.lost ? 'lose' : '';
    pendingPlan = null;
    slideList = [];
    settleList = [];
    message = null;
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
    layout = computeLayout(width, height, next.safeTop, next.safeBottom, next.dpr, next.scale);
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
    // 点方块 → 立刻说一句；点别处 → 让正在说的那句消失。
    // 不等动画走完：滑动/合并的那一两百毫秒里点下去，也要马上有反应。
    const tile = tileAt(x, y);
    if (tile) {
      const now = Date.now();
      // 同一句还在亮着，再点同一个方块就当是让它收场
      if (message && !message.fadeAt && message.tileId === tile.id) {
        dismissMessage(now);
        return;
      }
      // 台词与「这块在说话」的状态一起挂上去，方块整个说话期间都在起伏、发光
      showTalk(now, tile.v, tile.id);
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
    // 一句走完就清掉。没有排队——新台词是直接顶掉旧的，用户点谁就立刻说谁。
    if (message) {
      const total = totalOf(message);
      const done = message.fadeAt
        ? now - message.fadeAt >= TALK_OUT
        : now - message.start >= total;
      if (done) message = null;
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
      shake: shakeVector(now),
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
