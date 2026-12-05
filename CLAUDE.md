# CLAUDE.md — OwO-Birthday-Party 贡献者约定

> 本文件仅记录**项目专属差异**与**规模分级声明**；通用工程原则与铁律见 `software-engineering` 手册，权威架构与需求设计见 [docs/DESIGN.md](docs/DESIGN.md)。

## 规模分级声明

- **档位**：**B 档（团队 / 对外多用户实时派对 Web 应用）**
- **门禁执行**：严格执行全部 B 档门禁（单向依赖、凭据不入库、文档落盘铁律、四语 i18n 键集校验、单元 + 集成 + Playwright E2E + 无障碍 `axe-core`、分支与合并门禁）。不申请 A 档豁免。

## 界面改动

改任何页面、组件、CSS 或布局前，**MUST** 先用项目 skill `party-ui`（[.claude/skills/party-ui/SKILL.md](.claude/skills/party-ui/SKILL.md)），改完运行 `python .claude/skills/party-ui/scripts/check_ui_rules.py`。

## 技术栈与命名规范

- **前端**：React 19 + TypeScript（`strict: true`）+ Vite + 原生 CSS 语义 Token（`src/core/theme/tokens.css`，暖莓果红 × 香槟金生日派对色板）
- **后端**：Node.js 24+ + TypeScript（`strict: true`）+ Fastify + WebSocket（`ws`）+ 内置 `node:sqlite`（WAL 模式）
- **本机 AI 算力适配**：CosyVoice 语音与本机小语言模型统一经 owo-ai-studio 网关（可部署在另一台带显卡的机器）：语音走异步 `/api/v1/audio/speech`，语言模型走 OpenAI 兼容接口（赛后战报与祝福翻译）；超时自动降级浏览器语音 / 确定性模板
- **测试**：Vitest + Testing Library + Playwright + `@axe-core/playwright`
- **命名风格（按 TS/JS 列统一）**：
  - 类型 / 接口 / 组件：`PascalCase`
  - 函数 / 方法 / 变量：`camelCase`
  - 常量：`UPPER_SNAKE_CASE`
  - 文件：React 组件用 `PascalCase.tsx`，非组件模块用 `camelCase.ts`（同一目录内保持一致）
- **编码与换行**：UTF-8（无 BOM）、LF（由 `.editorconfig` 与 `.gitattributes` 强制）

## 目录 = 命名空间映射

- `src/domain/` → `@domain/*`（前后端共享的领域类型与视图契约，如 `gameViews.ts`，**零 React/DOM/IO 依赖**）；游戏规则只实现在 `server/features/party-games/domain/`
- `src/core/` → `@core/*`（主题 token、Localizer、模块注册表）
- `src/modules/` → `@modules/*`（按功能切分：邀请函与 RSVP、房间大厅、拍立得照片墙、卧底、狼人杀、快问快答、认证、大屏舞台）
- `src/app/` → `@app/*`（Shell 装配与路由入口）
- `server/framework/` → 日志、配置加载、SQLite 底座、Cookie/HMAC 工具、生命周期管理
- `server/features/<feature>/{domain,application,infrastructure,interface}/` → 后端五层单向依赖模块（`auth`、`invitations`、`rooms`、`photo-wall`、`party-games`）
- `server/features/realtime/` → WebSocket 公共广播与私有角色定向通道
- `server/features/ai-host/` → CosyVoice & 本机语言模型适配器 + 四语确定性模板降级
- `locales/` → 四语扁平 JSON（`en.json`, `zh-CN.json`, `de.json`, `id.json`）
- `data/` → 带 `schemaVersion` 的声明式词库与游戏板子配置
- `docs/` → **一切生成文档唯一归属地**（除根目录 `README.md` 与 `CLAUDE.md`）

## 禁止的反向依赖清单（评审一票否决）

1. `src/domain/` 与 `server/features/*/domain/` **严禁**引用 React、Fastify、`node:sqlite`、`ws`、环境变量或文件系统 IO。
2. `server/features/ai-host/` **严禁**持有任何游戏规则裁决权（胜负、死亡、投票、发牌）；语言模型仅做赛后战报与多语翻译，核心状态机必须 100% 确定性。
3. 公共广播通道（Public WS）**严禁**下发任何玩家底牌、狼队夜间频道、预言家查验结果或未公开状态。

## 避坑清单

1. **iOS Safari 震动降级**：iOS Safari 不支持 `navigator.vibrate()`；所有夜间唤醒/轮次提醒 **MUST** 同时提供声音脉冲（Web Audio API）+ 全屏视觉闪光/呼吸框，不能只依赖硬件震动。
2. **首屏主题防闪白**：在 React 挂载前通过 `index.html` 内联脚本读取 `localStorage` 与 `prefers-color-scheme`，同步设置 `data-theme`，保证浅色/深色/跟随系统三态无闪烁。
3. **开源凭据与 Client ID 隔离**：`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET`、`SESSION_SECRET` 只允许放在本地 `.env`（已被 `.gitignore` 忽略）或部署环境密钥注入，**严禁**修改/提交 `.env` 或将其写入任何文档/代码/示例；由 `tests/unit/security/secretHygiene.test.ts` 自动化守卫。
4. **本机语言模型调用安全**：只经 HTTP 调用；宾客文本必须作为 JSON 数据引用、回复必须经 schema 校验；owo-ai-studio 网关须启用 API 密钥认证（`LOCAL_LLM_API_KEY`），不得无鉴权暴露到公网，跨机器用内网 / VPN。
5. **文档落盘铁律**：任何新生成的报告、ADR、规格说明必须放在 `docs/` 下，合并前运行 `python scripts/check_docs_layout.py .` 与 `python scripts/check_i18n.py locales --baseline en`。
6. **保留本地压缩包**：工作区原有 `owo-birthday-party.7z` 已被 `.gitignore` 排除，严禁删除、解压或提交。

## 变更影响矩阵（改 A 必须连带检查 B）

| 改动 | 必须连带检查 |
|---|---|
| 游戏领域模型 / 状态事件字段 | `server/features/party-games/`（引擎与白名单投影 `views.ts`）、`src/domain/gameViews.ts`、教学脚本与 `games.*` / `tutorial.*` 文案、`tests/unit/party-games/` |
| 四语词库或游戏配置 Schema | `data/games/`、`locales/*.json`、`scripts/check_i18n.py` |
| OIDC / Session / 邀请函契约 | `docs/specs/OIDC_INTEGRATION.md`、`.env.example`、BFF 回调路由、WS 握手鉴权 |
| 语义 CSS Token / Shell 断点 | `src/core/theme/tokens.css`、`docs/specs/UI_DESIGN_SYSTEM.md`、浅深主题 Playwright 截图与 `axe-core` |
| 本机 AI 适配器（CosyVoice / 本机语言模型） | `server/features/ai-host/`、降级模板单元测试、`.env.example` |
