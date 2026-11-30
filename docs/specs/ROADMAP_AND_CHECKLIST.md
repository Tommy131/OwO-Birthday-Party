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

| ID | 里程碑 | 任务项 | 对应 FR/NFR | 涉及模块 | 验收标准（DoD） |
|---|---|---|---|---|---|
| P0-1 | M1 | 安装依赖、配置 Fastify + `node:sqlite` (WAL) + Vite 与生命周期管理 | NFR-1, NFR-4 | `server/framework/` | `typecheck` / `lint` 零告警，`healthz` 正常启停 |
| P0-2 | M1 | 全员强制 OwO SSO (OIDC PKCE + `/oidc/callback` + BFF Cookie)、首次部署向导与动态房间权限 | FR-1, FR-9, NFR-3 | `server/features/setup/`, `server/features/auth/`, `src/modules/setup/` | 首次部署可配置管理员与开房策略，完成后锁定为仅 Host 可改；Secret/Client ID 不进 Git |
| P0-3 | M1 | 四语 Localizer（`de`/`en`/`zh-CN`/`id`）与运行时无刷新切换 | FR-2, NFR-5 | `src/core/i18n/`, `locales/` | 四语切换即时生效，缺失显示 key，`check_i18n.py` 退出码 0 |
| P0-4 | M1 | 多语生日邀请函 + OpenStreetMap 选址（点选/自动补全/当前定位）与提前注册 RSVP | FR-8, FR-1 | `server/features/invitations/`, `src/modules/invitations/` | 支持 OSM 点选、Nominatim 模糊补全与浏览器定位，公开页展示地图，提交 RSVP 强制 SSO |
| P0-5 | M1 | 派对房间与双通道 WebSocket（Public 广播 + Private 定向通道 + 升级鉴权） | FR-4, NFR-2, NFR-3 | `server/features/rooms/`, `server/features/realtime/` | 匿名 WS 握手被拒 401，断线重连快照同步，Private 消息绝不串发 |
| P0-6 | M1 | 生日派对专属 UI 设计系统壳层（暖莓果红 × 香槟金、三态主题、防闪白） | NFR-5 | `src/core/theme/`, `src/app/` | 320–1440px 无横向溢出，WCAG AA 对比度与键盘焦点通过 |
| P0-7 | M1 | 本机 AI 算力适配底座（CosyVoice HTTP + ChatGPT CLI `execFile` + 四语确定性降级） | FR-6, NFR-2, NFR-3 | `server/features/ai-host/` | 服务未启用/超时/报错自动降级且不注入 shell |
| P0-8 | M2 | 拍立得照片墙核心（从 `New-Year-Celebration` 迁移升级）：上传/拍照、缩略图、魔数校验 | FR-3, NFR-1, NFR-3 | `server/features/photo-wall/`, `src/modules/photo-wall/` | 合法图片落盘并生成缩略图；非法类型/超大文件返回 4xx |
| P0-9 | M2 | 拍立得背面翻转祝福（四语互译/展示）+ 表情互动 + 客厅大屏轮播飞入模式 | FR-3 | `src/modules/photo-wall/`, `src/modules/tv-stage/` | 手机发图后 ≤ 1s 飞入大屏，点击拍立得可流畅翻转查看祝福 |
| P0-10 | M3 | “谁是卧底？”确定性状态机 + 四语语义对齐词库 + 发言计时 + 平票加赛 | FR-5, NFR-2 | `src/modules/party-games/undercover/`, `data/games/` | 4–15 人跑通发词→发言→投票→平票→胜负全链路，单元测试全覆盖 |
| P0-11 | M3 | “狼人杀”确定性状态机（6–15 人板子）+ CosyVoice 语音旁白 + ChatGPT CLI 进度分析 + iOS 声光降级 | FR-6, NFR-2, NFR-6 | `src/modules/party-games/werewolf/`, `server/features/party-games/` | 首夜/次夜动作结算准确，死因与底牌隔离，CosyVoice/CLI 故障自动降级 |

### P1 — 强烈推荐的聚会体验增强（Should Have · M4）

| ID | 里程碑 | 任务项 | 对应 FR/NFR | 涉及模块 | 验收标准（DoD） |
|---|---|---|---|---|---|
| P1-1 | M4 | **秘密破冰任务卡（Secret Icebreaker Missions）** | FR-7 | `src/modules/party-games/missions/` | 每人随机领取跨语言社交小任务，支持打卡验证与合拍联动 |
| P1-2 | M4 | **寿星快问快答（Birthday Host Trivia）** | FR-7 | `src/modules/party-games/trivia/` | 支持寿星预先出题（四语），大屏出题、手机抢答与实时积分榜 |
| P1-3 | M4 | **拍立得聚会纪念册一键导出**（含照片原图 + 背面四语祝福归档） | FR-3 | `server/features/photo-wall/` | 主机点击导出生成完整可离线打开的纪念包 |
| P1-4 | M4 | **ChatGPT CLI 赛后趣味战报**（复盘高光与投票轨迹） | FR-5, FR-6 | `server/features/ai-host/` | 游戏结束后生成四语复盘卡片并可分享至照片墙 |
| P1-5 | M4 | 全量 Playwright E2E + `axe-core` 无障碍 + 400% 缩放回归 | NFR-5, NFR-6 | `tests/e2e/` | 浅/深主题、桌面/手机视口 `axe-core` 零严重违规 |

### P2 — 锦上添花的聚会仪式感（Could Have · M4/M5 可选）

| ID | 里程碑 | 任务项 | 对应 FR/NFR | 涉及模块 | 验收标准（DoD） |
|---|---|---|---|---|---|
| P2-1 | M4 | **大屏生日祝福弹幕与切蛋糕倒计时**（复用 `New-Year-Celebration` 烟花/倒计时创意） | FR-7 | `src/modules/tv-stage/` | 倒计时归零触发大屏烟花与四语祝福弹幕雨（尊重 `prefers-reduced-motion`） |
| P2-2 | M5 | **生产部署脚本、发布哈希校验与备份恢复演练** | NFR-2, NFR-3 | `scripts/`, `.github/workflows/` | 满足 `owo-frontend-ui-release` 备份、不可变产物、真实 URL 校验闭环 |
