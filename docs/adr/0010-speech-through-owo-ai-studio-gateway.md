# ADR-0010 — CosyVoice 语音经 owo-ai-studio 网关的异步任务接口

- 状态：Accepted
- 日期：2026-12-02
- 决策人：Tommy131 / Agent
- 取代：ADR-0003 中 `CosyVoiceAdapter` 直连 `/health`、`/api/tts` 的约定

## 背景（Context）

原适配器假定一个同步的 `POST /api/tts` 服务，与 owo-ai-studio 的 CosyVoice 实现不符。网关的公共语音接口是异步任务：`POST /api/v1/audio/speech` 返回 202，之后查询与下载走 `/api/v1/jobs/:id`，与语言模型共用 API 密钥认证。

## 决策（Decision）

1. 适配器在一个总时限（`COSYVOICE_TIMEOUT_MS`）内完成提交、轮询、下载；超时则取消任务（网关语音队列串行）并降级浏览器语音。
2. 固定 `mode: "sft"`，显式传模型与预设音色：网关默认模型没有预设音色。
3. 只有中文、英文配置预设音色；德语、印尼语不调用网关。
4. 语言模型密钥仅在两个网关地址完全相同时复用，避免发给别的主机。
5. 健康检查要求带密钥访问 `/api/v1/models` 成功，且 `/api/v1/capabilities` 中 `audio-speech` 已启用。

## 后果（Consequences）

- **正面**：语音与语言模型统一入口、统一鉴权与用量计量；应用服务器不需要 Python 或 GPU。
- **代价 / 风险**：多次 HTTP 往返增加延迟，冷启动的首次合成会降级；网关保存每次合成的历史记录；接口随 owo-ai-studio 演进时需同步。
