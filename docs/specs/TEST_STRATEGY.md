# 测试策略与需求追溯矩阵（Test Strategy & Traceability）

> 所属权威设计：[DESIGN.md](../DESIGN.md) · 对标标准：ISO/IEC/IEEE 29119

## 1. 分层测试金字塔

| 层级 | 目录 | 工具 | 覆盖目标与纪律 |
|---|---|---|---|
| **单元测试（Unit）** | `tests/unit/` | Vitest + Testing Library | PKCE/Session、i18n 回退、邀请函领域校验、本机 AI 降级、游戏状态机；**零网络/零磁盘生产路径** |
| **集成测试（Integration）** | `tests/integration/` | Vitest + `:memory:` SQLite + Fastify `inject` + 本地测试 WS | OIDC BFF 回调与 RBAC、邀请函 RSVP 流程、房间入房、WS 公共/私有通道隔离 |
| **端到端与无障碍（E2E & A11y）** | `tests/e2e/` | Playwright + `@axe-core/playwright` | 关键路径冒烟、浅深主题与跟随系统、`320/390/768/1024/1440px` 无横向溢出、WCAG 2.2 AA 扫描 |
| **静态与基线门禁** | `scripts/` | Python + TypeScript | `check_docs_layout.py`、`check_i18n.py`、`tsc --noEmit`、`eslint --max-warnings 0`、`npm audit` |

---

## 2. 核心测试单元清单与 FR/NFR 追溯矩阵

| 测试单元 | 映射需求 | 测试文件落点 | 核心断言与边界条件 |
|---|---|---|---|
| OIDC / Session | FR-1, NFR-3 | `tests/unit/auth/pkceAndSession.test.ts`、`tests/integration/auth/oidcAndRbac.test.ts` | PKCE、Cookie 签名、`state` 重放拒绝、RBAC |
| 密钥卫生 | NFR-3 | `tests/unit/security/secretHygiene.test.ts` | 跟踪文件无真实凭据 |
| 派对反馈 | FR-11 | `tests/unit/feedback/`、`tests/integration/feedback/` | 题目校验、games_only 跳过食物题、未开放/未出席 403、匿名不泄露姓名、汇总仅 Host |
| 首次部署与开房策略 | FR-9, FR-4 | `tests/integration/setup/setupAndRoomPolicy.test.ts` | 向导锁定、权限切换 |
| 房间与实时 | FR-4, NFR-2/3 | `tests/integration/rooms/currentRoom.test.ts`、`tests/integration/realtime/wsIsolation.test.ts` | 当前房间选择、成员校验、移除、在线名单、Origin、私有通道隔离 |
| 照片墙 | FR-3, NFR-3 | `tests/integration/photo-wall/*.test.ts`、`tests/unit/photo-wall/*.test.ts` | 手机原图尺寸、魔数、删除权限、限流、翻译如实 |
| 游戏规则 | FR-5, FR-6, FR-7 | `tests/unit/party-games/werewolfEngine.test.ts`、`undercoverAndCasual.test.ts` | 同守同救、女巫、猎人、平票、胜负、人数、视图无泄密 |
| 大厅与权限 | FR-10 | `tests/integration/party-games/partyGameRoutes.test.ts` | 403、人数不足、过期操作、夜间只发私有通知、战报共享 |
| 教学与文案 | FR-2, FR-11 | `tests/unit/localization/*.test.ts`、`tests/e2e/games.spec.ts` | 服务端与界面键四语齐全、动画播放、切换语言 |
| 邀请函 | FR-8 | `tests/unit/invitations/`、`tests/integration/invitations/` | 地理编码、净化、RSVP |
| AI 适配器 | FR-6, NFR-2 | `tests/unit/ai-host/`、`tests/integration/ai-host/` | 禁用 / 超时自动降级 |
| 浏览器端到端 | NFR-5, NFR-6, FR-12 | `tests/e2e/` | 刷新后上传、拆信动画与地址隐私、两款游戏整局（含身份确认与私密结果）、页面地址与全局提醒、照片墙视图与缩放锚点、弹窗焦点陷阱、触控尺寸、无演示入口、浅深主题 axe、320 / 390 / 1440 无溢出、浮层定位、共享播放器 |

手动多人试玩：`npm run dev:party` 启动真实服务端与前端（内存数据库），预置管理员和 7 位已登录宾客并各开一个浏览器窗口（`-- --guests 5`、`-- --windows 2`、`-- --no-windows` 可调整）。该脚本在测试目录内，生产环境没有任何免登录入口。

端到端测试由 `tests/e2e/support/fixtures.ts` 启动真实服务端（内存数据库、测试会话），不依赖任何生产旁路。

---

## 3. 预提交与 CI 门禁流水线

```text
python scripts/check_docs_layout.py .
  → python scripts/check_i18n.py locales --baseline en
    → npm run typecheck
      → npm run lint
        → npm run test:unit && npm run test:integration
          → npm run build
            → npm run test:e2e（CI 独立任务） & npm audit --audit-level=high
```

任何一步非零退出均禁止合入 `main`。修复 Bug 时必须先补充可复现失败测试再修改实现。
