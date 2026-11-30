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

| 测试单元 ID | 里程碑 | 映射需求 | 测试文件落点 | 核心断言与边界条件 |
|---|---|---|---|---|
| `FR-1_oidc_pkce_and_cookie_hmac` | M1 | FR-1, NFR-3 | `tests/unit/auth/pkceAndSession.test.ts` | PKCE S256 挑战校验；Cookie HMAC 签名篡改被拒 |
| `NFR-3_open_source_secret_hygiene` | M1 | NFR-3 | `tests/unit/security/secretHygiene.test.ts` | 扫描跟踪文件确保无真实 `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` 泄露 |
| `FR-9_initial_setup_and_room_policy` | M1 | FR-9, FR-4 | `tests/integration/setup/setupAndRoomPolicy.test.ts` | 首次部署向导权限锁定、首人唯一管理员判定、开房权限切换生效 |
| `FR-1_bff_oidc_callback_and_rbac` | M1 | FR-1, NFR-3 | `tests/integration/auth/oidcAndRbac.test.ts` | 真 RS256 ID Token 验签、`state` 重放/不匹配拒绝、Host/Guest RBAC 403、登出失效 |
| `FR-2_i18n_parity_and_fallback` | M1 | FR-2 | `tests/unit/localization/localizer.test.ts` | 四语实时切换、缺失键回退 `en` 再回退 `key`、`{{param}}` 插值 |
| `FR-8_invitation_domain_and_rsvp` | M1 | FR-8, FR-1 | `tests/unit/invitations/invitationDomain.test.ts` & `tests/integration/invitations/invitationRoutes.test.ts` | Host 生成带 OSM 坐标邀请函、地理编码搜索/反查接口；公开页无隐私泄露；SSO 后幂等更新 RSVP |
| `FR-4_ws_private_channel_isolation` | M1 | FR-4, NFR-3 | `tests/integration/realtime/wsIsolation.test.ts` | 未登录 WS 升级被拒 401；同房 Public 双方收到，Private 定向消息**仅目标玩家收到** |
| `FR-6_local_ai_adapters_fallback` | M1 | FR-6, NFR-2, NFR-3 | `tests/unit/ai-host/localAdapters.test.ts` | CosyVoice/ChatGPT CLI 禁用、超时或出错时无异常崩溃且自动回退四语模板与浏览器语音 |
| `FR-3_polaroid_media_validation` | M2 | FR-3, NFR-3 | `tests/unit/photo-wall/mediaValidation.test.ts` | 拒绝伪装扩展名的非图片字节（魔数检查）、超大文件及非法路径遍历文件名 |
| `FR-3_polaroid_upload_and_flip` | M2 | FR-3 | `tests/integration/photo-wall/photoRoutes.test.ts` | 上传成功幂等落盘、创建缩略图、翻转背面获取四语祝福语与点赞计数准确 |
| `FR-5_undercover_word_alignment` | M3 | FR-5 | `tests/unit/party-games/undercoverEngine.test.ts` | 四语词对语义同步、平票加赛、卧底全灭/存活胜负判定 |
| `FR-6_werewolf_night_resolution` | M3 | FR-6 | `tests/unit/party-games/werewolfEngine.test.ts` | 守卫同守同救、女巫双药唯一性、猎人被毒限制、阶段幂等推进 |
| `FR-6_device_cue_ios_fallback` | M3 | FR-6, NFR-6 | `tests/unit/party-games/deviceCue.test.ts` | Android 调用震动；iOS 无 `vibrate` 时降级触发音频脉冲 + 视觉闪烁事件 |
| `NFR-5_responsive_and_wcag_aa` | M4 | NFR-5 | `tests/e2e/accessibilityAndLayout.spec.ts` | 浅/深主题、`320/390/768/1024/1440px` 无横向溢出、200% 字体可操作、`axe-core` WCAG AA 零违例 |

---

## 3. 预提交与 CI 门禁流水线

```text
python scripts/check_docs_layout.py .
  → python scripts/check_i18n.py locales --baseline en
    → npm run typecheck
      → npm run lint
        → npm run test:unit && npm run test:integration
          → npm run build
            → (PR/Release) npm run test:e2e & npm audit --audit-level=high
```

任何一步非零退出均禁止合入 `main`。修复 Bug 时必须先补充可复现失败测试再修改实现。
