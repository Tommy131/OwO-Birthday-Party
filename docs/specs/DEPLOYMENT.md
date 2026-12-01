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
| CosyVoice 语音旁白 | `COSYVOICE_*` | 大屏使用浏览器语音 |
| ChatGPT CLI 战报与祝福翻译 | `CHATGPT_CLI_*` | 战报用四语模板；祝福只显示原文并标注“未翻译” |

- 容器内的 `127.0.0.1` 是容器自己。服务在宿主机上时，添加 `extra_hosts: ["host.docker.internal:host-gateway"]` 并把 `COSYVOICE_BASE_URL` 指向它。
- 官方镜像不含任何 CLI；启用 CLI 需要自行扩展镜像，或直接用 Node.js 在宿主机运行。
- 宾客的祝福文本会作为数据写入提示词。CLI **必须**以无工具、无文件访问、无命令执行的模式运行。

## 5. 上线检查

1. `npm run preflight`（脱敏检查环境与游戏数据）。
2. `GET /api/healthz` 返回 `status: ok` 与预期的 `schemaVersion`。
3. 未登录访问 `/api/rooms/current` 返回 401。
4. 登录后创建房间、上传一张手机原图、开启一个游戏大厅。
