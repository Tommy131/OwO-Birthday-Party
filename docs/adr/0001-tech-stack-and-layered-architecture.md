# ADR-0001 — 技术栈选型与五层单向依赖架构

- 状态：Accepted
- 日期：2026-11-30
- 决策人：Tommy131 / Agent

## 背景（Context）

`OwO-Birthday-Party` 需要承接 `Tommy131/New-Year-Celebration` 的拍立得照片墙资产，同时支持多语提前邀请函、全员强制 OwO SSO、实时派对房间及桌游状态机。

## 决策（Decision）

采用 **React 19 + TypeScript (strict) + Vite** 前端与 **Node.js 24+ + TypeScript (strict) + Fastify + WebSocket (`ws`) + 内置 `node:sqlite` (WAL)** 单仓全栈架构，并在前后端均实施五层单向向内依赖（`Interface → Application → Infrastructure → Framework → Domain`）及功能模块化目录组织。

## 后果（Consequences）

- **正面**：零外部原生编译依赖（直接利用 Node 24 内置 `node:sqlite` 与 `node:crypto`），Windows/Linux 环境可复现性强；前后端共享 TypeScript 契约与四语类型检查；纯领域状态机可毫秒级运行单元测试。
- **代价 / 风险**：需严格通过目录边界与代码评审防止前端组件直接耦合后端实现或让领域层引入 Fastify/React 依赖。

## 备选（Alternatives considered）

- **独立 Python/Go 后端 + React 前端` 或 `better-sqlite3`**：分别存在跨语言契约漂移与 Windows C++ 原生编译风险，故选用 Node 24 内置 `node:sqlite`。
