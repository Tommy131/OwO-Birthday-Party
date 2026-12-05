# DESIGN — OwO-Birthday-Party

> 权威设计（SSOT）。本文件是唯一事实来源；[CLAUDE.md](../CLAUDE.md) 仅声明项目差异并指向这里。
> 对标标准：IEEE 1016（SDD）+ ISO/IEC/IEEE 42010（架构视图）+ ISO/IEC/IEEE 29148（需求可追溯）+ ISO/IEC 25010（质量模型）。

## 1. 定位与痛点

**一句话定位**：为 10 余位跨语言好友（德语 / 英语 / 中文 / 印尼语）聚会打造的实时派对 Web 应用——以**拍立得记忆照片墙**为核心情感载体，融合**多语提前邀请函 & OwO SSO 注册体系**、**本机算力驱动的 AI 裁判（CosyVoice 语音 + 本机小语言模型战报与翻译）**及破冰桌游。

**解决的核心痛点**：
1. **跨语言沟通门槛**：传统聚会游戏与祝福墙只有单一语言，导致不同母语的朋友参与感割裂。
2. **裁判/法官体验牺牲**：玩《狼人杀》或《谁是卧底》时总有一名朋友被迫当法官无法下场；需要 AI 作为中立朋友兼裁判接管流程、语音播报与局势分析。
3. **聚会前联络与照片归档分散**：聚会前需要带语言偏好的多语邀请函引导好友提前注册 OwO SSO；聚会现场需要拍立得大屏仪式感与纪念归档。

## 2. 采纳的工程原则（十二核心原则全采纳）

- [x] **声明式优先**：词库、狼人杀板子与模块菜单数据化，新增内容不改核心引擎。
- [x] **关注点分离**：领域状态机、应用编排、实时传输、本机 AI 适配与 React UI 严格分层。
- [x] **依赖单向**：外层指向内层；领域核心零框架、零 IO 依赖。
- [x] **模块化可插拔**：邀请函、房间大厅、照片墙、卧底、狼人杀、快问快答通过模块注册表接入。
- [x] **幂等可重入**：邀请函 RSVP、房间加入、照片上传、游戏阶段推进均带幂等守卫。
- [x] **可复现**：锁定 Node/TS/工具链版本与 lockfile，内置 `node:sqlite` 零外置数据库部署。
- [x] **零依赖落地（Web 端零安装）**：朋友手机浏览器即可使用，无需安装原生 App。
- [x] **失败隔离**：本机 CosyVoice 或语言模型超时/未开启时自动退回浏览器语音或本地四语模板，绝不中断派对。
- [x] **可观测**：结构化脱敏日志 + 房间在线状态 + 本机 AI 服务健康面板 + 断线重连提示。
- [x] **安全优先**：全员强制 OwO SSO (OIDC + PKCE + BFF HttpOnly Cookie)；Secret 不进前端、不进仓库；私密底牌严格隔离。
- [x] **最小权限**：区分 Host（寿星/管理员，白名单或首位登录）与 Guest（宾客）角色；管理操作服务端二次鉴权。
- [x] **单一事实来源（SSOT）**：服务端 SQLite 与状态机为唯一权威状态源。

## 3. 目标平台与工程基线

| 项 | 选择 |
|---|---|
| 前端栈 | React 19 + TypeScript（`strict: true`）+ Vite + 专属生日派对语义 CSS Tokens |
| 后端栈 | Node.js 24+ + TypeScript（`strict: true`）+ Fastify + WebSocket (`ws`) + 内置 `node:sqlite` (WAL) |
| 本机 AI 算力栈 | owo-ai-studio 网关：CosyVoice 语音旁白（中/英预设音色，异步任务接口）+ 本机小语言模型（OpenAI 兼容 HTTP；赛后战报/祝福翻译） |
| 支持平台矩阵 | 桌面端/客厅大屏（Chrome / Edge / Firefox / Safari 最新两版）；移动端（iOS Safari 16+、Android Chrome） |
| 响应式断点 | `320px` / `390px` / `768px` / `1024px` / `1440px`（无文档级横向溢出） |
| 编码与换行 | UTF-8（无 BOM）/ LF |
| 规模分级 | **B 档**（多用户实时 Web 应用，全套质量门禁） |

## 4. 需求（编号、可追溯）

### 功能性需求（FR）

- **FR-1（全员强制 OwO SSO 登录与权限控制）**：接入 OIDC Provider（Authorization Code + PKCE + BFF HttpOnly Session Cookie）。所有用户进入房间、提交 RSVP、上传照片或游玩游戏均**必须完成 OwO SSO 注册与登录**；管理员（`host`）判定与开房权限由首次部署初始化向导（FR-9）动态决定，支持仅首位登录用户为管理员或启用 `HOST_SSO_USERNAMES` 扩展。
- **FR-2（四语实时国际化）**：支持 `de`（德语）、`en`（英语）、`zh-CN`（中文）、`id`（印尼语）实时切换无需刷新；回退链 `当前语言 → en → key`；游戏词卡与系统提示四语同步对齐。
- **FR-3（拍立得记忆照片墙 · M2）**：从 `New-Year-Celebration` 抽取并升级——支持上传 / 现场拍照（浏览器端缩放重编码，去除定位等元数据）、手写体祝福与时间戳、点击翻转查看祝福（配置本机翻译器时附四语翻译，否则如实标注未翻译）、表情回应、作者或房主删除、大屏实时飞入轮播与一键导出纪念包。上传失败必须显示原因并保留已填内容。
- **FR-4（派对房间与双通道实时同步 · M1）**：支持创建房间（权限受 `room_creation_policy` 控制）与 6 位房间码或二维码链接加入；登录后自动回到记住的房间或唯一开放的房间；房间级接口与 WebSocket 均要求成员身份；维护在线名单；房主可关闭房间与移除成员；严格隔离 **Public Broadcast** 与 **Private Channel**，重连后对齐权威状态。
- **FR-5（“谁是卧底？”· M3）**：4~15 人，卧底 1/2/3 人；玩家只获知自己的母语词汇；轮流发言、秘密投票、平票重投一次；卧底全部出局时平民胜，好人全部出局或仅剩 1 名好人与 1 名卧底时卧底胜；胜负由服务端确定性引擎裁决；赛后战报向全员共享。
- **FR-6（“狼人杀”确定性引擎 + CosyVoice/本机语言模型旁白 · M3）**：6~15 人按板子配置；守卫、狼人、预言家、女巫、猎人各自在本机操作，身份与夜间信息只对有权者可见；夜间向行动者 Private Channel 推送唤醒（震动 + 声音 + 视觉降级）；大屏自动播报旁白（CosyVoice，浏览器语音兜底）。
- **FR-14（发言与夜间共识）**：白天讨论为每日随机顺序的逐人发言，单人时长由管理员在等待大厅设定（默认 60 秒，15–300 秒），发言者可在 10 秒后提前结束，超时自动换人，轮到的玩家收到手机闪屏 / 震动；狼人夜间只有全员选择同一目标才会袭击，否则当晚无人被袭击。公开事件（天黑、死亡、放逐、开枪、胜负）在所有终端同步播放特效。
- **FR-13（开放时间与大屏权限）**：拍立得照片墙与互动游戏厅只在派对当天（以邀请函活动日期为准，柏林时间）00:00 起开放，持续到次日 04:00，之外对非管理员返回 403；管理员始终可用，没有任何邀请函时不限制。客厅大屏只对管理员和管理员在设置页指定的用户开放（含大屏专用的游戏旁观视图 `audience=1`）。实现：[access](../server/features/access/)。
- **FR-8（多语生日邀请函与 OpenStreetMap 选址 · M1）**：Host 可在派对前创建带时间、地点（支持 OpenStreetMap 交互点击选点、模糊地址自动补全、获取当前定位）、四语标题与自定义留言（富文本）的专属邀请函链接（`/invite/:code`）。好友打开链接无需登录即可看到对应母语的邀请函，但**未登录只显示活动城市**；详细地址与地图只给**已确认出席（RSVP 为“参加”）的用户，且从派对当天（柏林时间）00:00 起**由服务端返回，提前确认的人会看到解锁时间，页面在该时刻自动刷新；寿星本人始终可见；点击“使用 OwO SSO 注册 / 登录以确认出席”完成提前建号与登录，回跳后填写 RSVP 并同步绑定语言偏好。首次打开播放拆信动画；接受邀请后页面顶部显示倒计时卡片。Host 在创建时必须填写城市，并可按语言编辑标题；原“欢迎语”已取消，只保留寿星的自定义留言。确认出席时，宾客需选择参与环节：**吃晚饭 + 玩游戏**（`dinner`，默认）或**仅参加游戏环节**（`games_only`），写入 `rsvps.participation`；“出席”人数按两类汇总的统计（`participationSummary`）**仅 Host 可见**（`GET /api/invitations`），公开邀请函接口不得返回该字段。
- **FR-9（首次部署初始化配置向导 · M1）**：首次访问空库实例时弹出可视化初始化向导，配置：① 是否只允许首次登录平台的用户为管理员（`first_user_only_admin`）；② 开启新派对房间的权限归属（`admin_only` 或 `all_members`）。初始化完成后自动锁定为仅管理员可修改。
- **FR-11（派对反馈 · M5）**：Host 在派对结束后于“派对反馈”页开启 `feedback_open`；已**确认出席**的宾客填写固定题目（`data/feedback/questions.json`，`schemaVersion` 1）：整体满意度、最满意环节、吃得习惯吗（仅 `dinner` 参与者，`games_only` 不问）、游戏好玩程度、是否愿意再来、希望改进项（多选）及可选留言；每人每场一份，可修改（`feedback_responses`，`UNIQUE(invitation_id,user_id)`）。可勾选**匿名提交**，匿名由服务端落实（Host 接口不返回姓名）。汇总与明细仅 Host 可见（`GET /api/feedback/summary`），反馈不走 WebSocket、不受照片墙/游戏的派对时段限制。题干与选项文案只在 `locales/*.json`（`feedback.q.*` / `feedback.opt.*`）。
- **FR-10（等待大厅与游戏控制）**：任何游戏先进入等待大厅，显示座位、在线状态与人数要求，不足最低人数不可开始；开大厅、开始、跳过、结束默认仅房主（`game_control_policy` 可改为全员），服务端鉴权。
- **FR-12（画图游戏 · M5）**：你画我猜按个人计分（画手三选一、限时人人可猜、越快分越高、画手按猜中情况得分）；传画接龙（3–12 人）自动逐页揭晓并由全员投票判定猜词对错；两者赛后投票选最佳画作并举行颁奖仪式，人人有称号，结果全部由确定性规则得出（[ADR-0009](adr/0009-drawing-games-individual-scoring-and-awards.md)）。生日共创画板不计分、不颁奖。
- **FR-11（新手动画教学）**：每款游戏提供随界面语言切换的分步动画说明，首次进入大厅自动播放，支持暂停、翻页、朗读与减弱动态效果。
- **FR-12（无演示模式）**：应用不提供任何绕过登录或使用假数据的入口。
- **FR-15（四语配音）**：中文、英文用 CosyVoice 预设音色，德语用网关的 Piper 音色，印尼语用浏览器语音（Piper 印尼语音色许可不明，未采用）；任一不可用时退回浏览器语音（[ADR-0011](adr/0011-cached-narration-and-piper-voices.md)）。
- **FR-16（配音缓存与播放）**：六个游戏的阶段播报、教学、问答题目、共创主题与赛后战报可朗读；底牌、词语、查验等私密信息与玩家手打的句子不配音。固定句子预先生成并缓存在应用服务器，带名字的句子开局时生成。手机播报默认关闭、按本人语言；大屏在线且开启声音时手机自动静音并提示。
- **FR-17（电视大屏模式）**：房主指定一个非管理员账号为大屏账号；它登录后进入只读的全屏投屏页（对局或拍立得轮播、正在播放、倒计时、加入与 Jam 二维码、滚动弹幕），默认英语播报；房主在手机上遥控（[ADR-0012](adr/0012-dedicated-screen-account.md)）。
- **FR-19（扫码点歌）**：宾客搜索歌曲并加入房主 Spotify 的播放队列，限次、可关闭，大屏显示点歌人（[ADR-0013](adr/0013-spotify-now-playing.md)）。
- **FR-21（寿星问答题库）**：管理员在设置页自行增删改问答题目（单选 / 多选，2–6 个选项，最多 50 题，可导入 JSON）；题目只存服务器数据库，不进仓库；宾客在揭晓前拿不到答案（[ADR-0015](adr/0015-host-quiz-questions-in-the-database.md)）。实现：[party-games](../server/features/party-games/)，用例 `tests/integration/party-games/quizBank.test.ts`、`tests/e2e/quizBank.spec.ts`。
- **FR-20（分类设置页）**：设置页按权限、快问快答、大屏、访客 Wi-Fi、Spotify、AI 与配音分标签页，仅管理员可用。管理员可修改 Spotify 应用凭据（[ADR-0014](adr/0014-spotify-app-credentials-in-settings.md)）、查看 owo-ai-studio 网关连接状态；静态配音全部存在时不能重复生成，清除后才可以。
- **FR-18（Spotify 正在播放）**：房主连接账号后，大屏在线时显示该账号正在播放的曲目，含时长、播放状态与来自 LRCLIB 的歌词（可关闭；只读，[ADR-0013](adr/0013-spotify-now-playing.md)）；不可用时退回应用内播放器与 Jam 二维码。

### 非功能性需求（NFR · 对标 ISO/IEC 25010）

- **NFR-1（性能效率）**：首屏可交互 ≤ 2.5s；WebSocket 状态广播 p95 延迟 ≤ 150ms；SQLite 启用 WAL 模式。
- **NFR-2（可靠性）**：断线自动指数退避重连并对齐权威快照；本机 CosyVoice 或语言模型超时/未运行时 100% 平滑降级至确定性四语模板与 Web Speech API。
- **NFR-3（安全性）**：凭据不入库、`.env` 不被工具覆盖或提交；Private Channel 与 WS 握手均强制 Session 鉴权；语言模型只经 HTTP 调用，宾客文本作为 JSON 数据引用且回复经 schema 校验，网关须启用 API 密钥且不得无鉴权暴露到外网；上传文件校验魔数与路径白名单。
- **NFR-4（可维护性）**：领域层零 UI/IO 依赖；核心规则由单元测试覆盖；新增小游戏仅新增模块目录 + 注册表一行配置。
- **NFR-5（易用性与无障碍）**：专属生日派对色板（暖莓果红 × 香槟金）满足浅/深双模式 WCAG 2.2 AA 对比度（≥ 4.5:1 / 大文本 ≥ 3:1）、触控目标 ≥ 48×48 CSS px、完整键盘导航与 `aria-live` 播报。
- **NFR-6（兼容性）**：针对 iOS Safari 无震动 API、音频自动播放解锁等平台差异提供显式降级与引导。

## 5. 架构视图（ISO/IEC/IEEE 42010）

### 5.1 五层单向依赖拓扑

```mermaid
flowchart TB
  Interface["Interface Layer (React UI / Fastify HTTP / WS Gateway)"]
  Application["Application Layer (Auth, Invitations, Room, PhotoWall, Game & AI Use Cases)"]
  Infrastructure["Infrastructure Layer (node:sqlite WAL, OIDC Client, owo-ai-studio Gateway HTTP: CosyVoice + LLM)"]
  Framework["Framework Layer (Config, Redacted Logger, Result, Cookies/HMAC, Lifecycle)"]
  Domain["Domain Layer (Pure Entities, PKCE/IDToken, Invitation, Game FSM — Zero IO)"]

  Interface --> Application
  Application --> Infrastructure
  Application --> Domain
  Infrastructure --> Framework
  Infrastructure --> Domain
  Framework --> Domain
```

### 5.2 提前邀请注册与派对现场双通道数据流

```mermaid
sequenceDiagram
  actor Friend as 好友手机 (德/英/中/印尼语)
  participant App as OwO-Birthday-Party BFF
  participant SSO as sso.owoserver.com (OIDC)
  participant AI as 本机算力 (CosyVoice + 本机语言模型)

  Friend->>App: 访问多语邀请函 /invite/:code
  App-->>Friend: 展示派对时间地点与母语欢迎词
  Friend->>App: 点击"使用 OwO SSO 注册/登录"
  App->>SSO: 302 PKCE S256 授权跳转 (携带 inviteCode & locale)
  SSO-->>App: 回调 /oidc/callback?code=...&state=...
  App-->>Friend: 签发 HttpOnly Session Cookie 并回跳邀请函
  Friend->>App: 提交 RSVP + 祝福语 + 语言偏好
  Note over App,AI: 派对现场阶段：WS 鉴权握手后接收 Public 广播与 Private 定向消息
  App-->>AI: 游戏阶段推进请求局势分析与 TTS 合成 (超时自动降级模板)
```

## 6. 数据模型与演进策略

- 声明式 JSON 携带 `schemaVersion`；数据库版本由 `schema_meta` 幂等管理。
- M1 核心表：`users`、`sessions`、`oidc_states`、`invitations`、`rsvps`、`rooms`、`room_members`。
- M2/M3 增量扩展表：`photos`、`photo_reactions`、`game_sessions`、`room_removed_members`（当前 Schema v17，遵循 Expand/Contract 模式，见 [ADR-0006](adr/0006-current-party-room-and-authoritative-games.md)）。

## 7. 接口与 UI 状态契约

- **HTTP API 边界**：所有端点返回显式结果信封（成功 `{ ok: true, data }`；失败 `{ ok: false, error: { code, messageKey, details? } }`），所有时间采用 ISO-8601 UTC 字符串。
- **UI 状态基线**：所有数据驱动视图均显式实现 `Loading`、`Empty`、`Error`（上下文保留 + 重试）与 `Success` 状态；见 [UI_DESIGN_SYSTEM.md](specs/UI_DESIGN_SYSTEM.md)。

## 8. 路线图

详尽开发流程图与 P0/P1/P2 清单见 [ROADMAP_AND_CHECKLIST.md](specs/ROADMAP_AND_CHECKLIST.md)；部署与备份见 [DEPLOYMENT.md](specs/DEPLOYMENT.md)。

## 9. Phase 0 决策闭环记录（已全部确认）

1. **主题色板**：已锁定为**专属生日派对色板（莓果红 `#BE123C` / `#F43F5E` × 香槟金 `#B45309` / `#F59E0B`）**，画布与表面为钛金属毛玻璃（见 ADR-0004 与 `src/core/theme/tokens.css`，以后者为准），均按 WCAG 2.2 AA 校对对比度。
2. **SSO 回调与 Secret**：主人已在本地 `.env` 填入真实 `OIDC_CLIENT_SECRET`，沿用 `http://127.0.0.1:3000/oidc/callback`（M1 直接支持 `/oidc/callback` 与 `/signed-out`）。
3. **宾客登录策略**：全员**强制 OwO SSO 注册/登录**，并新增 **FR-8 多语邀请函链接** 供好友提前注册并确认 RSVP。
4. **AI 引擎架构**：采用**本机算力 CosyVoice（语音合成旁白）+ 本机小语言模型（经 owo-ai-studio 网关，赛后战报/祝福翻译，见 ADR-0008）**，通过适配器接入并保留确定性本地降级。
5. **原有归档文件**：`owo-birthday-party.7z` 暂留本地工作区并由 `.gitignore` 忽略，绝不提交或改动。

## 10. 变更影响矩阵

| 改动 | 必须连带检查 |
|---|---|
| `Domain` 状态机状态/事件 | `Application` 编排、WS 载荷脱敏过滤器、单元测试矩阵 |
| `locales/*.json` 键名或占位符 | 四语文件同步、`python scripts/check_i18n.py locales --baseline en` |
| `tokens.css` 语义变量 | 浅色/深色对比度验证、Playwright 视觉回归 |
| `OIDC` / `Invitations` 契约 | [OIDC_INTEGRATION.md](specs/OIDC_INTEGRATION.md)、`.env.example`、BFF 回调路由、WS 握手校验 |
| `ai-host` 本机适配器配置 | `.env.example`、`tests/unit/ai-host/`、降级模板 |
