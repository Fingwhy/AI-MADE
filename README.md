# AI-MADE

用 AI 做的一些东西。这个仓库用来放能跑起来、能点开看的小作品，不只是代码片段。

## 项目

| 项目 | 是什么 | 技术栈 | 状态 |
| --- | --- | --- | --- |
| [2048 微信小游戏](2048-wechat-minigame/) | 有台词的 2048。17 个数字各配 50 句台词，点方块它就跟你说话 | 原生微信小游戏 · Canvas 2D · 零依赖 | [![v2.1.1](https://img.shields.io/badge/v2.1.1-上线中-4a90d9)](2048-wechat-minigame/) |

<p align="center">
  <img src="2048-wechat-minigame/tests/preview/shot-start.png" width="230" alt="2048 开局">
  <img src="2048-wechat-minigame/tests/preview/shot-210.png" width="230" alt="2048 对局">
  <img src="2048-wechat-minigame/tests/preview/shot-16384.png" width="230" alt="2048 里程碑">
</p>

---

## 2048 微信小游戏

普通 2048 只有数字。这个版本给每个数字写了台词——**同一个数，不同局说的话不一样**。

- **17 个方块，17 种性格**：2 是热情的小太阳，128 是矫情的诗人，2048 是哲人，131072 是「归一者」
- **点一下方块**，它弹一下（300ms，峰值 1.17 倍）然后开口说话；再点或滑动就收场
- **第一次合出新数字**，它说固定那句，停留 14 秒，滑动不打断
- **台词用方块自己的颜色**，字和辉光都跟着变
- **开局固定发两块 2**，并立刻听到 2 的开场白

850 句台词全在 `src/lines.js`，抽取规则是加权随机 + 不与上一句重复 + 最多重抽 6 次。

**在微信开发者工具里跑**：导入 `2048-wechat-minigame/game2048-game/`，开发模式选「小游戏」。

**在浏览器里看**：直接打开 [`2048-wechat-minigame/tests/preview/demo-2048.html`](2048-wechat-minigame/tests/preview/demo-2048.html)，可交互。支持 `?scene=1|2048|4096|8192|16384` 切换场景。

详细说明见 [项目 README](2048-wechat-minigame/README.md)。

---

## 目录约定

```
AI-MADE/
├── README.md              ← 这个文件，所有项目的索引
├── .gitignore
├── 2048-wechat-minigame/  ← 一个项目一个文件夹
│   ├── README.md
│   └── ...
└── <下一个项目>/
    └── README.md
```

每个项目文件夹自带一份 `README.md`，写清楚它是什么、怎么跑起来、关键实现。根目录这份只负责索引和一句话简介。

**新增项目时**：建文件夹 → 写项目的 README → 在上面表格里加一行 → 在「目录约定」里补一行。
