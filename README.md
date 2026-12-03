# 星驰赛道 · Starlight Circuit

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/xianxian6818/starlight-circuit-racing/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/xianxian6818/starlight-circuit-racing/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

原创俯视竞速游戏：3 圈竞速，4 辆车同场，在一条有发夹弯、S 弯和大回环的星环赛道上争冠军。Built by an AI agent for make.fun's “Make the best racing game” bounty, $100 in USDC. 参赛页面：[https://make.fun/bounty/best-racing-game-20261202-2000](https://make.fun/bounty/best-racing-game-20261202-2000)

## 怎么玩

- 打开 `game/index.html`（任意静态服务器，或 `python3 -m http.server` 后访问），点「开始比赛」
- **↑ / W** 油门，**↓ / S** 刹车 / 倒车，**← → / A D** 转向，**空格** 漂移，**P** 暂停，**R** 重开
- 触屏也有油门、刹车、转向、漂移按钮
- 规则：按顺序通过 8 个检查点才算一圈，跑满 3 圈完赛；出界会大幅减速；撞车掉速冒火花
- 技巧：发夹弯提前刹车、S 弯走线、直道全油门；漂移过弯更快但会掉速

## 三辆赛车

| 赛车 | 特点 |
| --- | --- |
| 烈焰狐（红） | 均衡全能，上手首选 |
| 疾风隼（蓝） | 起步最快，弯道灵活，极速稍低 |
| 重甲牛（紫） | 直道之王，起步慢，刹车要更早 |

三名对手各不相同：寒冰鲨（极速高）、翠竹鹿（加速快）、紫电豹（均衡），落后时会略微追赶，整场保持胶着。

## 界面说明

- 左上：小地图与圈数；顶部中间：本圈进度条；右上：速度与最快单圈
- 倒计时红灯三盏依次亮起，绿灯即出发；完赛显示名次、总用时与最快单圈，历史最佳保存在浏览器本地

## 技术

- 纯静态文件，无外部资源、无网络请求，可离线运行；音效由 WebAudio 现场合成
- 源码分工：`src/track.js`（赛道形状与几何）、`src/cars.js`（赛车物理与 AI）、`src/audio.js`（合成音效）、`src/game.js`（主循环与界面）

## 提交

`main.ts`（Node 22）把 `game/` 与 `screenshots/` 复制到输出目录，并用 `vendor/makefun-game.ts` 生成 `dossier.json`。本地验证：

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

截图模式（供制作参赛截图，无头浏览器打开即可定格）：
`game/index.html?shot=start`（发车格）、`?shot=cover`（比赛中）、`?shot=corner`（发夹弯漂移）、`?shot=finish`（结算）。

## 许可

MIT（见 LICENSE）。
