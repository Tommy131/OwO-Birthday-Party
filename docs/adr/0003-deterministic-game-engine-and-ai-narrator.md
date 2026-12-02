# ADR-0003 — 确定性游戏状态机与本机 AI 算力（CosyVoice + ChatGPT CLI）解耦及 iOS 降级

- 状态：Accepted（其中 ChatGPT CLI 部分已被 [ADR-0008](0008-local-llm-replaces-chatgpt-cli.md) 取代）
- 日期：2026-11-30
- 决策人：Tommy131 / Agent

## 背景（Context）

用户在狼人杀与谁是卧底中希望 AI 作为裁判兼好友加入，并明确计划接入**本机算力的 CosyVoice**（语音播报）与 **ChatGPT CLI**（游戏进展分析/旁白润色）。同时 iOS Safari 不支持 `navigator.vibrate()`。

## 决策（Decision）

1. **规则引擎与 AI 彻底解耦**：发牌、夜间行动顺序、结算、投票平票加赛、胜负判定全部由服务端纯确定性状态机（Domain FSM）执行，**AI 永不参与规则裁决**。
2. **本机 AI 算力可插拔与安全调用**：
   - `CosyVoiceAdapter`：通过 HTTP 调用本机 `COSYVOICE_BASE_URL` 并设超时保护；不可用时退回浏览器 Web Speech API。
   - `ChatGptCliAdapter`：通过 `child_process.execFile`（**禁用 `shell: true`**）传参调用本地 CLI，严格超时并清洗输出；不可用或超时时退回本地四语确定性模板。
3. **跨平台手机唤醒降级**：Android 触发 `navigator.vibrate()` + 视觉脉冲；iOS Safari 自动降级为 Web Audio 提示音 + 屏幕边缘呼吸闪光，并强制长按查看底牌防偷窥。

## 后果（Consequences）

- **正面**：零云端 API 费用、本机算力音色与推理体验极佳；即使本机算力服务临时关闭或过载，游戏依然 100% 稳定推进。
- **代价 / 风险**：需在主机端提前启动 CosyVoice 与配置 ChatGPT CLI，并在房间大厅展示明确的健康就绪指示器。
