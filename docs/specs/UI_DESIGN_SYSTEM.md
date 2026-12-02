# UI/UX 设计系统规范（UI Design System）

> 所属权威设计：[DESIGN.md](../DESIGN.md) · 关联决策：[ADR-0004](../adr/0004-birthday-party-theme-and-local-ai-adapters.md) · 遵循 `ui-ux-design` 与 `owo-frontend-ui-release` 约束

## 1. 核心契约

1. **只使用语义 Token**：组件 CSS 只能引用 [src/core/theme/tokens.css](../../src/core/theme/tokens.css) 中的语义变量（`--color-primary`、`--color-background`、`--color-surface`、`--color-text-primary`、`--color-border` 等），禁止在业务组件中写死色值（Hex/RGB）。
2. **已批准的专属生日派对色板**：品牌色为 **莓果红 × 香槟金**，画布采用 **钛金属毛玻璃（Titanium Frost）**：浅色为冷灰蓝拉丝铝底（`#E5E8EE`）、深色为近黑蓝夜幕（`#0C0E14`），卡片为高不透明度毛玻璃（≥ 80%），保证文字对比度不随背景波动。下表为品牌强调色，画布与表面以 `tokens.css` 为准。
3. **三态主题统一**：支持 `system`（跟随系统）/ `light` / `dark`，使用统一的 `data-theme` 与 `localStorage` 持久化；挂载前通过 `index.html` 内联脚本防止首屏闪白；系统模式响应 `prefers-color-scheme` 实时切换。
4. **状态一等公民**：每个数据视图明确设计 `Loading`、`Empty`、`Error`（保留用户输入与重试按钮）、`Success` 及超长多语言文本换行状态。

## 2. 色彩与表面角色（Light / Dark）

| 语义角色 | Light（Warm Berry Party） | Dark（Candlelight Night） | 用途说明 |
|---|---|---|---|
| Primary / On-Primary | `#BE123C` / `#FFFFFF` | `#F43F5E` / `#1A0B14` | 主按钮、选中态、主品牌焦点 |
| Secondary / On-Secondary | `#7B2CBF` / `#FFFFFF` | `#C084FC` / `#1A0B24` | 游戏/房间徽章与次级强调 |
| Accent / On-Accent | `#B45309` / `#FFFFFF` | `#FBBF24` / `#1A1205` | 香槟金派对亮点、重要提示 |
| Background | `#E5E8EE` | `#0C0E14` | 页面画布底色（以 `tokens.css` 为准） |
| Surface / Card | `#FFFFFF` | `#231C2E` | 卡片、弹窗、拍立得控制面板 |
| Text Primary | `#231924` | `#F6EEF2` | 正文与主标题（与背景对比度 ≥ 4.5:1） |
| Text Secondary | `#475569` | `#C6B7C4` | 辅助信息、时间、字幕 |
| Text Tertiary | `#526074`（≥ 5.2:1） | `#8493A8`（≥ 5.0:1） | 占位符与最弱提示；已加深以满足 AA，禁止再调浅 |
| Border | `#E8DCD5` | `#3A2F4A` | 1px 扁平描边，优先于重阴影 |
| Status OK / Caution / Critical | `#047857` / `#B45309` / `#C62828` | `#34D399` / `#FBBE24` / `#FF6B6B` | 必须附带文字或图标，不单靠色相区分 |

## 3. 布局、间距与响应式断点

- **8pt 间距体系**：`--space-xs (4px)`、`--space-sm (8px)`、`--space-md (16px)`（卡片/页面默认内边距）、`--space-lg (24px)`（区块间距）、`--space-xl (32px)`。
- **圆角层级**：小控件 `8px`、卡片 `14px`、抽屉/大面板 `18px`、徽章胶囊 `999px`。
- **字号下限**：正文 `16px`、标签 `13px`、说明 `12px`；除手机底部导航在 ≤ 360px 宽度外，任何文字不得小于 `12px`。
- **图标**：功能图标统一使用 `@core/ui/icons` 的 SVG 线性图标（`currentColor`、`aria-hidden`），禁止用 emoji 或字符（🗑 ↩ ✕）充当图标。
- **响应式壳层**：
  - 移动端（`< 650px`）：**单行顶栏**（品牌 + 用户 + 菜单按钮，语言/主题/账号收进弹层，Esc/点外部关闭）+ 底部导航（页面多于 5 个时只显示前 4 项 + 「更多」面板，五个按钮等分宽度，禁止横向滚动隐藏入口）+ 单列/自适应卡片，触控目标至少 **48×48 CSS px**。
  - 平板/桌面（`≥ 650px`）：侧栏（展开 `232px` / 折叠 `64px`）+ `60px` 顶栏 + 内容最大宽度 `1120px`。
  - 验收宽度：`320px`、`390px`、`768px`、`1024px`、`1440px`，零文档级横向溢出；支持 200% 字体放大与 400% 缩放重排。
- **悬浮音乐播放器**（默认收起，不遮挡主要内容）：
  - `≥ 650px`：收起态位于侧栏底部（宽度不超过侧栏）；视口高度 `≤ 560px` 时只保留一行控制按钮。
  - `< 650px`：收起态为底部导航上方的“播放 + 歌单”胶囊。
  - 展开态（打开歌单抽屉）显示全部控件，仅此时允许覆盖内容。
  - 内容为全服共享状态：无控制权限时控件禁用并说明原因；浏览器拦截自动播放时在出声设备上显示“点击开启声音”。未登录访客不显示播放器。
- **浮层定位**：
  - 入场动画的 `animation-fill-mode` 只用 `backwards`；残留的 `transform` / `filter` 会让内部 `position: fixed` 改为相对该元素定位。
  - `.party-main` 不设 `z-index`，避免层叠上下文把全屏层压在顶栏、导航与播放器之下。
  - 模态框通过 Portal 挂载到 `document.fullscreenElement ?? document.body`。
  - 回归用例：[layoutOverlays.spec.ts](../../tests/e2e/layoutOverlays.spec.ts)。

## 4. 无障碍（WCAG 2.2 AA）与聚会特殊交互

- **对比度**：正文 ≥ `4.5:1`，大号标题与交互边框/焦点环 ≥ `3:1`；显式 `:focus-visible` 轮廓。
- **语义与播报**：唯一逻辑 `<h1>`，原生控件与关联 `<label>`，AI 旁白/房间状态变更使用 `aria-live="polite"` / `role="status"` 播报，重要错误使用 `role="alert"`。
- **模态框**：打开时焦点移入并限制在框内，`Escape` 安全关闭，关闭后焦点返回触发元素。
- **聚会专属交互约束**：
  - **多语邀请函落地页**：零门槛切换四语展示活动时间地点，主行动按钮直接触发 OwO SSO 注册/登录。
  - **拍立得照片墙（M2）**：保留经典拍立得留白与手写区比例，支持键盘 `Enter`/`Space` 翻转，`prefers-reduced-motion` 下退化为无旋转平滑切换。
  - **机密卡牌（底牌/秘密词）**：触屏与鼠标按住显示、松开隐藏；键盘 Enter/Space 或读屏激活为点按切换，5 秒后自动隐藏。机密文字**不得**放入 `aria-live`，仅在键盘/读屏方式揭示时由隐藏状态区朗读一次。实现见 `usePeek.ts`。
  - **破坏性操作**：画布「清空」、关闭房间、移除成员等不可撤销操作必须经 `ConfirmModal` 确认。
  - **狼人杀夜间防偷窥（M3）**：夜间低亮度护眼态 + 长按查看底牌 + 声光/震动跨平台降级。
  - **照片墙高度**：桌面与平板上墙面占满工具栏以下的剩余高度（最低 360px，不足时页面滚动）；手机保持至少 `max(560px, 68dvh)`。
  - **等待大厅与对局**：大厅显示人数进度与缺口；手机上行动面板紧随局势区，音频控制放在对局下方。
  - **邀请函拆信动画**：信封入场 → 漆章裂开 → 信封盖翻开 → 信纸抽出 → 三折展开 → 淡出并显示主体；阶段时长见 [EnvelopeIntro.tsx](../../src/modules/invitations/EnvelopeIntro.tsx)，6 秒无操作自动拆开；可跳过（按钮或 `Escape`），每封邀请只自动播放一次（`localStorage`），主体内可重播；`prefers-reduced-motion` 下不播放。信纸、信封、漆章与庆典卡片使用 `--letter-*`、`--envelope-*`、`--wax-seal-*`、`--celebrate-*` 令牌，浅深主题一致（物理纸张与夜间派对）。
  - **倒计时卡片**：翻页数字（仅天 / 时 / 分可朗读，不播报秒）、环绕边框与彩带；减弱动态效果时关闭动画。
  - **全局提醒**：提示栈分两级：「轮到你了」使用 `role="alert"` 并带「稍后」关闭按钮；连接中断与等待大厅已开启使用 `role="status"`（polite）；唤醒提示必须同时有声音、震动与全屏闪光（iOS Safari 无震动），闪光为两次缓慢脉冲（< 3 次 / 秒），声音可在设置里静音。
  - **触控目标**：触屏设备（`pointer: coarse`）上按钮、胶囊与输入框不小于 48px；拍立得卡片内的回应 / 翻转按钮不小于 40px（高于 WCAG 2.2 AA 的 24px）。
  - **照片墙视图**：手机默认列表（最新在前），“自由墙”保留拖拽与缩放；缩放以光标 / 双指中点为锚点；新照片高亮 8 秒。
  - **大屏演示模式**：全屏固定布局，字号与间距随视口高度缩放，1080p 无滚动。
  - **牌桌视图（手机）**：对局全屏、不滚动页面：顶栏（阶段、倒计时、菜单）、两侧座位列（座位高度随人数缩放）、中间旁白 / 提示 / 记录（只有记录区可内部滚动）、底部操作区。点座位选目标，长按卡牌查看身份；全屏特效 `z-index` 高于牌桌但不拦截点击，减弱动态效果时只显示文字。回归用例：[gameTable.spec.ts](../../tests/e2e/gameTable.spec.ts)。
  - **新手教学**：分步动画对话框，焦点限制在框内，支持方向键与 `Escape`；`prefers-reduced-motion` 下为静态分步。动画场景纯装饰（`aria-hidden`），信息全部在文字中。

