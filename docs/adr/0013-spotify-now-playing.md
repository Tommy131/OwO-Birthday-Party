# ADR-0013 — 大屏读取 Spotify 正在播放

- 状态：Accepted
- 日期：2026-12-04
- 决策人：Tommy131 / Agent
- 修订：[ADR-0005](0005-instance-wide-party-player-and-spotify-jam.md)（在 Jam 邀请之外，增加只读的“正在播放”）

## 背景（Context）

用户要求电视投影当前的 Spotify 音乐；只有 Jam 链接读不到正在播放的歌。

## 决策（Decision）

1. 房主用授权码流程连接自己的账号，权限只有 `user-read-currently-playing`；不控制播放。
2. 客户端凭据只在服务器环境变量（`SPOTIFY_CLIENT_ID`、`SPOTIFY_CLIENT_SECRET`）；刷新令牌用由 `SESSION_SECRET` 派生的密钥 AES-256-GCM 加密入库（`spotify_link`），不下发、不记日志。
3. 只有大屏在线时每 5 秒查询一次；暂停时保留曲目并标明“已暂停”，进度条在两次查询之间由大屏自己走。没有曲目、广告、播客或查询失败时退回应用内播放器与 Jam 二维码。
4. 封面按原图展示并注明 Spotify、链接到曲目。
5. 歌词（2026-12-04 补充，用户选定）：Spotify 接口不提供歌词，改用社区库 LRCLIB。只在大屏需要时按“歌名 + 第一位歌手 + 专辑 + 时长”查询，不发送任何与派对或宾客有关的信息；只在内存缓存，不落盘；标明来源；房主可在遥控里关闭。

## 后果（Consequences）

- **正面**：电视能看到正在放的歌，Jam 里切歌也会跟着变。
- **代价 / 风险**：Spotify 开发模式要求应用所有者有 Premium、授权用户须在名单内；**该接口在开发模式下是否可用需用真实账号确认**，被拒时设置页会提示并保留退回方案。更换 `SESSION_SECRET` 后需重新连接。LRCLIB 的歌词由社区上传，未见明确的授权条款，只适合私人聚会；公开或商业场合应关闭。
