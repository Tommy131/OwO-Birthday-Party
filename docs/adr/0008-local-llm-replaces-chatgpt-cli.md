# ADR-0008 — 用 owo-ai-studio 网关背后的本机语言模型取代 ChatGPT CLI

- 状态：Accepted
- 日期：2026-12-02
- 决策人：Tommy131 / Agent
- 取代：ADR-0003 中的 `ChatGptCliAdapter` 部分

## 背景（Context）

ChatGPT CLI 实际只剩两个用途：对局结束后的趣味战报，以及照片祝福的四语翻译；旧称的"局势分析"并不存在于对局进行中。CLI 需要子进程与登录态，在生产服务器上难以稳定运行。带独立显卡的宿主机 `ubuntu.owoserver.com` 可以运行小模型，而应用所在的 `proc-s1` 只运行本应用。

## 决策（Decision）

1. 新增 `LocalLlmAdapter`，通过宿主机上 owo-ai-studio 网关的 OpenAI 兼容 `POST /v1/chat/completions` 调用模型（`enable_thinking:false`；翻译用 `response_format: json_object`），删除 `ChatGptCliAdapter` 与 `CHATGPT_CLI_*` 配置。不自建推理服务，也不直连 llama.cpp。
2. 模型由网关管理：`LOCAL_LLM_MODEL`（默认 `qwen3.5-9b`）必须与网关里已加载的模型一致。模型只做战报与翻译，不参与任何规则裁决。
3. 保持原有保护：超时、报错、未启用时战报退回确定性四语模板，祝福只显示原文并标注"未翻译"；宾客祝福以 JSON 字符串传入，回复必须通过 schema 校验。
4. （2026-12-04 补充）赛后战报的事实部分（胜方、人数、出局名单）固定由四语模板生成：实测小模型会把胜方说反。模型只追加一句气氛话，提示词里不再给它胜负和玩家姓名。
4. 跨机器部署：网关默认只监听 `127.0.0.1`，需绑定内网 / VPN 地址并启用其 API 密钥认证，密钥放 `LOCAL_LLM_API_KEY`（Bearer）；不得无鉴权暴露到公网。
5. 大厅状态改为"本机语言模型"，仅在已启用且带密钥访问 `/v1/models` 成功时显示就绪，且不向前端暴露网关地址。

## 后果（Consequences）

- **正面**：去掉子进程调用面；与 CosyVoice 适配器同为 HTTP；复用已有网关的模型管理、鉴权与用量计量；GPU 在宿主机上，应用服务器负载不变。
- **代价 / 风险**：依赖网关里已加载对应模型，且网关需对内网可达并启用鉴权；小模型翻译质量不及商用大模型，印尼语、德语上线前需抽查；网关的推理队列被其它任务占用时，本应用会因超时而降级。
