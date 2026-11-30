# OwO-Birthday-Party

> **Version**: `v0.0.0` (Phase 0 Initialized — Awaiting Architecture & Plan Approval)

为跨国多语言好友生日聚会（德语 / 英语 / 中文 / 印尼语）打造的实时互动派对 Web 应用：整合**拍立得记忆照片墙**（拆分升级自 `New-Year-Celebration`）、**AI 裁判与多语旁白主持**、**谁是卧底 / 狼人杀**等友情破冰游戏，以及 **OwO SSO (OIDC)** 认证。

## 核心特性规划

- **拍立得记忆照片墙**：手机即拍即贴、自动飞入客厅大屏、点击翻转查看背面祝福语（支持四语互译）、点赞/表情互动与派对结束纪念册导出。
- **四语无缝体验（`de` / `en` / `zh-CN` / `id`）**：每位朋友按自己的母语浏览界面、接收游戏提示与 AI 旁白；“谁是卧底”词卡四语语义对齐。
- **AI 作为好友与裁判加入**：
  - **狼人杀 AI 旁白**：确定性状态机掌管规则，AI 负责客厅大屏沉浸式多语语音播报 + 手机端私密唤醒（Android 震动 + iOS 声光降级 + 防偷窥长按查看）。
  - **谁是卧底主持**：发言倒计时、平票加赛、四语词卡同步与赛后高光总结。
  - **友情破冰扩展**：秘密破冰任务卡、寿星快问快答（Trivia）、生日祝福弹幕与切蛋糕倒计时。
- **OwO SSO 接入**：基于 `https://sso.owoserver.com` 的 OIDC Authorization Code + PKCE + BFF Session 架构。

## 工程状态（Phase 0）

当前已完成仓库结构初始化、工具链配置、四语基线与全套设计文档落盘，**尚未安装依赖或编写业务实现代码**，待确认设计决策后进入 M1 开发。

## 文档导航

- 权威架构与需求规格：[docs/DESIGN.md](docs/DESIGN.md)
- 开发者/AI 协作约定：[CLAUDE.md](CLAUDE.md)
- 开发流程图与 P0/P1/P2 清单：[docs/specs/ROADMAP_AND_CHECKLIST.md](docs/specs/ROADMAP_AND_CHECKLIST.md)
- 测试策略与可追溯矩阵：[docs/specs/TEST_STRATEGY.md](docs/specs/TEST_STRATEGY.md)
- OwO SSO (OIDC) 接入规格：[docs/specs/OIDC_INTEGRATION.md](docs/specs/OIDC_INTEGRATION.md)
- UI/UX 设计系统规范：[docs/specs/UI_DESIGN_SYSTEM.md](docs/specs/UI_DESIGN_SYSTEM.md)
- 变更日志：[docs/CHANGELOG.md](docs/CHANGELOG.md)
