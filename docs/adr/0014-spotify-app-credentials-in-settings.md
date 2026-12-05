# ADR-0014：Spotify 应用凭据可在设置页修改

- 状态：已采纳（2026-12-05）
- 关联：[ADR-0013](0013-spotify-now-playing.md)、FR-18、FR-20

## 背景

Spotify 的 Client ID / Secret 原来只能写在服务器环境变量里，更换应用需要改文件并重启。主人要求管理员能在设置页修改。

## 决策

1. 凭据存入 `system_settings`（`spotify_client_id`、`spotify_client_secret`，Schema 17，只加列）。Secret 用 AES-256-GCM 加密，密钥由 `SESSION_SECRET` 派生。
2. 设置页保存的值优先；删除后回到环境变量。环境变量仍然可用，现有部署不需要改动。
3. 接口 `GET/PUT/DELETE /api/spotify/app` 仅管理员可用。Secret 只进不出：响应只给出“是否已设置”。
4. Client ID 变化时断开已连接的账号（令牌属于原应用）；只换同一应用的 Secret 时保留连接。
5. 立即生效，不需要重启。

## 后果

- 数据库备份里含加密后的 Secret；同时泄露 `.env` 中的 `SESSION_SECRET` 才能解开。
- 更换 `SESSION_SECRET` 后保存的 Secret 无法读取，自动回到环境变量，需要在设置页重新填写。
- 其他凭据（OIDC、会话密钥、网关 API Key）仍只允许放在环境变量中。
