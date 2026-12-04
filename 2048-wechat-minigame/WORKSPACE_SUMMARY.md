# 工作区总结与迁移交接

> 生成时间：2026-11-30 16:55（北京时间）
> 源工作区：`D:\WorkBuddyWork\spaces\2026_11_27_15-49-05`
> 用途：**迁移到别的工作区**。本文按「复制什么、改什么、怎么验、云端哪些不跟着走」组织，可直接作为新工作区的第一份上下文。

---

## 0. 迁移速查（TL;DR）

1. 整个目录复制即可：48 个原有文件（加上本文档共 49 个）、约 870 KB、**无 git 仓库、无 package.json、无 npm 依赖、无外部构建产物**，纯 Node.js + 原生微信小游戏源码。
2. **当前主线是 `game2048-game/`（小游戏 Canvas 版）**，上传对象是它；`game2048/` 是早期小程序版，仅作规则参考与测试基线保留，**不要再上传**。
3. 必须改的本地路径只有一处：根目录 `.wbapp_UEt1ObImMIdB469MDZIA3M.genie` 里的 `localDir` 指向旧工作区。
4. 云端状态**不随文件迁移**：体验版 2.3.1、体验成员、We分析事件配置与保存的分析都在微信公众平台 / We分析后台，靠同一个 AppID `wx3e7f580c6c2d41c9` 继承；换账号则要全部重建。
5. 迁移后校验：`node tests/*.test.js` 四组应全绿（328 / 41 / 34 断言 + 静态检查 PASS），再用开发者工具 CLI 上传一次确认链路。

---

## 1. 工作区概览

```
根目录 D:\WorkBuddyWork\spaces\2026_11_27_15-49-05
├── .wbapp_UEt1ObImMIdB469MDZIA3M.genie   ← 应用卡注册信息（含硬编码旧路径）
├── .workbuddy/
│   ├── applications.yaml                  ← 应用卡清单
│   └── memory/
│       ├── 2026-11-27.md                  ← 项目日志：立项、对拍、小游戏移植
│       ├── 2026-11-28.md                  ← 项目日志：1.0.1 ~ 1.5.0 全部改动
│       ├── 2026-11-30.md                  ← 项目日志：1.5.1、We分析对齐、数据查看路径
│       ├── 2026-12-01.md                  ← 项目日志：1.5.2 版本号显示 + 手感修复 + 上传
│       ├── 2026-12-02.md                  ← 项目日志：16384 提问 + 双选项（已取消）
│       └── 2026-12-03.md                  ← 项目日志：单句留言、右下角当前时间、2.0.0 方块台词机制
├── game2048/                              ← 早期原生微信小程序（保留，非主线）
├── game2048-game/                         ← ★ 当前主线：原生微信小游戏
├── tests/                                 ← 全部测试与视觉预览（不参与打包）
└── WORKSPACE_SUMMARY.md                   ← 本文档
```

事实核对（本次实测）：

| 项 | 结果 |
| --- | --- |
| 文件总数 / 总体积 | 现有 62 个 / 1492 KB |
| 版本控制 | 不是 git 仓库，没有 `.git` |
| 依赖 | 无 `package.json`、无 `node_modules`，测试只需系统 Node.js |
| 两份规则层 | `game2048/utils/game-2048.js` 与 `game2048-game/utils/game-2048.js` **逐字节相同**（`cmp` 实测） |
| 四组测试 | game 328 / parity 41 / page 34 断言全 PASS + static PASS |
| 预览产物 | `demo-2048.html` 已含台词机制与 `tile_reach`，`notice-preview.html` 已含彩色台词、版本号与更新时间，均与源码同步 |

---

## 2. 两条产品线与它们的关系

### `game2048/` — 原生微信小程序（历史版本，2026-11-27）

- WXML/WXSS 页面 + `translate3d` 定位方块，两阶段动画（110ms 位移 + pop/merge 类名重放）。
- 滑动阈值 18px、新游戏二次确认、死局浮层、本地最高分（`best-score-2048`）。
- **不设 2048 上限**：删除通关浮层，改为达成 2048/4096/8192… 时 `wx.showToast` 轻提示；配色档位扩到 131072，更大数字统一 `tile-mega`。
- 为标准对齐，删掉了「撤销」能力；`emptyCells()` 改为列优先枚举。
- 规则层 `utils/game-2048.js` 是纯数据、无 wx 依赖，可被 Node 直接 require，这是整套测试的地基。
- `project.config.json`：`compileType: miniprogram`，`miniprogramRoot: ./`，appid `wx3e7f580c6c2d41c9`。

### `game2048-game/` — 原生微信小游戏（★ 主线，2026-11-28 起）

- 起因：注册账号 `wx3e7f580c6c2d41c9` 是**小游戏类型**，开发者工具强制 `compileType: game`，上传会报「game.json 未找到」。游戏类目是单向门，无法转回普通小程序。
- 于是新增 Canvas 版，**逻辑层直接复用同一份 `utils/game-2048.js`**，保证规则不漂移。
- `game.js` 入口：`wx.createCanvas()` → 按 `pixelRatio`（上限 3）设画布像素尺寸 → 缩放系数取 `canvas.width / windowWidth`（而非裸 `pixelRatio`，保证逻辑 1px 落在整数物理像素上）→ 取 `safeArea` → `createApp()` → `app.start(ctx)` 起 rAF 主循环。
- 两阶段动画由 `app.update(now)` 驱动：slide 110ms → settle 170ms，`Date.now()` 计时。
- `project.config.json`：`compileType: game`，appid 同上；`project.private.config.json` 记录基础库 `3.18.1`。

---

## 3. 主线文件职责

| 文件 | 行数 | 职责 |
| --- | --- | --- |
| `game2048-game/game.js` | 45 | 入口：Canvas 创建、DPR 缩放、安全区换算、启动主循环 |
| `game2048-game/game.json` | 7 | 竖屏、隐藏状态栏、request 超时 5s |
| `game2048-game/src/app.js` | 770 | ★ 状态机、输入、存储、留言与台词、上报、主循环调度 |
| `game2048-game/src/layout.js` | 96 | `computeLayout()` 几何 + `hitTest()`，渲染与输入共用 |
| `game2048-game/src/lines.js` | 1029 | ★ 台词库：每方块一句首次台词 + 50 条点击句库 + 加权抽取 |
| `game2048-game/src/render.js` | 233 | 纯绘制层：背景/标题/卡片/按钮/棋盘/方块/台词/提示/浮层 |
| `game2048-game/src/theme.js` | 98 | 配色、方块档位配色、按位数自适应字号、台词字色提亮 |
| `game2048-game/utils/game-2048.js` | 204 | 规则层（与小程序版同一份） |
| `game2048-game/project.config.json` | 38 | 项目配置 / appid / 上传设置 |
| `game2048-game/project.private.config.json` | 23 | 本地开发者工具设置、基础库版本 |

### 接续时最需要知道的常量与口径（`src/app.js`）

```js
// 首次合成：每个数值每局一次，固定台词在 src/lines.js 的 FIRST_LINES
// 停留时长按这句话自身的字数算，长句停得久、短句停得短
HOLD_BASE = 900; HOLD_PER_CHAR = 200; HOLD_MIN = 1500; HOLD_MAX = 5200;
talkHold(text) = clamp(900 + 字数 × 200, 1500, 5200);
// 两路台词共用 hold，只有淡入淡出的时长不同
MESSAGE_IN = 320; MESSAGE_INK_IN = 320; MESSAGE_OUT = 500;
MESSAGE_BLINK_PERIOD = 2500; MESSAGE_BLINK_FLOOR = 0.72;   // 停留期只有浅呼吸
// 点击方块说话：更快一点亮起，同样按字数停留
TALK_IN = 260; TALK_INK_IN = 140; TALK_OUT = 420;
// 点击方块时它自己弹一下：300ms，峰值约 1.17（合成是 1.18，同一套手感）
TALK_POP = 300; TALK_POP_K = 0.2;
// 弹完之后整段说话期间继续慢速起伏，再配合外圈白亮光环一起呼吸
SPEAK_PULSE = 2200; SPEAK_PULSE_K = 0.14;
// 合成时的画面震动：整块内容顺着滑动方向甩一下再弹回来（手机上 vibrateShort 有一半机型没反应）
SHAKE_MS = 200;  SHAKE_AMP = 3;  SHAKE_AMP_BIG = 6;  SHAKE_BIG_TILE = 512;
SHAKE_DAMPING = 0.6;  SHAKE_CYCLES = 1.2;  SHAKE_FALLOFF = 1.2;  SHAKE_PEAK = 0.6924;
SHAKE_DIRS = { left:{x:-1,y:0}, right:{x:1,y:0}, up:{x:0,y:-1}, down:{x:0,y:1} };
// 开局固定发两块 2，位置仍随机；开局就播 2 的开场白（走 first 通道，不打断）
START_VALUES = [2, 2];
REPORT_EVENT = 'tile_reach';  ROUND_EVENT = 'round_start';  REPORT_MIN_TILE = 512;
```

**台词持续时间的口径（2026-12-03 改）**：不再有「首次固定 14 秒」这回事，`MESSAGE_BLINK` / `TALK_HOLD` / `TALK_TOTAL` / `MESSAGE_TOTAL` 都已删除，统一走 `totalOf(msg) = 淡入 + holdOf(msg) + 淡出`。9 个字的里程碑句停 2.7s，15 个字的 16384 那句停 3.9s。**滑动不算打断**（方块只是挪了位置，话接着说），**只有说话的那一块被这次滑动吃掉或合并掉**才让台词收场（`move()` 里比对 `plan.removed` 与 `plan.merges[].id`）。点另一块方块**立即**换话说，不再排队等前一句念完。

**合成时的画面震动（2026-12-04 加，同日改为有方向）**：开发者工具里看着很「震」，真机上完全没有——因为原来只有 `wx.vibrateShort`，而这个接口在不少机型/系统设置下静默失效。现在把震感**画出来**。第一版是无方向的横向正弦叠加（`sin(tπ6)*0.7 + sin(tπ13)*0.3`，按 `(1-t)²` 衰减），实测「屏幕确实在晃，但晃得不爽」——因为它不认方向，向左划合成和向右划合成的反馈一模一样。
现在改成**方向跟着滑动走**：`view.shake = { x, y }`，由 `shakeVector(now)` 按 `SHAKE_DIRS[direction]` 分配。曲线是一条**阻尼振荡** `sin(2π·CYC·t) · e^(-DAMP·t) · (1-t)^FALLOFF`，参数 0.6 / 1.2 / 1.2：**35ms 冲到峰值、100~130ms 弹到反方向最深、155ms 归零**，回弹约为峰值的 34%。这个比例是调出来的——回弹低于 25% 人只感觉到「被推了一下」，感觉不到「弹回来」；高于 45% 就开始像来回晃。`SHAKE_PEAK = 0.6924` 把峰值归一到 1，所以 `SHAKE_AMP` 就是实际像素数（普通 3px，合出 512 以上 6px）。
渲染侧 `render.draw()` 在画完背景后 `ctx.translate(snap(shake.x), snap(shake.y))`、画完全部内容再 `restore()`；**背景与浮层不跟着动**，看起来是「内容被这一下推过去又弹回来」。位移必须过 `snap()` 吸附到整数物理像素，否则震动那 200ms 会把 2.1.6 修好的文字清晰度又糊回去。
实测（Edge 播 `demo-2048.html?scene=2048&at=N` 逐 5ms 截图，量棋盘左沿）：`0 → −1 → −3 → −4 → −5 → −6（35ms）→ −5 → −2 → 0（85ms）→ +1 → +2（100~130ms）→ +1 → 0（155ms）`，向左划就是先左后弹回右，与设计一致。

`src/lines.js` 的台词口径：

```js
LINE_WEIGHT = 10;        // 所有句子默认同权，后续按感觉调
LINE_COUNT_TARGET = 50;  // 每个方块目标 50 句，现已全部补齐
PICK_GUARD = 6;          // 加权抽取最多重抽 6 次，避免与上一句重复
```

- 首次台词：`top > maxSeen` 且 `lines.FIRST_LINES[top]` 存在时浮现，17 个数值（2 ~ 131072）全有；大于 131072 才走 toast。新里程碑会顶掉仍在播放的上一条。
- 开局：`START_VALUES = [2, 2]` 传给规则层构造器，`reset()` 时按顺序 `spawn(2)` 两块，位置仍随机；`startRound()` 末尾主动播 `lines.FIRST_LINES[2]`（`'你好呀，我是二，以后我们会经常见到：）'`），走 first 通道，滑动不打断。因为开局这两块不是「合成」来的，`maxSeen` 不会触发它，必须主动播一次。规则层 `spawn(forcedValue)` 支持指定值，不传时仍是 90% 出 2、10% 出 4。
- 点击台词：`tileAt(x, y)` 命中方块即从该数值的 `LINES` 里加权抽一句，同一方块连点会换句；再点同一块、点空白会让它「由亮到暗」提前收场（`dismissMessage`）；点**另一块**方块会直接顶掉前一句、立刻换它说，**不排队**——排队会让用户点完没反应。**滑动不打断**（方块只是挪了位置），只有说话的那一块被这次滑动吃掉或合并掉时才收场：`move()` 里比对 `plan.removed.indexOf(speaker)` 与 `plan.merges.some((m) => m.id === speaker)`。`handleTap()` 也不再看 `phase === 'idle'`，滑动/合并那几百毫秒里点下去立刻有反应。
- 台词颜色：`theme.noticeInk(value)` 取该方块底色，暗到 luma < 0.72 时朝白色插值提亮（紫、蓝、绿系），字与辉光同色；无颜色时回退 `COLORS.notice` / `noticeGlow`。
- 点击弹性：`handleTap()` 命中方块时除了 `showTalk()`，还会记 `talkTileId` / `talkPopAt`，`viewTiles()` 经 `tileView()` 用 `popScale(t) = 1 + sin(t·3π)·(1-t)·0.2`（`t = (now - talkPopAt) / 300`）给**那一块**加缩放：0 → 1.00、55ms → 1.16 峰值、145ms → 0.94 回弹、300ms → 1，旁块不动。滑动换批方块后自动回到 1，`startRound()` / `resume()` 都会重置。
- **说话中的持续动效（关键）**：弹起只是「起步」，之后整段台词期间那一块还要一直在动，否则看不出「是它在说话」。`speakState(now)` 按 `message.tileId` 认出说话者，`speakPulse(id, now, speak)` 在 `popScale` 之外再乘一个慢速起伏 `1 + (0.5 - 0.5·cos(2π·(now - speak.start) / 2200)) · 0.14`（周期 2.2s，一个来回够慢，看得出是它在说话），配合 `tile.speak`（= 台词当前亮度）驱动渲染层的外圈光环。留言一收场，起伏与光环自动停。
- **动效在移动过程中也不能停（关键）**：`viewTiles()` 的 `slide` 与 `settle` 两个分支以前返回的是「裸」方块对象——`scale` 恒为 1、也没有 `speak` 字段，于是手指一滑那 280ms 方块就僵住，观感上就是卡顿。现在三个相位都调 `speakPulse()`；settle 分支的 scale 写成 `(item.from + (1 - item.from) * eased) * pulse.scale`，让落定缩放和说话起伏相乘而不是互相覆盖。前提是 `slideList` 与两个 `settleList`（`beginSettle()` 与 `startRound()`）都要带 `id`，否则认不出是哪一块在说话。
- **说话方块的光环**：`drawTiles()` 在画方块本体之前，用 **白色**（`COLORS.notice` + `noticeGlow` 阴影）描三圈逐层变淡的圆角边（`lineWidth` 依次 `max(5, base*0.1)` / `max(3, base*0.05)` / `max(1.5, base*0.022)`，`shadowBlur` 依次 `halo*6` / `halo*2` / 0）。**不要用方块自身底色发光**——棋盘是深色，黄紫蓝铺上去全被吞掉，实测肉眼几乎看不出；白边在深底上始终有对比度。
- 留言样式：加粗，分两笔画——第一笔 `shadowBlur = fontSize * 0.22` 只做薄薄一层光晕，第二笔关掉阴影重画一遍实心字。**两笔都带阴影是旧做法，真机上字永远是虚的**；`noticeFontSize()` 按「棋盘宽 - 28」自动缩字，下限 9px。坐标经 `layout.snap()` 对齐到整数物理像素。
- **不透明度分离（关键）**：`messageView()` 同时给 `alpha`（明暗包络，给辉光看）和 `ink`（字本身的不透明度）。停留期间 `ink` 恒为 1，只有淡入淡出与被打断时才衰减（`MESSAGE_INK_IN = 320`、`TALK_INK_IN = 140`）。`drawMessage()` 里辉光层吃 `globalAlpha = alpha`，实心字吃 `globalAlpha = ink`；`ink` 缺省时按 **1** 处理（安全默认值，忘了传也不会重现老问题）。**把呼吸亮度当 globalAlpha 去画实心字，是「手机上刚出现时特别模糊」的真凶**——低谷 alpha 0.35 时整句连实心层一起变 35% 透明，笔画透出底色。
- 右下角三行（`drawTips` 右对齐到棋盘右边界），自上而下：`当前时间 11:05`（12px `COLORS.muted`）/ `v2.3.1 · 游戏更新时间：2026/12/04`（11px `COLORS.mutedDim = '#5c6577'`）/ `滑动屏幕移动方块，相同数字相撞即合并`（11px `COLORS.mutedDim`）。三行等距 16px，`tipsClockY = tipsY - 32`、`tipsMetaY = tipsY - 16`、`tipsTextY = tipsY`。版本号与日期都取自 `src/meta.js` 的 `VERSION` / `UPDATE_DATE`，`render.js` 不再写死。`layout.js` 用 `contentBottom = tipsClockY - 12` 保证棋盘不压字，320×480 极矮屏验证过。
- 当前时间：`app.js` 的 `clockText(ms)` 取设备本地时区，格式 `HH:MM`（补零、不含秒），绘制时前缀「当前时间 」，每帧随 `view().clock` 刷新；与上报用的 `beijingStamp`（固定东八区）刻意分开——玩家看到的是自己手机上的钟。
- 布局要点：新游戏按钮紧贴最高分卡片下方、与卡片同宽同右边界（避开微信右上角胶囊）；棋盘在按钮行与右下角提示之间垂直居中；留言落在按钮行与棋盘之间空白带正中（`noticeY`）。
- 上报：`report()` 优先 `wx.reportEvent(eventName, data)`，缺失时回退 `wx.reportAnalytics`，再缺失则静默跳过；**小游戏没有 `wx.reportAnalytics` 的正式能力，这是曾经踩过的坑**。
- 北京时间：`beijingStamp(ms) = new Date(ms + 8h)` 后取 `getUTC*`，固定东八区、不随设备时区，格式 `2026-11-30 13:23:45`。

---

## 4. 版本演进（全部已 `√ upload`，均为开发/体验版）

| 版本 | 包体 | 内容 |
| --- | --- | --- |
| 1.0.0 | 11.8 KB | 小游戏 Canvas 版移植完成 |
| 1.0.1 | — | 删副标题与多余提示；新游戏按钮移到最高分卡片下方；棋盘垂直居中 |
| 1.1.0 | 11.7 KB | 首次合成 2048 浮现「或许，一切都有尽头」 |
| 1.1.1 | 12.1 KB | 留言改白色加粗辉光 + 快速呼吸闪烁 10s |
| 1.1.2 | 12.0 KB | 改为原位淡入 → 慢速闪烁 → 原位淡出（后续版本已改为按字数决定时长） |
| 1.2.0 | 12.0 KB | 4096 第二句「这世上，到底什么是永久的」 |
| 1.2.1 | 12.2 KB | 说明移到右下角 + 游戏更新时间 2026/11/30 |
| 1.3.0 | 12.3 KB | 8192 第三句「罗辑把希望寄托在石头上，期限是一亿年」+ 长文案自动缩字 |
| 1.4.0 | 12.7 KB | 接入 512+ 上报（初版 `tile_milestone`） |
| 1.5.0 | 12.9 KB | 上报口径改为北京时间绝对时间戳 |
| **1.5.1** | **12.9 KB** | 事件名/字段与 We分析后台对齐（`tile_reach` / `round_start`），提交时间 14:26:07，版本页自动带「体验版」标记 |
| **1.5.2** | **15.8 KB** | 右下角更新时间前加 `v` 版本号；快滑阈值按速度放宽；无解时轻提示不自动重开；切后台存档续玩；横屏布局修正 |
| 2.0.0 | — | **未上传（跳过）**：方块台词机制成型（首次台词 + 点击句库 + 加权抽取 + 方块本体色 + 右下角当前时间） |
| **2.1.0** | **36.9 KB** | 句库正式写满 —— 17 个方块各 50 句、各有性格与首次台词；点击方块说话（淡入 0.26s → 停 2.6s → 淡出 0.42s，不闪烁）；滑动或再点即由亮到暗收场；台词字与辉光用该方块本体颜色；右下角三行「当前时间 / 版本 / 说明」 |
| **2.1.1** | **38.0 KB** | 点击方块时它弹一下（300ms 弹性，峰值 1.17 → 回弹 0.94 → 归位 1）；新局固定生成两块 2（位置随机）并立刻播 2 的开场白；同步至 GitHub `Fingwhy/AI-MADE` |
| **2.1.2** | **42.0 KB** | 句子库修订为每块 30 句（按人格重写，131072 仍是「恭喜」独一句，共 481 句）；新增 `src/dialogue.js` 邻居对白（尚未接入，未打进包） |
| **2.1.3** | **35.2 KB** | 台词辉光减半并压一层无阴影实心字；方块数字字号取整、坐标对齐整数像素；`game.js` 缩放系数取 `canvas.width / windowWidth`，DPR 上限 3 |
| **2.2.1** | **37.1 KB** | 台词停留时长改为按字数计算（`0.9s + 0.2s×字数`，夹在 1.5~5.2s），首次合成不再固定 14 秒；点别的方块立即换话说、不再排队；滑动不算打断，只有说话那块被吃掉/合并才收场；滑动与落定过程中说话方块照样起伏发光（周期 2200ms） |
| 2.1.6 | 36.0 KB | 台词辉光压到字号的 0.22 倍（自 0.5）；`layout.js` 新增 `snap()` / `snapFont()`，字号、基线、方块数字坐标吸附到整数物理像素（真机 DPR 2.75 这类非整数不再把笔画摊半像素）；`MESSAGE_INK_IN` 600→320ms，淡入时字先到位、只有辉光在呼吸 |
| **2.3.0** | **37.5 KB** | 合成时的画面震动（第一版，**无方向**）——整块内容横向甩一下，普通 2.5px、512 以上 6px，180ms 内按 `sin(tπ6)*0.7 + sin(tπ13)*0.3` × `(1-t)²` 衰减归零；`wx.vibrateShort` 由 light 升 heavy；位移吸附到整数物理像素，不影响文字清晰度 |
| **2.3.1** | **37.6 KB** | **当前线上最新（已上传体验版）**：震动方向跟着滑动走 —— 向左划就先往左甩再弹回右边（`SHAKE_DIRS` 按四方向分轴），曲线换成阻尼振荡 `sin(2π·1.2t)·e^(-0.6t)·(1-t)^1.2`，35ms 冲到峰值、100~130ms 弹到反向最深（约峰值 34%）、155ms 归零；`view.shake` 由标量改为 `{x, y}` 向量，`render.draw()` 两个轴都吸附整数物理像素；已同步至 GitHub `Fingwhy/AI-MADE` |

上传命令模板（在开发者工具已启动的前提下）：

```bash
"D:/微信web开发者工具/cli.bat" upload \
  --project "<新工作区>/game2048-game" \
  -v 2.3.1 -d "版本说明（建议中文）"
```

---

## 5. 测试与验收体系

`tests/` 在小程序目录之外，**不参与打包**，直接 `node <file>` 运行，无需安装任何依赖：

| 文件 | 行数 | 内容 | 本次实测 |
| --- | --- | --- | --- |
| `game.test.js` | 1551 | 用假 wx / 假 canvas 无头跑入口、布局几何、四方向滑动、合并计分、留言与台词曲线、点击弹性、句库与抽取、上报字段、重开、超大数渲染、合成震动方向与阻尼曲线 | **328 断言 ALL PASS** |
| `parity.test.js` | 223 | 与 `reference-2048.js`（原版规则忠实移植）逐帧对拍 + 分布统计；历史结论：300 局 / 35619 步棋盘、分数、新块、可移动判定全部一致 | **41 断言 ALL PASS** |
| `page.test.js` | 216 | 模拟 Page 运行时验证小程序版交互层、2048 不拦截、大数配色、连续 120 步坐标不重叠 | **34 断言 ALL PASS** |
| `static.test.js` | 117 | 原生小程序工程静态校验：JSON / 页面文件 / 模块引用 / WXML 标签与事件 / WXSS 括号与类名 | **STATIC CHECK PASS** |
| `reference-2048.js` | 188 | 标准 2048 参考实现，仅测试用 | — |
| `preview/build-demo.js` | 462 | 把真实 app/layout/render/theme/lines/规则层内联成 `demo-2048.html`，用假 wx 回放「摆盘 → 合成 → 淡入 → 停留 → 淡出」；底部时间轴按当前这句话的字数动态分三段 | 可重建 |
| `preview/build-preview.js` | 139 | 把真实 layout/theme/lines/render 内联成 `notice-preview.html`，单场景像素核对 | 可重建 |
| `preview/demo-2048.html` | 429 | 全过程演示成品，支持 `?scene=2048|4096|8192|16384`、`?at=毫秒` 冻结帧、`&dpr=`、`&tap=&hold=` | 已与源码同步 |
| `preview/notice-preview.html` | 117 | 留言 / 右下角排版预览，支持 `#a|b|c|d`（常规）与 `#e|f|g`（16384 最长句） | 已与源码同步 |

一键回归：

```bash
cd <新工作区>
for f in tests/game.test.js tests/parity.test.js tests/page.test.js tests/static.test.js; do node "$f"; done
node tests/preview/build-demo.js      # 源码改动后重新生成演示页
node tests/preview/build-preview.js  # 源码改动后重新生成预览页
```

注意：演示页是**源码内联快照**，改了 `src/` 必须重跑构建器。演示页时钟必须与 `Date.now()` 同域，`?at=` 冻结帧用于截图核对；非选中标签页 rAF 会暂停，页面已加 `visibilitychange` 自动重播。

---

## 6. 云端状态（**不随文件迁移**）

### 微信公众平台

- AppID：`wx3e7f580c6c2d41c9`（小游戏类目，单向门，不能转回小程序）。
- 当前开发版本 **2.3.1** 带「体验版」标记（37.6 KB，2026-12-04 上传）；**线上版本 / 审核版本暂无**。提交新版本后版本页会自动给最新版本加体验版标记，无需手动点「选为体验版」。
- 体验成员名单在「版本管理 → 体验成员」，需在新环境确认成员是否仍可访问。
- 官方标准统计（如「小游戏数据」）**只统计正式版**，体验版/开发版不计入；游戏内分数与里程碑必须靠自定义上报。

### We分析（`wedata.weixin.qq.com`）

代码最终上报口径（与后台配置必须严格一致）：

| 事件 ID | 中文名 | 属性 |
| --- | --- | --- |
| `tile_reach` | 方块里程碑 | `tile_val` 整数（方块数值）、`seq_no` 整数（本局第几次）、`reach_ts` 字符（达成时间，北京时间到秒）、`score_now` 整数（当时得分）；默认 `app_state` |
| `round_start` | 开局时间 | `start_ts` 字符（开始时间，北京时间到秒）；默认 `app_state` |

- 两个事件均已配中文名称、说明、属性描述，均已指定测试者「薯条」并启动「收集数据」。
- **不需要新建 `answer_16384`**：16384 的双选项方案已取消（2026-12-03），代码不再上报该事件，后台也就无需创建。
- 三类统计需求的实现：① 512+ 达成时间 → `reach_ts`；② 新一局开始时间 → `start_ts`；③ 全体用户 512+ 总次数 → `tile_reach` 的事件次数（PV 即合计次数，UV 是人数），无需额外代码。
- 旧事件 `tile_milestone`「2048里程碑」**保留未删**（有 1 条测试数据，平台删除不可逆），代码已不再引用。其属性 `seconds` 已有数据，平台不允许删除/改名，这也是当初改用新事件的原因。
- 平台要求 `wx.reportEvent` 基础库 ≥ 2.14.4；真机 3.18.0，满足。
- 已保存的中文分析：「512及以上达成次数（按方块数值）」＝ 方块里程碑 的 次数，分组 方块数值(`tile_val`)。

### 数据查看入口（实测）

| 入口 | 用途 |
| --- | --- |
| 数据管理 → 上报管理 → 事件监控 → **事件日志** | 逐条实时明细，含属性值与「上报正常/有误」。**当天唯一能看到实时数据的地方**，默认窗口最近 2 小时 |
| 数据管理 → 上报管理 → 事件配置 → 某事件 → **测试事件** | 选测试者后「收集数据」，触发上报约 10 秒内出记录 |
| 行为分析 → **事件分析** | 聚合分析，列表默认空，必须「新建分析」 |

两个默认坑：聚合是 **T+1**，今天数据次日才出（选「过去 7 天」也只到前一天）；分析页左上角固定标「正式版」，体验版数据在该口径下看不到，现阶段验证只能靠事件日志 / 测试事件。

已验证记录：`round_start` / `start_ts: 2026-11-30 14:37:15` / 上报正常，说明 1.5.1 体验版已被打开且新事件生效；`tile_reach` 当时尚无记录（还没在新版里合出 512）。

---

## 7. 环境与外部依赖

| 项 | 值 / 说明 |
| --- | --- |
| 微信开发者工具 | `D:\微信web开发者工具`，CLI 为 `cli.bat`（另有 `wechatide.cmd`） |
| Node.js | 仅用于跑测试与预览构建器，无第三方包 |
| 应用卡 | `wbapp_UEt1ObImMIdB469MDZIA3M`，名称「2048 数字方块」，类型 `miniprogram`，**未发布**，预览卡已注册 |
| 基础库 | 本地 `3.18.1`，真机 `3.18.0` |
| 技能/模板 | `workbuddy_miniprogram_scaffold` 曾报模板哈希不匹配，改为直接复制技能自带模板 `assets/templates/native-basic/1.0.0/`；参考副本 `~/.workbuddy/references/wechatide-skill` |

已知环境坑：

1. **CLI 代理**：上传时继承系统代理 `127.0.0.1:7897`（代理软件未启动）会 `ECONNRESET`。解法：`cli quit` 后以 `env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy NO_PROXY=*` 重新拉起再上传。
2. CLI upload 输出里的 `reg.exe` 被安全策略拦截提示可忽略，只要出现 `√ upload` 即成功。
3. 画布自动化 `automation_game_action` 报 automator timeout，**不可用**；验证靠无头测试 + 浏览器预览。
4. 小程序侧模拟器截图有帧延迟，状态改动需 `simulator_refresh`；`automation_element_action` 合成 touchend 坐标恒为 0，不能验证滑动方向。
5. 受控浏览器截图曾出现窗口尺寸异常 / 图片超 10 MiB，与页面无关；当时改用 vm 无头驱动内联脚本，或用本机 Edge 打开本地预览核对。
6. 微信公众平台 / We分析 需要扫码登录；事件属性一旦有数据就不可删除、不可改名。

---

## 8. 迁移操作清单

### 必带（直接整目录复制）

- `game2048-game/`（**全部**，含两个 `project.*.config.json`）
- `game2048/`（规则层与测试基线依赖它，`tests/*.test.js` 直接 require）
- `tests/`（含 `preview/*.html` 成品）
- `.workbuddy/`（**项目数据不是临时缓存**，含应用卡清单与三份工作日志，是新工作区最重要的历史上下文）
- `.wbapp_UEt1ObImMIdB469MDZIA3M.genie`
- `WORKSPACE_SUMMARY.md`（本文档）

### 迁移后必须修改 / 确认

1. `.wbapp_UEt1ObImMIdB469MDZIA3M.genie` 的 `localDir` 改成新工作区的 `game2048` 绝对路径（当前为旧路径）；`applications.yaml` 的 `locator` 保持不变即可。
2. 所有 CLI 命令里的 `--project` 路径换成新工作区路径；开发者工具里重新「导入项目」时也指向新的 `game2048-game/`。
3. **若沿用同一微信账号**：`appid` 两处都不用改，体验版、体验成员、We分析事件配置、保存的分析全部自动继承，无需重建。
4. **若换新账号**：两个 `project.config.json` 的 `appid` 都要改；并且要在 We分析重新建 `tile_reach` / `round_start` 两个事件及全部中文属性（否则上报数据会被丢弃）、重新指定测试者并启动收集、重新建事件分析；体验版与体验成员也要重新设置。
5. `.workbuddy/memory/*.md` 里的旧路径只是历史日志，**保留即可，不必改写**（日志是追加式的）。
6. 发版只需改 `game2048-game/src/meta.js` 两行：`VERSION` 与 `UPDATE_DATE`（右下角显示 `v2.3.1 · 游戏更新时间：2026/12/04`）；`render.js` 已不再写死任何版本或日期。

### 可选丢弃

- `tests/preview/*.html` 是构建产物，随时可用两个 `build-*.js` 重建；但带着更省事。
- `game2048/` 若确定不再需要小程序版，理论上可删，但 `tests/page.test.js`、`tests/static.test.js`、`tests/parity.test.js` 和 `game.test.js` 的一致性断言都会失效，**建议保留**。

### 迁移后验收顺序

1. `node tests/game.test.js && node tests/parity.test.js && node tests/page.test.js && node tests/static.test.js` → 全绿。
2. `node tests/preview/build-demo.js && node tests/preview/build-preview.js` → 能重建且 HTML 中含三条文案与更新时间。
3. 开发者工具导入 `game2048-game/`，模拟器打开确认无报错（重点看 Canvas 与 `wx.reportEvent`）。
4. CLI 上传一个新版本号 → 出现 `√ upload` → 公众平台版本页确认带「体验版」标记。
5. 体验版开局 → We分析「事件日志」看 `round_start` / `start_ts`；再合出 512 → 看 `tile_reach` / `reach_ts`、`tile_val`、`seq_no`、`score_now`。
6. 次日到「行为分析 → 事件分析」看聚合（注意正式版口径）。

---

## 9. 遗留待办与未决事项

- `tile_reach` 尚缺真实里程碑数据验证（需要在 2.3.1 体验版里真正合出 512），事件日志中已确认 `round_start` 正常。
- 聚合口径仍是「正式版」且 T+1；若要看所有用户合计次数，需先发布正式版，或临时用事件日志按条统计。
- 旧事件 `tile_milestone` 可在确认新链路稳定后再考虑清理（平台删除不可逆）。
- 线上版本 / 审核版本尚无，若打算正式发布需另走提审流程。
- 「体验成员是否已能玩到改过的版本」这个问题当时被新话题打断，结论未最终确认；迁移后建议在「版本管理 → 体验成员」再核一遍。
- 应用卡预览指向的是**旧小程序目录** `game2048`，与当前主线小游戏不一致；若还要用应用卡预览，需在平台侧改指向或重新注册。

---

## 10. 完整文件清单（含本文档；大小为近似磁盘占用）

| 路径 | 大小 | 说明 |
| --- | --- | --- |
| `.wbapp_UEt1ObImMIdB469MDZIA3M.genie` | 1 KB | 应用卡：appId / name / localDir / appType |
| `.workbuddy/applications.yaml` | 1 KB | 应用卡清单 |
| `.workbuddy/memory/2026-11-27.md` | 8 KB | 立项、对拍校准、取消上限、小游戏移植 |
| `.workbuddy/memory/2026-11-28.md` | 12 KB | 1.0.1 ~ 1.5.0 全部迭代记录 |
| `.workbuddy/memory/2026-11-30.md` | 4 KB | 1.5.1、We分析对齐、数据查看路径 |
| `.workbuddy/memory/2026-12-01.md` | 2 KB | 1.5.2 版本号显示、手感修复、上传记录 |
| `.workbuddy/memory/2026-12-02.md` | 3 KB | 16384 提问 + 双选项（已取消） |
| `.workbuddy/memory/2026-12-03.md` | 6 KB | 单句留言、右下角当前时间、2.0.0 台词机制、2.1.0 句库写满并上传、2.1.1 开局两块 2 与点击弹性、2.1.3 台词不透明度分离、2.1.6 辉光收薄与像素吸附、说话方块持续起伏 |
| `.workbuddy/memory/2026-12-04.md` | 16 KB | 台词节奏改造、移动中保持动效、2.2.1 / 2.3.0 / 2.3.1 上传、合成画面震动、开发者工具代理报错 |
| `game2048/app.js` | 1 KB | 小程序 App 入口 |
| `game2048/app.json` | 1 KB | 页面注册、深色导航栏 |
| `game2048/app.wxss` | 1 KB | 全局样式 |
| `game2048/sitemap.json` | 1 KB | 站点地图 |
| `game2048/pages/index/index.js` | 8 KB | 小程序页面逻辑：滑动、两阶段动画、上限移除 |
| `game2048/pages/index/index.json` | 1 KB | 页面配置 |
| `game2048/pages/index/index.wxml` | 4 KB | 页面结构 |
| `game2048/pages/index/index.wxss` | 8 KB | 棋盘 / 方块档位配色 / 大数字号 / 动画 |
| `game2048/project.config.json` | 4 KB | 小程序项目配置（appid 同主线） |
| `game2048/project.private.config.json` | 4 KB | 本地工具设置 |
| `game2048/utils/game-2048.js` | 8 KB | 规则层（基线副本） |
| `game2048-game/game.js` | 4 KB | ★ 小游戏入口 |
| `game2048-game/game.json` | 1 KB | ★ 竖屏等游戏配置 |
| `game2048-game/src/app.js` | 29 KB | ★ 状态机 / 留言与台词 / 上报 |
| `game2048-game/src/layout.js` | 4 KB | ★ 布局几何 |
| `game2048-game/src/lines.js` | 27 KB | ★ 台词库（17 方块 × 50 句） |
| `game2048-game/src/render.js` | 11 KB | ★ Canvas 绘制 |
| `game2048-game/src/theme.js` | 4 KB | ★ 配色与字号、台词字色提亮 |
| `game2048-game/utils/game-2048.js` | 8 KB | ★ 规则层（与基线逐字节相同） |
| `game2048-game/project.config.json` | 4 KB | ★ 上传项目配置 |
| `game2048-game/project.private.config.json` | 4 KB | 本地工具设置、基础库 3.18.1 |
| `tests/game.test.js` | 81 KB | 小游戏无头回归测试（328） |
| `tests/parity.test.js` | 12 KB | 与原版规则对拍（41） |
| `tests/page.test.js` | 12 KB | 小程序交互层测试（34） |
| `tests/static.test.js` | 8 KB | 工程静态校验 |
| `tests/reference-2048.js` | 8 KB | 标准 2048 参考实现 |
| `tests/preview/build-demo.js` | 12 KB | 演示页构建器 |
| `tests/preview/build-preview.js` | 8 KB | 预览页构建器 |
| `tests/preview/demo-2048.html` | 84 KB | 全过程演示成品 |
| `tests/preview/notice-preview.html` | 47 KB | 排版预览成品 |
| `WORKSPACE_SUMMARY.md` | 本文档 | 迁移交接总结 |
