# CHANGELOG

> 硬约束：每次发布前 MUST 在顶部新增 `## v<版本> — <YYYY-MM-DD>` 段落；无对应项写“无”。
> CI 从对应段落自动生成 Release notes。

## v0.2.0 — 2026-12-01

### 新增
- 狼人杀与谁是卧底可完整对局：每人在自己手机上行动与投票，服务端结算（[ADR-0006](adr/0006-current-party-room-and-authoritative-games.md)）。
- 游戏等待大厅、最低人数检查、默认仅房主控制（设置页可改）；问答与任务排行榜；全员共享战报。
- 四款游戏的四语动画新手教学。
- 登录后自动进入当前房间、`/join/CODE` 扫码加入、在线名单、关闭房间与移除成员。
- 照片：拍照上传、删除、双指与滚轮缩放、真实翻译（配置本机 CLI 时）。
- 大屏：游戏局势与自动旁白、全房间共享的切蛋糕倒计时、加入二维码、新照片飞入。
- 数据备份脚本与[部署说明](specs/DEPLOYMENT.md)。

### 调整
- 数据库 Schema v8（兼容式扩展，可回滚到旧版本）。房间接口要求先加入房间；游戏接口整体替换。
- Node.js 24；容器以非 root 用户运行（从 root 版本升级需调整数据目录属主）。
- 端到端测试改为针对真实服务端运行并进入 CI。

### 删除
- 演示模式（`?demo=1`、演示按钮与数据）及前端游戏引擎。
- 在原文后拼接后缀的假翻译（启动时自动清理旧数据）。

### 修复
- 上传照片没有任何反应：房间丢失时请求从未发出；超过 4000 像素的手机照片被拒绝且错误被忽略。
- 游戏没有大厅即开局，任何人可替全员行动、结束对局。
- 泄密：卧底词与身份、狼人杀夜间状态、问答答案。
- 断线重连后游戏停留在旧阶段；会话过期仍显示已登录；SSO 回调失败显示原始 JSON。
- 减弱动态效果时照片背面不可见；深色主题主按钮对比度不足。

## v0.1.0 — 2026-12-01

### 新增
- 完成 **M1–M5** 全栈能力：
  - OwO SSO（OIDC PKCE + `/oidc/callback` + BFF Session Cookie）与首次部署向导权限隔离（仅首位管理员 / 仅 Host 或全员开房策略）。
  - 多语生日邀请函与 OpenStreetMap（Nominatim 搜索补全 / 地图选点 / GPS 当前定位）及 XSS 安全净化富文本宿主留言。
  - M2 拍立得照片墙全端实现：严格魔数校验、`/api/media/:filename` 安全分发、自由拖拽坐标持久化、单人单类点击切换回应、弹幕及独立离线 HTML 纪念相册导出。
  - M3 互动游戏厅全端状态机与隐私隔离：单局独占锁（409 冲突防护）、10 人狼人杀 / 8 人谁是卧底权威推进、WebSocket 私有底牌与夜间唤醒定向推送（含仅 Host 可用上帝视角 RBAC），配套写实立绘/卡背/场景背景、多轨 BGM/阶段音效，以及 CosyVoice `POST /api/ai-host/speak` 服务端合成播报与浏览器语音自动降级。
  - 外置可编辑多语破冰任务与快问快答词库（[missions.json](../data/games/missions.json)、[trivia.json](../data/games/trivia.json) 及 `GET /api/rooms/:code/game/catalog`），房主改 JSON 即刻生效。
  - 前端全局房间 WebSocket 保活与断线指数退避重连（[useRoomRealtime.ts](../src/core/realtime/useRoomRealtime.ts)），支撑大厅、照片墙、游戏厅与大屏弹幕跨页面实时同步。
  - M4 友情破冰任务卡、寿星快问快答、AI 赛后高光战报与客厅大屏切蛋糕倒计时庆典。
  - 手机端专项体验与开场视觉升级：新增非阻塞工业风全息脉冲入场动画及模块 3D 级联切换动效（[PartyIntroStage.tsx](../src/app/PartyIntroStage.tsx)），移动端（`< 650px`）采用紧凑粘性毛玻璃顶栏、悬浮胶囊底部图标导航栏与上拉半屏点歌抽屉。
  - 新增 **Spotify 扫码点歌台**（SQLite Schema v6 + 实时 WS `spotify.queue.updated` / `spotify.session.updated` + oEmbed 曲目信息抓取 + 双模式二维码：默认生成真实公开 Spotify 链接与官方 Spotify Code 波纹条码以供手机与 Spotify App 直接扫码，支持绑定房主 Spotify Jam / 协作歌单链接及局域网 LAN IP 探测 `/api/network/lan-info` + 本地 `127.0.0.1` 回环地址提醒 + Spotify 内嵌播放器与客厅大屏扫码墙）。
  - M5 全站「毛玻璃 × 工业风」设计系统、跨页持久化全局后台音乐播放器（支持本地音频文件与自定义 URL 添加）、`scripts/release_verify.mjs` 产物 SHA-256 校验清单与 SQLite WAL 备份恢复演练、`HOST`/`TRUST_PROXY` 生产反代模板（`deploy/`）、`scripts/preflight_check.mjs` 上线前检查脚本，以及 Playwright 桌面/移动端无障碍（WCAG AA）E2E 回归用例。

### 调整
- 播放器改为全服共享：歌单与播放状态由服务端持有并实时同步（SQLite Schema v7，`/ws?scope=player`），仅房主指定的一台设备出声；默认仅房主控制，可开放给所有人；上传的音乐保存在服务器（[ADR-0005](adr/0005-instance-wide-party-player-and-spotify-jam.md)）。
- Spotify 仅保留 Jam：房主绑定一个全服邀请链接，展示二维码与打开按钮。
- 修复 OSM 选址演示与真实模式下显示「地图选定聚会点」占位文案的问题，改为返回并展示详细街道地址。

### 删除
- Spotify 内嵌播放器、应用内点歌队列与投票、默认歌单、网页点歌码、`/api/network/lan-info`，以及仅存于浏览器本地的上传曲目（旧数据表保留，不再读写）。

### 修复
- 修复移动端（`390px`）底部悬浮音乐栏与底部导航之间的间距重叠。
- 修复照片墙 CSS 全屏回退（不支持元素全屏的浏览器）画布被压扁，以及确认弹窗相对内容区定位、无法盖住顶栏 / 导航 / 播放器的问题。
- 修复悬浮音乐播放器遮挡页面按钮：默认收起（桌面位于侧栏底部，手机为播放 / 歌单胶囊），展开歌单时显示全部控件。
- 需要登录的照片接口 `/api/media/:filename` 返回 `Cache-Control: private, no-store`，避免 CDN 边缘按图片扩展名缓存私有照片。
- 部署模板新增 aaPanel 站点反向代理片段（[aapanel-site.locations.conf](../deploy/aapanel-site.locations.conf)）。

## v0.0.0 — 2026-11-30

### 新增
- 初始化 `OwO-Birthday-Party` 仓库骨架、五层单向依赖目录结构与工具链配置（TypeScript strict、Vitest、Playwright、GitHub Actions CI）。
- 落盘权威设计文档 [DESIGN.md](DESIGN.md)、开发路线图与清单、测试追溯矩阵、UI 设计系统规范、OIDC 接入规格及首批架构决策记录（ADR-0001 ~ ADR-0003）。
- 初始化四语（`en`、`zh-CN`、`de`、`id`）扁平 i18n 基线及 `check_docs_layout.py` / `check_i18n.py` 门禁脚本。

### 调整
- 无

### 删除
- 无

### 修复
- 无
