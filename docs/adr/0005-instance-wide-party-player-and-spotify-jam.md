# ADR-0005 — 全服共享播放器与 Spotify 仅用 Jam

- 状态：Accepted
- 日期：2026-12-01
- 决策人：Tommy131 / Agent

## 背景（Context）

原播放器的本地歌曲只存在于各自浏览器（IndexedDB / `localStorage`），播放状态不同步；Spotify 内嵌播放器按访问者的登录状态决定能否播放完整歌曲，常常只能试听，且无法跨设备同步。用户要求只保留能够全服同步播放状态与歌单的内容。

## 决策（Decision）

1. **一个实例一个播放器**：歌单与播放状态由服务端持有（`server/features/party-player/`，SQLite Schema v7 的 `player_tracks` / `player_state`），经 `/ws?scope=player` 推送给所有已登录用户，不依赖房间。
2. **仅一台主设备出声**：房主指定出声设备；它每 4 秒上报进度并在曲目结束时请求下一首。15 秒无上报视为离线，服务端暂停播放。其他设备只显示状态和控制按钮。
3. **控制权限**：默认仅房主可播放、暂停、切歌、调进度和音量；房主可开放给所有人。任何登录用户可上传或按 URL 添加歌曲；删除限房主或上传者。
4. **上传安全**：按文件头识别 MP3 / WAV / OGG / FLAC / M4A / AAC，大小上限 `MAX_AUDIO_SIZE_MB`，播放接口需登录、支持 Range，并返回 `Cache-Control: private, no-store`。URL 曲目只接受 `https://` 或同源路径。
5. **Spotify 仅用 Jam**：房主绑定一个全服 Jam 邀请链接（`spotify.link` 或 `open.spotify.com/socialsession|jam`），应用只展示二维码与打开按钮。移除内嵌播放器、应用内点歌队列、默认歌单与网页点歌码。

## 后果（Consequences）

- **正面**：歌单与播放状态在所有设备一致；不依赖 Spotify 开发者应用、配额与相关政策。
- **代价 / 风险**：声音只来自主设备，该设备锁屏或浏览器挂起超过 15 秒会失去出声身份；Jam 由 Spotify 管理，房主结束 Jam 后需重新绑定；旧的浏览器本地曲目不会迁移；`spotify_queue_items` / `spotify_room_sessions` 表保留但不再读写。
- **未选方案**：接入房主 Spotify 账号经 Web API 同步（需 Premium 与开发者应用，且有复制其核心功能的政策风险）；每台设备同时出声（同一房间内回声明显）。
