# OwO SSO（OIDC）接入规格（OIDC Integration）

> 所属权威设计：[DESIGN.md](../DESIGN.md) · 关联决策：[ADR-0002](../adr/0002-oidc-bff-and-party-access.md)

## 1. 认证架构：OIDC Authorization Code + PKCE + BFF Session

- **Identity Provider**：`https://sso.owoserver.com`（或任意标准 OIDC Provider）
- **Discovery 路径**：`<OIDC_ISSUER_URL>/.well-known/openid-configuration`
- **认证模式**：BFF（Backend-For-Frontend），全员强制 SSO 登录
  1. 好友通过邀请函链接 `/invite/:code` 或主页点击登录，访问 `/api/auth/login?returnTo=...&inviteCode=...&lang=...`。
  2. 后端生成随机 `state`、`nonce` 与 PKCE `code_verifier`（`S256`）存入 `oidc_states` 表，302 重定向至 SSO 授权端点。
  3. SSO 回调 `/oidc/callback` → 后端消费一次性 `state`，使用 `code` + `code_verifier` + `OIDC_CLIENT_SECRET` 向 Token 端点交换 Token，并基于 JWKS 验证 ID Token 签名与 `nonce`（若 `id_token` 缺省 profile 字段则补充请求 UserInfo 端点）。
  4. 后端根据系统初始化策略（`system_settings.first_user_only_admin`）决定用户角色（`host` 或 `guest`）并签发 HMAC 签名校验的 `HttpOnly`、`SameSite=Lax`（生产 `Secure`）Cookie；浏览器端**绝不接触** `OIDC_CLIENT_SECRET` 或原始 Token。
  5. WebSocket 建立连接时复用同一 Session Cookie 鉴权，并绑定用户的 `userId` 与显示名/角色。

## 2. OIDC 应用配置模板（开源脱敏）

| 配置项 | 示例 / 占位符 |
|---|---|
| 应用名称 | `owo-birthday-party` |
| Client ID | `<your-oidc-client-id>`（仅配置在本地 `.env`，严禁提交至 Git） |
| Client Secret | `<your-oidc-client-secret>`（仅配置在本地 `.env`，严禁提交至 Git） |
| Client Type | 机密客户端（`Public Client` 关闭） |
| 强制 PKCE | 开启（`S256`） |
| Grant Type | `authorization_code` |
| Allowed Scopes | `openid profile email offline_access` |
| Redirect URI | `http://127.0.0.1:3000/oidc/callback`（及生产域名对应回调） |
| Post-Logout URI | `http://127.0.0.1:3000/signed-out` |

## 3. 环境变量契约（开源安全铁律）

本项目面向开源发布，**严禁将任何真实 `OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET`、`SESSION_SECRET` 或个人生产凭据提交至 Git 仓库**（包括源码、测试夹具、Markdown 文档与 `.env.example`）。所有真实凭据仅通过本地 `.env`（已被 `.gitignore` 忽略）或部署环境密钥管理注入；仓库内仅保留通用占位模板 [.env.example](../../.env.example)。

## 浏览器侧失败处理

回调失败时，浏览器导航请求（`Accept` 含 `text/html`）会被重定向到 `/?authError=<messageKey>` 并显示本地化提示；接口调用仍返回 JSON 错误信封。过期的会话与 OIDC state 每小时清理一次。


## 头像（picture 声明）

`profile` scope 下 SSO 可返回 `picture`（ID Token 或 userinfo）。服务端只保存 `https:` 地址（≤500 字符，不含账号口令），登录时刷新，SSO 不再提供则清空，存于 `users.avatar_url`（Schema v14）。前端按“SSO 头像 → 游戏资产头像（仅本人看到自己的角色牌，其他玩家显示通用牌背）→ 用户名首字母”依次回退；图片加载失败同样回退。

### SSO 头像地址与代理

SSO 的 `picture` 给出 `https://<sso>/assets/avatars/<uuid>`，但该公网路径返回的是 SSO 前端页面（HTML），真正出图的 `/bff/assets/avatars/<uuid>` 又带 `Cross-Origin-Resource-Policy: same-origin`，别的网站无法直接嵌入。因此本应用对位于 SSO 主机上的头像由服务端代取并从本站提供：`GET /api/avatars/:userId`（需登录，仅抓取 SSO 主机的该路径、只转发 ≤2 MB 的 png/jpeg/webp/gif、不跟随重定向）。其它 https 头像保持原地址直接加载。成员列表里的 `avatarUrl` 已是最终可用地址。
