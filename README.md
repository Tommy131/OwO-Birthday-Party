# OwO-Birthday-Party

> **版本**：`v0.2.0`

为多语言好友生日聚会（德语 / 英语 / 中文 / 印尼语）打造的实时派对 Web 应用，朋友们用手机浏览器即可参与。

## 功能

- **拍立得照片墙**：拍照或选图上传，自由拖拽，翻到背面看祝福，表情回应，一键导出纪念册。
- **派对游戏**：狼人杀、谁是卧底、破冰任务、快问快答。先进等待大厅，人数够了由管理员开始；每个人在自己手机上行动，服务端结算。
- **新手教学**：每款游戏都有四语动画说明，可语音朗读。
- **客厅大屏**：游戏局势与语音旁白、照片轮播、共享切蛋糕倒计时、祝福弹幕、扫码加入。
- **全服共享音乐** 与 Spotify Jam 邀请。
- **多语邀请函**（OpenStreetMap 选址与 RSVP），全员通过 OwO SSO（OIDC + PKCE）登录。

## 本地开发

需要 Node.js 24+、Python 3（文档与 i18n 检查）以及一个可用的 OIDC 客户端。

```bash
npm ci
cp .env.example .env   # 填入自己的 OIDC 配置，切勿提交
npm run dev            # 后端 http://127.0.0.1:3000
npm run dev:client     # 前端 http://127.0.0.1:5173
```

## 质量门禁

```bash
npm run check:all                         # 文档、i18n、类型、lint、单元、集成、构建
npx playwright install chromium           # 首次运行端到端测试前
npm run test:e2e                          # 真实服务端 + 内存数据库
```

## 部署

见 [docs/specs/DEPLOYMENT.md](docs/specs/DEPLOYMENT.md)。

## 文档导航

- 权威架构与需求规格：[docs/DESIGN.md](docs/DESIGN.md)
- 开发者 / AI 协作约定：[CLAUDE.md](CLAUDE.md)
- 架构决策记录：[docs/adr/](docs/adr/)
- 开发清单：[docs/specs/ROADMAP_AND_CHECKLIST.md](docs/specs/ROADMAP_AND_CHECKLIST.md)
- 测试策略与追溯矩阵：[docs/specs/TEST_STRATEGY.md](docs/specs/TEST_STRATEGY.md)
- OwO SSO 接入：[docs/specs/OIDC_INTEGRATION.md](docs/specs/OIDC_INTEGRATION.md)
- UI 设计系统：[docs/specs/UI_DESIGN_SYSTEM.md](docs/specs/UI_DESIGN_SYSTEM.md)
- 变更日志：[docs/CHANGELOG.md](docs/CHANGELOG.md)
