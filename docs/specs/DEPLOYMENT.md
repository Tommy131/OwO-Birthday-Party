# 部署与运维（Deployment）

> 所属权威设计：[DESIGN.md](../DESIGN.md)

## 1. 前置条件

- Docker 与 Compose，或 Node.js 24+。
- 一个启用 HTTPS 的反向代理；模板见 [nginx](../../deploy/nginx.conf.example)、[Caddy](../../deploy/Caddyfile.example)、[aaPanel](../../deploy/aapanel-site.locations.conf)。`/ws` 必须透传 WebSocket 升级，并保留 `Host` 头（服务端据此校验 `Origin`）。
- 代理的请求体上限需大于 `MAX_PHOTO_SIZE_MB`（base64 编码约增大三分之一）和 `MAX_AUDIO_SIZE_MB`。
- 环境变量按 [.env.example](../../.env.example) 提供；密钥只放在部署机上。

## 2. 启动与数据目录

```bash
docker compose -f deploy/docker-compose.yml up -d --build
```

容器以非 root 用户运行。挂载的 `data/runtime` 必须归该用户所有，默认 UID/GID 为 `1000:1000`，可用 `PARTY_UID` / `PARTY_GID` 覆盖。从以 root 运行的旧版本升级时，需执行一次：

```bash
sudo chown -R 1000:1000 data/runtime
```

数据库迁移在启动时自动执行，只做兼容式扩展（新增表和列），旧版本镜像仍可读取升级后的库。唯一的数据修正是删除旧版写入的“假翻译”后缀。

回滚限制：v0.2.0 上传的照片只保存真实存在的翻译，回退到更早版本后，包含这些照片的房间无法导出纪念册；其他功能不受影响。

## 3. 备份与恢复

运行中即可备份（`VACUUM INTO` + 完整性检查 + 上传文件复制）：

```bash
docker exec owo-birthday-party node scripts/backup_data.mjs /app/data/runtime/backups --keep 14
```

建议由宿主机定时任务每天执行，并把备份目录同步到另一台机器。恢复时先停止容器，用备份中的 `party.db` 和 `uploads/` 覆盖数据目录（同时删除旧的 `party.db-wal`、`party.db-shm`），再启动。

## 4. 本机 AI 服务（可选）

| 能力 | 配置 | 未配置时 |
|---|---|---|
| 语音旁白（中、英用 CosyVoice；德语用 Piper；印尼语用浏览器语音） | `COSYVOICE_*`、`TTS_MODEL_*` | 使用浏览器语音 |
| 大屏显示 Spotify 正在播放 | `SPOTIFY_CLIENT_ID`、`SPOTIFY_CLIENT_SECRET`（Spotify 后台的回调地址填 `<APP_BASE_URL>/api/spotify/callback`），房主在设置页连接（扫码点歌需要含“修改播放状态”的授权，旧连接请重连；房主需 Premium 且有设备在播放） | 大屏显示应用内播放器与 Jam 二维码 |
| 本机语言模型：战报与祝福翻译 | `LOCAL_LLM_*` | 战报用四语模板；祝福只显示原文并标注“未翻译” |

- 容器内的 `127.0.0.1` 是容器自己。网关在同一台宿主机上时，添加 `extra_hosts: ["host.docker.internal:host-gateway"]` 并让两个 `*_BASE_URL` 指向它。
- 语音走同一个 owo-ai-studio 网关的异步接口：`POST /api/v1/audio/speech` → 轮询 `GET /api/v1/jobs/:id` → 下载 `/result`。网关需启用 `cosyVoice`，并装有 `COSYVOICE_MODEL`（默认 `CosyVoice-300M-SFT`，带预设音色）。`COSYVOICE_API_KEY` 留空时，仅当两个 `*_BASE_URL` 完全相同才复用 `LOCAL_LLM_API_KEY`。
- 预设音色只覆盖中文与英文；德语用网关的 Piper（`TTS_MODEL_DE`，网关需运行 `node bootstrap/piper/setup.mjs`）；印尼语默认用浏览器语音（`TTS_MODEL_ID` 为空，Piper 印尼语音色许可不明）。配音缓存在 `data/runtime/voice/`，房主可在设置页预先生成。CosyVoice 读不好阿拉伯数字，应用在合成前把中、英文里的数字写成文字。整个往返超过 `COSYVOICE_TIMEOUT_MS`（默认 15 秒）即降级并取消任务。语音服务首次启动要加载模型，派对开始前先在网关里启动一次。
- 网关会把每次合成记入自己的语音历史，长期使用需在 Studio 里清理。
- 网关的 `/admin/*` 只有设置了 `auth.adminToken` 才校验；对内网 / VPN 监听前**必须**设置。
- 语言模型走宿主机上 owo-ai-studio 网关的 OpenAI 兼容接口 `/v1/chat/completions`（网关再调度 llama.cpp）。`LOCAL_LLM_MODEL` 必须是网关里已加载的模型名（或被网关路由表匹配到），推荐 Qwen3.5-9B。
- 网关默认只监听 `127.0.0.1:8787`。让本应用所在的机器访问它，需要把网关绑定到内网 / VPN 地址并**启用网关的 API 密钥认证**，再把密钥填入 `LOCAL_LLM_API_KEY`；**不要**把网关无鉴权地暴露到公网。
- 网关里没有加载模型、模型未就绪或超时，都会按未启用处理（战报用模板、祝福不翻译）。
- 宾客的祝福文本会作为 JSON 数据写入提示词，模型回复必须通过 schema 校验才会被采用；模型只做战报与翻译，不参与任何规则裁决。

## 5. 上线检查

1. `npm run preflight`（脱敏检查环境与游戏数据）。
2. `GET /api/healthz` 返回 `status: ok` 与预期的 `schemaVersion`。
3. 未登录访问 `/api/rooms/current` 返回 401。
4. 登录后创建房间、上传一张手机原图、开启一个游戏大厅。
