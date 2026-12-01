---
name: deploy-party
description: 把 OwO-Birthday-Party 部署（或回滚）到目标服务器 party.hanskijay.dev 的完整流程：备份、上传已提交代码、服务器上构建镜像、数据库副本演练、自动回滚的切换、对外验证，以及所有踩过的坑。用户要求"部署 / 上线 / 发布到服务器 / 回滚 / 检查线上状态"时使用。Deploy, release, roll back and troubleshoot the party app on the production server.
---

# 部署 OwO-Birthday-Party 到服务器

目标：几分钟内、可回滚地把**已提交**的代码上线。本文件 + 同目录的 [deploy.sh](deploy.sh) 就是全部需要的东西。服务器与应用的更深一层说明见 [docs/specs/DEPLOYMENT.md](../../../docs/specs/DEPLOYMENT.md)。

## 0. 铁律（先读）

1. **只有用户明确说“部署 / 上线”才动服务器。** 只读检查（`status`、`verify`）随时可以做；备份、构建、重启、切换必须等用户同意。完成实现后先汇报验证结果，再问“要部署吗”。
2. **绝不打印、读取内容、提交或复述** `shared/party.env` 与本地 `.env`（含 `OIDC_CLIENT_SECRET`、`SESSION_SECRET`）。脚本只复制它做备份，从不输出。
3. **只上线已提交的代码**（`git archive HEAD`）。工作区里没提交的东西不会上线，也不能指望它上线。
4. **不碰服务器上的其他项目**（同一台机器还跑着 travelai、sso、postgres 等十几个容器）：不要 `docker compose down`、`docker system prune`、`docker rm` 非本项目容器，不要改 nginx 之外的配置。
5. **并行会话**：用户可能同时开着另一个 Claude 会话改同一个仓库，甚至另一个会话也会部署（服务器上出现过 `20261201-0070b4e-ui2` 这样不是你建的版本）。部署前必须先 `status` 看 `current` 指向哪里；提交前 `git status` / `git diff`，**只暂存自己改的文件**，绝不 `git add -A` 把对方没做完的改动提交进去（这曾导致服务器构建失败）。
6. 每次部署前问自己：这次提交改了数据库结构或游戏会话版本吗？（见第 5 节）。

## 1. 服务器与应用概况

| 项 | 值 |
|---|---|
| 域名 | `https://party.hanskijay.dev`（nginx 反代 → `127.0.0.1:3000`） |
| SSH | `ssh -i ~/.ssh/id_rsa_agent -p 2045 agent@proc-s1.owoserver.com`（非交互，已有密钥，不需要密码） |
| 部署目录 | `~/owo-birthday-party/{releases/<日期-提交号>, current → releases/…, compose.yml, shared/{party.env,data/}, backups/<UTC 时间戳>}` |
| 容器 | `owo-birthday-party`，镜像 `owo-birthday-party:<release>`，用户 `1001:1001`（非 root），`cap_drop: ALL`，`no-new-privileges` |
| 数据 | `shared/data/` 挂载到容器 `/app/data/runtime`：SQLite `party.db`（WAL）+ `uploads/` |
| 运行环境 | Node 24（镜像内）；服务器上**没有 buildx** |
| 健康检查 | `GET /api/healthz` → `{status:"ok", schemaVersion:N}`；Dockerfile 里有 `HEALTHCHECK` |
| SSO | `extra_hosts: sso.owoserver.com:host-gateway`（本机 nginx 提供 SSO），OIDC 变量都在 `shared/party.env` |
| 磁盘 | 约 97 GB，已用约 44%；每个镜像约 400 MB，旧版本可以清理（见第 8 节） |

## 2. 最快路径（推荐）

在仓库根目录、已提交的分支上运行（Git Bash / WSL / Linux 均可；需要本机有 `ssh`、`git`、`curl`）：

```bash
S=.claude/skills/deploy-party/deploy.sh
bash $S status      # 只读：当前版本、容器状态、备份、磁盘、schema、是否有进行中的对局
bash $S release     # 备份 → 上传 HEAD → 服务器构建镜像（还没动线上）
bash $S rehearse    # 用备份的数据库副本在 3999 端口试跑新镜像
bash $S switch      # 切换线上；30 次 × 2 秒检查健康，失败自动回滚
bash $S verify      # 从公网检查
# 或一次做完：bash $S all
```

`release` 会把 `备份时间戳 / 版本 / 旧版本 / 提交号` 写到 `$TMPDIR/owo-deploy-state`，`rehearse`、`switch` 读取它，所以三步要在同一台机器上依次运行。环境变量可覆盖默认值：`DEPLOY_SSH_KEY`、`DEPLOY_HOST`、`DEPLOY_PORT`、`DEPLOY_URL`。

手动回滚：

```bash
bash $S rollback 20261201-bc16e35     # 任意 releases/ 下仍存在的版本
```

## 3. 部署前必做（本地）

1. `git status`：确认要上线的内容都已提交，且**没有夹带别人的半成品**（并行会话！）。
2. 本地门禁：`npm run check:all`（文档布局、四语词条、类型检查、lint、单元、集成、构建）；改了界面再跑 `npm run test:e2e`（会先构建前端，桌面 1440×900 + 手机 390×844 各一遍）。
3. 如怀疑提交不自洽（例如用了 `git add -A`），把**将被提交的内容**单独检查一遍：`git checkout-index -a -f --prefix=<临时目录>/`，给临时目录建 `node_modules` 联接，再跑 `tsc -p tsconfig.json` / `tsc -p tsconfig.server.json` 与 `vitest run`。
4. 先 `status`。如果 `game_sessions` 或 `side_game_sessions` 不为 0，有人正在玩；如果这次改了游戏会话版本（`SESSION_VERSION`），切换会让这些对局消失——先问用户。

## 4. 手动流程（脚本不可用时）

把脚本里每一步照着做，所有命令都是普通 ssh：

```bash
SSH="ssh -i ~/.ssh/id_rsa_agent -p 2045 -o BatchMode=yes agent@proc-s1.owoserver.com"
SHA=$(git rev-parse --short HEAD); REL=$(date -u +%Y%m%d)-$SHA; TS=$(date -u +%Y%m%dT%H%M%SZ)

# 1) 备份（SQLite 在线备份 API，运行中也安全）+ 配置，权限 700/600
$SSH "cd ~/owo-birthday-party && umask 077 && mkdir -p backups/$TS && chmod 700 backups/$TS \
  && python3 -c \"import sqlite3;s=sqlite3.connect('shared/data/party.db');d=sqlite3.connect('backups/$TS/party.db');s.backup(d);d.close();print(sqlite3.connect('backups/$TS/party.db').execute('pragma integrity_check').fetchone())\" \
  && cp compose.yml shared/party.env backups/$TS/ && chmod 600 backups/$TS/*"

# 2) 上传已提交的源码（只含被 git 跟踪的 HEAD）
git archive HEAD -- . ':(exclude)tests' ':(exclude)docs' \
  | $SSH "mkdir ~/owo-birthday-party/releases/$REL && tar -x -C ~/owo-birthday-party/releases/$REL && echo $SHA > ~/owo-birthday-party/releases/$REL/REVISION"

# 3) 用临时 compose 文件构建（没有 buildx，不能用 docker build）
printf 'name: owo-birthday-party-build\nservices:\n  app:\n    build:\n      context: /home/agent/owo-birthday-party/releases/%s\n      dockerfile: deploy/Dockerfile\n    image: owo-birthday-party:%s\n' $REL $REL | $SSH 'cat > /tmp/build-party.yml'
$SSH "cd ~/owo-birthday-party && docker compose -f /tmp/build-party.yml build > releases/$REL.build.log 2>&1 && echo BUILD_OK || tail -25 releases/$REL.build.log; rm -f /tmp/build-party.yml"

# 4) 切换（先记下旧版本！）
OLD=$($SSH 'readlink ~/owo-birthday-party/current' | sed 's|releases/||')
$SSH "cd ~/owo-birthday-party && sed -i 's|image: owo-birthday-party:.*|image: owo-birthday-party:$REL|' compose.yml && ln -sfn releases/$REL current && docker compose up -d --no-build"
# 等待 healthy；不健康就把 compose.yml 的镜像和 current 链接改回 $OLD 并再次 up -d --no-build
```

演练（强烈建议）见 `deploy.sh` 的 `cmd_rehearse`：复制备份库到 `/tmp/rehearsal`，`chmod 666`（容器是 uid 1001，不是 agent），用与线上相同的参数在 `127.0.0.1:3999` 起一个临时容器，检查 `/api/healthz`、未登录接口返回 401、日志无 error，然后 `docker rm -f party-rehearsal`。

## 5. 版本与数据库注意事项

- 迁移在应用启动时自动执行，**只做兼容式扩展**（新增表 / 列），旧镜像仍可读升级后的库，所以**回滚不需要恢复备份**。当前 schema 见 `server/framework/database.ts` 的 `CURRENT_SCHEMA_VERSION`（写本文时为 11）。新增迁移必须保持“只加不删不改”。
- `SESSION_VERSION`（`server/features/party-games/domain/session.ts`）变化 = 进行中的游戏对局被视为“无对局”。部署前看 `status` 的对局数。
- 部署后**行为可能变化**，要向用户说明：
  - 邀请函地址：只给已确认出席者，从派对当天（柏林时间）00:00 起才显示；管理员始终可见。
  - 照片墙 / 游戏厅：只在派对当天 00:00 到次日 04:00 对非管理员开放；没有任何邀请函时不限制；管理员不受限。
  - 客厅大屏：只有管理员和设置页指定的用户。
  - 测试数据的邀请函日期不是今天，宾客就进不了照片墙和游戏——这是预期，不是故障。

## 6. 验证清单

`deploy.sh verify` 做的事，以及你还应确认的：

| 检查 | 期望 |
|---|---|
| `/`、`/games`、`/tv`（SPA 路由刷新） | 200 |
| `/api/healthz` | `status: ok`、`schemaVersion` 为预期值 |
| 未登录 `/api/access`、`/api/countdown`、`/api/rooms/X/game` | **401**（说明新代码在线且鉴权生效） |
| `/og-invite.jpg` | 200、`image/jpeg`（链接预览封面） |
| 不存在的邀请码 `/invite/NOPE1234` | 200 普通页面，没有 `og:title`；`/api/invitations/NOPE1234` 为 404 |
| `docker logs --tail 20 owo-birthday-party` | 无 error / fatal（脚本已数） |
| 其他容器 | `docker ps` 数量不变，没被碰 |

**你无法替用户验证的**（没有账号，SSO 登录需要真人）：登录后的上传照片、开一局游戏、RSVP、邀请函地址解锁、大屏权限。部署完成后把这几项列给用户自己测。

## 7. 回滚与恢复

- **应用回滚**（最常用）：`bash deploy.sh rollback <旧版本>`，或手动改 `compose.yml` 的镜像标签与 `current` 链接后 `docker compose up -d --no-build`。数据库不用动。
- **数据库恢复**（只有数据被写坏时）：`docker compose stop` → 用 `backups/<时间戳>/party.db` 覆盖 `shared/data/party.db`，**同时删除** `party.db-wal` 和 `party.db-shm` → `docker compose up -d --no-build`。恢复前先把当前库另存一份。注意恢复会丢失备份之后的所有数据（RSVP、照片、房间）。
- 上传的照片在 `shared/data/uploads/`，不在 `party.db` 里；`backup_data.mjs`（容器内）会一起备份，手动备份时要另外复制。
- v0.2.0 的限制：回退到更早的版本后，含真实翻译的照片的房间无法导出纪念册。

## 8. 清理

- 部署失败：`rm -rf ~/owo-birthday-party/releases/<rel> ~/owo-birthday-party/releases/<rel>.build.log`（脚本构建失败时会自动做）。
- 旧版本：保留最近 3 个 `releases/` 与对应镜像即可；`docker rmi owo-birthday-party:<旧标签>` 只删本项目镜像。**不要** `docker system prune` / `docker image prune -a`（会动到别的项目镜像）。
- `backups/` 每次部署新增一份（约 200 KB 起），数据多了再清理旧的；至少保留最近两份和第一份。

## 9. 常见问题与处理

| 现象 | 原因 | 处理 |
|---|---|---|
| `docker build --progress …` 报错 / 找不到 buildx | 服务器没有 buildx | 用 `docker compose -f <临时文件> build`（脚本已这样做），`context` 写绝对路径 |
| 构建在 `RUN npm run build` 报 TypeScript 错误，如 `Property 'canClaim' does not exist` | **提交内容不自洽**：别的会话没做完的改动被 `git add -A` 带进提交，或本地漏提交了配套文件 | 不要上线；用第 3 节第 3 步单独检查提交内容，拆掉不属于自己的部分再提交；服务器上删除失败的 release |
| 构建报 `COPY failed: file not found` | `deploy/Dockerfile` 里 `COPY` 的目录（如 `data/feedback`）没被提交 | 把对应文件 `git add` 并提交；`git archive HEAD` 只含已跟踪文件 |
| 构建失败后服务器上遗留 `releases/<rel>` | 构建中途失败 | 删除该目录与 `.build.log`，修好后重新 `release`（脚本拒绝覆盖同名 release） |
| `release` 提示同名 release 已存在 | 今天同一提交已部署过 | 确认确实要重建再手动删除；否则直接 `switch`/`rollback` |
| `/api/health` 返回 404 | 健康检查路径是 **`/api/healthz`**（多一个 z） | 用 `/api/healthz` |
| 容器反复重启 / 一直 `starting` | 启动时配置校验失败（缺 `SESSION_SECRET` 等）或数据目录权限不对 | `docker logs --tail 40 owo-birthday-party`（日志不含密钥）；确认 `shared/data` 归 uid 1001 所有：`sudo chown -R 1001:1001 shared/data`（需要用户授权 sudo） |
| 演练容器写库报 `readonly database` | 演练目录属主不是 1001 | 目录 `chmod 777`，库文件 `chmod 666`（脚本已做） |
| 演练端口 3999 被占 | 上次演练容器没删 | `docker rm -f party-rehearsal` |
| `switch` 后自动回滚 | 新容器 60 秒内没 healthy | 脚本会打印最后 40 行日志；回滚已完成，线上仍是旧版；修复后重新 `release` |
| 浏览器 `Origin` / WebSocket 连不上 | nginx 没透传 `Upgrade` 或没保留 `Host` 头（服务端据此校验 Origin）；`APP_BASE_URL` 与域名不一致 | 对照 `deploy/nginx.conf.example`；需用户或管理员改 nginx |
| 上传大图 413 | nginx `client_max_body_size` 太小 | 现为 50m，足够；改动需用户操作 |
| curl 返回码 23 | Git Bash 下给 curl 设了 `MSYS_NO_PATHCONV=1`，`-o /dev/null` 写失败 | 不要设该变量；curl 一律用完整 URL（以 `https://` 开头，不会被路径转换） |
| ssh 命令里的 heredoc 报 `unexpected EOF` | 一条命令里嵌套多个同名定界符 | 把脚本写成文件再用管道（`… \| ssh host 'cat > /tmp/x'`）或用 `deploy.sh`；定界符各用不同名字 |
| PowerShell 下管道乱码 / `&&` 不可用 | 这是 Windows PowerShell 5.1 | 用 Git Bash 运行 `deploy.sh`；PowerShell 里用 `;` 并避免 `2>&1` 重定向原生命令 |
| `git archive` 报 pathspec 不匹配 | 排除规则写法在旧 git 上不支持 | 升级 git，或改为显式列出路径（`data/games deploy index.html locales package*.json public server src scripts tsconfig*.json vite.config.ts`，再加上 Dockerfile `COPY` 的其他目录） |
| 部署后宾客看不到照片墙 / 游戏 | 派对时间窗口限制（见第 5 节） | 说明这是预期；管理员账号不受限 |
| CRLF 警告（`CRLF will be replaced by LF`） | Windows 工作区 | 无害；`.gitattributes` 强制 LF，归档内是 LF |
| `status` 显示 current 不是你上次部署的版本 | 另一个会话也部署过 | 先弄清楚他们上线了什么（`git log`、`releases/*/REVISION`），不要无视直接覆盖；`release` 会把当时的 current 当作回滚目标 |

## 10. 首次部署一台新服务器（本项目已部署，一般用不到）

1. 装 Docker + Compose 插件；建目录 `~/owo-birthday-party/{releases,shared/data,backups}`；`shared/data` 归 uid 1001。
2. 以 `.env.example` 为模板写 `shared/party.env`（**密钥由用户填写，agent 不生成、不查看**）：`APP_BASE_URL`、`OIDC_*`、`SESSION_SECRET`、`HOST=0.0.0.0`、`TRUST_PROXY=true`。
3. 写 `compose.yml`（参考 `deploy/docker-compose.yml`）：镜像标签、`user: "1001:1001"`、`env_file: ./shared/party.env`、`ports: 127.0.0.1:3000:3000`、`volumes: ./shared/data:/app/data/runtime`、`cap_drop: [ALL]`、`security_opt: [no-new-privileges:true]`、日志轮转；SSO 在本机时加 `extra_hosts: sso.owoserver.com:host-gateway`。
4. 配 nginx / Caddy 反代（`deploy/` 下有模板）：HTTPS、`/ws` 透传升级、保留 `Host`、请求体上限 ≥ 50m。
5. 之后按第 2 节部署；用户到应用里完成首次设置向导（第一个登录的 SSO 用户成为管理员）。

## 11. 其他可选运维

- 每日备份：`docker exec owo-birthday-party node scripts/backup_data.mjs /app/data/runtime/backups --keep 14`，由宿主机 cron 触发。是否启用要**先问用户**，不要擅自加定时任务。
- 依赖安全告警（zod / vitest 的 advisory，CI 的 `npm audit` 会失败）是单独的升级任务，不要夹在部署里。
