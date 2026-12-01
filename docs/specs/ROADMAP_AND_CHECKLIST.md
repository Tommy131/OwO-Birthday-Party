# 开发流程图与优先开发清单（Roadmap & Checklist）

> 所属权威设计：[DESIGN.md](../DESIGN.md) · 对标标准：ISO/IEC/IEEE 12207（生命周期里程碑）

## 1. 完整开发流程图（Milestone Gate Workflow）

```mermaid
flowchart LR
  M0["M0: 工程初始化\n架构/规范/i18n基线/OIDC核验"] --> Gate{"主人审批闸门\n已全部确认并锁定"}
  Gate -->|已批准| M1["M1: 核心底座与提前注册\nSSO BFF + 邀请函RSVP + 房间WS + 本机AI适配"]
  M1 --> M2["M2: 拍立得照片墙\n拆自New-Year-Celebration + 翻转祝福 + 大屏舞台"]
  M2 --> M3["M3: AI裁判与双游戏\n谁是卧底四语对齐 + 狼人杀状态机 + CosyVoice/ChatGPT CLI"]
  M3 --> M4["M4: 友情破冰与全面验收\n任务卡/Trivia/切蛋糕 + WCAG AA + E2E"]
  M4 --> M5["M5: 备份与安全发布\n不可变构建/HASH校验/回滚演练"]
```

---

## 2. 按优先级分级的开发清单

### P0 — 聚会可用最小闭环（Must Have · M1–M3 核心）

| ID | 里程碑 | 状态 | 任务项 | 对应 FR/NFR | 涉及模块 | 验收标准（DoD） |
|---|---|---|---|---|---|---|
| P0-1 | M1 | 已完成 | 安装依赖、配置 Fastify + `node:sqlite` (WAL) + Vite 与生命周期管理 | NFR-1, NFR-4 | `server/framework/` | `typecheck` / `lint` 零告警，`healthz` 正常启停 |
| P0-2 | M1 | 已完成 | 全员强制 OwO SSO (OIDC PKCE + `/oidc/callback` + BFF Cookie)、首次部署向导与动态房间权限 | FR-1, FR-9, NFR-3 | `server/features/setup/`, `server/features/auth/`, `src/modules/setup/` | 首次部署可配置管理员与开房策略，完成后锁定为仅 Host 可改；Secret/Client ID 不进 Git |
| P0-3 | M1 | 已完成 | 四语 Localizer（`de`/`en`/`zh-CN`/`id`）与运行时无刷新切换 | FR-2, NFR-5 | `src/core/i18n/`, `locales/` | 四语切换即时生效，缺失显示 key，`check_i18n.py` 退出码 0 |
| P0-4 | M1 | 已完成 | 多语生日邀请函 + 富文本宿主留言 + OpenStreetMap 选址（点选/自动补全/当前定位）与 RSVP | FR-8, FR-1 | `server/features/invitations/`, `src/modules/invitations/` | 支持 OSM 点选、Nominatim 模糊补全与浏览器定位，公开页展示地图与富文本，提交 RSVP 强制 SSO |
| P0-5 | M1 | 已完成 | 派对房间与双通道 WebSocket（Public 广播 + Private 定向通道 + 升级鉴权） | FR-4, NFR-2, NFR-3 | `server/features/rooms/`, `server/features/realtime/` | 匿名 WS 握手被拒 401，断线重连快照同步，Private 消息绝不串发 |
| P0-6 | M1 | 已完成 | 生日派对「毛玻璃 × 工业风」UI 设计系统壳层、三态主题与全局后台音乐播放器 | NFR-5 | `src/core/theme/`, `src/app/`, `src/modules/music-player/` | 320–1440px 无横向溢出，支持自定义本地/URL 背景音乐跨页续播 |
| P0-7 | M1 | 已完成 | 本机 AI 算力适配底座（CosyVoice HTTP + ChatGPT CLI `execFile` + 四语确定性降级） | FR-6, NFR-2, NFR-3 | `server/features/ai-host/` | 服务未启用/超时/报错自动降级且不注入 shell |
| P0-8 | M2 | 已完成 | 拍立得照片墙全栈实现：多比例自适应相框、上传落盘与魔数校验 | FR-3, NFR-1, NFR-3 | `server/features/photo-wall/`, `src/modules/photo-wall/` | 合法图片落盘并安全分发；非法类型/超大文件返回 4xx |
| P0-9 | M2 | 已完成 | 全屏自由拖拽拍立得墙、背面翻转四语祝福、单人单类回应切换与客厅大屏轮播 | FR-3 | `src/modules/photo-wall/`, `src/modules/tv-stage/` | 支持自由拖拽、单次切换回应及客厅大屏同步轮播 |
| P0-10 | M3 | 已完成 | “谁是卧底？”确定性状态机 + 四语语义对齐 12 组词库 + 自动推理与私人底牌隔离 | FR-5, NFR-2 | `src/modules/party-games/`, `server/features/party-games/`, `data/games/` | 发词→发言→投票→胜负全链路及单局独占 409 锁定全覆盖 |
| P0-11 | M3 | 已完成 | “狼人杀”确定性状态机 + 写实立绘/场景/BGM 音效 + AI 裁判全局控制 | FR-6, NFR-2, NFR-6 | `src/modules/party-games/`, `server/features/party-games/`, `public/assets/games/` | 角色私密推送隔离、昼夜场景与 BGM/音效联动、AI 故障自动降级 |

### P1 — 强烈推荐的聚会体验增强（Should Have · M4）

| ID | 里程碑 | 状态 | 任务项 | 对应 FR/NFR | 涉及模块 | 验收标准（DoD） |
|---|---|---|---|---|---|---|
| P1-1 | M4 | 已完成 | **秘密破冰任务卡（Secret Icebreaker Missions）** | FR-7 | `src/modules/party-games/`, `server/features/party-games/` | 支持领卡打卡与服务端按用户持久化得分 |
| P1-2 | M4 | 已完成 | **寿星快问快答（Birthday Host Trivia）** | FR-7 | `src/modules/party-games/`, `server/features/party-games/` | 支持四语问答、即时冷知识揭晓与积分统计 |
| P1-3 | M4 | 已完成 | **拍立得聚会纪念册一键导出**（含照片与背面四语祝福离线归档 HTML） | FR-3 | `server/features/photo-wall/`, `src/modules/photo-wall/` | 支持服务端及前端离线生成可下载 HTML 相册归档 |
| P1-4 | M4 | 已完成 | **ChatGPT CLI 赛后趣味战报**（复盘高光与胜负汇总） | FR-5, FR-6 | `server/features/party-games/`, `src/modules/party-games/` | 游戏结束后一键生成四语赛后战报 |
| P1-5 | M4 | 已完成 | Playwright E2E 回归用例 + 视口响应式回归 | NFR-5, NFR-6 | `tests/e2e/` | 覆盖 Setup 锁、富文本邀请、拍立得、游戏单局锁、音乐 Dock 与无溢出校验 |

### P2 — 锦上添花的聚会仪式感（Could Have · M4/M5 可选）

| ID | 里程碑 | 状态 | 任务项 | 对应 FR/NFR | 涉及模块 | 验收标准（DoD） |
|---|---|---|---|---|---|---|
| P2-1 | M4 | 已完成 | **大屏生日祝福弹幕与切蛋糕倒计时庆典** | FR-7 | `src/modules/tv-stage/`, `server/features/photo-wall/` | 倒计时归零或触发庆典展示生日横幅，支持实时弹幕持久化 |
| P2-2 | M5 | 已完成 | **发布产物 SHA-256 校验与 SQLite 备份恢复演练** | NFR-2, NFR-3 | `scripts/release_verify.mjs` | 校验 `dist`/`dist-server` 清单并完成临时库 `VACUUM INTO` + `integrity_check` |
| P2-4 | M5 | 已完成 | **派对反馈板块**：固定四语问答 + 最满意环节 / 吃得习惯吗 + 可选留言，可匿名，Host 手动开放并查看汇总 | FR-11 | `server/features/feedback/`, `src/modules/feedback/`, `data/feedback/` | 仅确认出席者可提交；匿名在服务端隐藏姓名；汇总仅 Host 可见 |
| P2-3 | M5 | 已完成 | **生产部署就绪配置（反代 / Docker / 上线自检脚本）与外置任务词库** | NFR-1, NFR-4 | `deploy/`, `scripts/preflight_check.mjs`, `data/games/` | `npm run preflight` 脱敏校验环境与游戏 JSON，反代模板含 HTTPS 与 `/ws` 转发 |

### v0.2.0 — 现场可用性修订（见 [ADR-0006](../adr/0006-current-party-room-and-authoritative-games.md)）

> v0.1.0 中 P0-8 至 P0-11、P1-1、P1-2、P2-1 虽标记完成，实际无法在生产环境使用，本版本重做并补上端到端验证。

| ID | 状态 | 任务项 | 验证 |
|---|---|---|---|
| R-1 | 已完成 | 当前房间、成员身份、在线名单 | `tests/integration/rooms/`、`tests/e2e/partyRoom.spec.ts` |
| R-2 | 已完成 | 照片上传修复、删除、翻译、限流 | `tests/integration/photo-wall/` |
| R-3 | 已完成 | 权威游戏引擎、大厅、权限、视图隔离 | `tests/unit/party-games/`、`tests/e2e/games.spec.ts` |
| R-4 | 已完成 | 四语动画教学 | `tests/e2e/games.spec.ts`、`tests/unit/localization/` |
| R-5 | 已完成 | 大屏、错误本地化、移除演示模式 | `tests/e2e/` |
| R-6 | 已完成 | 邀请函地址隐私、拆信动画、倒计时卡片、寿星设定切蛋糕时间 | `tests/e2e/invitation.spec.ts`、`tests/integration/invitations/` |
| R-7 | 已完成 | 游戏体验：身份确认、私密笔记、任务并行、自动推进、全局提醒、页面地址 | `tests/unit/party-games/`、`tests/e2e/games.spec.ts`、`tests/e2e/navigation.spec.ts` |
| R-8 | 已完成 | 照片墙手机体验、大屏演示模式、触控与焦点无障碍 | `tests/e2e/photoWall.spec.ts` |
| R-9 | 代码完成，待部署 | 生产部署与真机冒烟（iOS / Android） | [DEPLOYMENT.md](DEPLOYMENT.md) |

### 后续

- 在真机 iOS Safari 上确认声音唤醒与 HEIC 照片。
- 启用 CosyVoice / ChatGPT CLI 后做一次联调。
- 前端按页面做代码分割（当前单包约 1 MB）。

