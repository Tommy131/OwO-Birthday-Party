# ADR-0002 — OIDC BFF 会话模式、首次部署权限向导与开源凭据隔离

- 状态：Accepted
- 日期：2026-11-30
- 决策人：Project Maintainers

## 背景（Context）

项目接入 OIDC SSO，且全员强制通过 SSO 注册与登录；同时需要支持**首次部署时的运行时权限向导**（配置是否仅首个登录用户为管理员、以及开房权限归属），并确保未来开源时不会泄露任何 `OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET` 或个人标识。

## 决策（Decision）

1. 采用 **BFF（Backend-For-Frontend）模式的 OIDC Authorization Code + PKCE (`S256`)**，回调路径 `/oidc/callback` 与 `/signed-out`；后端签发 HMAC 签名校验的 `HttpOnly`、`SameSite=Lax`（生产 `Secure`）Session Cookie。
2. **开源凭据隔离**：真实 `OIDC_CLIENT_ID` 与 `OIDC_CLIENT_SECRET` **绝对禁止进入 Git 跟踪文件**（代码、文档、`.env.example`、测试），仅通过 `.env` 或运行时环境变量注入，并设立自动化单元测试扫描阻止泄露。
3. **首次部署配置向导（`system_settings`）**：
   - `first_user_only_admin`：若为 `true`，**仅系统首位登录的用户为 `host` 管理员**，其后全部登录用户均为 `guest`；若为 `false`，首位用户与命中 `HOST_SSO_USERNAMES` 白名单的用户可成为 `host`。
   - `room_creation_policy`：`admin_only`（仅管理员可开房）或 `all_members`（所有已登录成员均可开房）。
   - 初始化完成或已有用户后，配置端点自动锁定为仅 `host` 可修改，防止未授权篡改。

## 后果（Consequences）

- **正面**：不同部署者无需改代码即可在首次访问时可视化配置管理与开房权限；开源仓库完全干净、无真实 Client ID / Secret 残留。
- **代价 / 风险**：首次部署完成后应尽快用首位账号登录以认领初始 `host` 权限。
