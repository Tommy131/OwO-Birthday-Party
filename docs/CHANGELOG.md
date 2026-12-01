# CHANGELOG

> 硬约束：每次发布前 MUST 在顶部新增 `## v<版本> — <YYYY-MM-DD>` 段落；无对应项写“无”。
> CI 从对应段落自动生成 Release notes。

## v0.1.0 — 2026-12-01

### 新增
- 完成 **M1–M5** 全栈能力：
  - OwO SSO（OIDC PKCE + `/oidc/callback` + BFF Session Cookie）与首次部署向导权限隔离（仅首位管理员 / 仅 Host 或全员开房策略）。
  - 多语生日邀请函与 OpenStreetMap（Nominatim 搜索补全 / 地图选点 / GPS 当前定位）及 XSS 安全净化富文本宿主留言。
  - M2 拍立得照片墙全端实现：严格魔数校验、`/api/media/:filename` 安全分发、自由拖拽坐标持久化、单人单类点击切换回应、弹幕及独立离线 HTML 纪念相册导出。
  - M3 互动游戏厅全端状态机与隐私隔离：单局独占锁（409 冲突防护）、10 人狼人杀 / 8 人谁是卧底权威推进、WebSocket 私有底牌定向推送，配套写实立绘/卡背/场景背景与多轨 BGM/阶段音效。
  - M4 友情破冰任务卡、寿星快问快答、AI 赛后高光战报与客厅大屏切蛋糕倒计时庆典。
  - M5 全站「毛玻璃 × 工业风」设计系统、跨页持久化全局后台音乐播放器（支持本地音频文件与自定义 URL 添加）、`scripts/release_verify.mjs` 产物 SHA-256 校验清单与 SQLite WAL 备份恢复演练，以及 Playwright E2E 回归脚本。

### 调整
- 修复 OSM 选址演示与真实模式下显示「地图选定聚会点」占位文案的问题，改为返回并展示详细街道地址。

### 删除
- 无

### 修复
- 修复移动端（`390px`）底部悬浮音乐栏与底部导航之间的间距重叠。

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
