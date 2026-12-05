---
name: party-ui
description: OwO-Birthday-Party 的前端 UI 设计与实现规则：页面骨架、间距与圆角、按钮层级、组件选用、图标与颜色 token、响应式断点、手机 / 大屏布局，以及踩过的布局坑和验收方法。只要在本仓库改任何界面就先用它——新增或调整页面、组件、弹窗、表单、CSS、主题、大屏或播放器，修“错位 / 溢出 / 截断 / 间距不对 / 太丑”，给功能加按钮或设置项，评审前端改动——即使用户没有提“设计规范”。Use for any frontend, CSS, layout, component or visual change in this repository.
---

# OwO-Birthday-Party 界面规则

目标：新界面看起来和现有界面是同一个产品，手机、桌面、电视上都不截断、不溢出。**先复用，再扩展，最后才新写。**

权威规范是 [docs/specs/UI_DESIGN_SYSTEM.md](../../../docs/specs/UI_DESIGN_SYSTEM.md)（色板、交互约定、无障碍、各专属场景），token 数值以 [src/core/theme/tokens.css](../../../src/core/theme/tokens.css) 为准。本文件讲“动手时怎么做”。代码与文档冲突时以代码为准，并顺手修正文档。

通用 skill（`ui-ux-design`、`owo-frontend-ui-release`）里的默认配色与尺寸不适用于本项目：品牌色是**莓果红 × 香槟金**，不是蓝色。

## 动手流程

1. **看现状**：打开要改的页面组件，再找一个最像的现有页面照着做。`git status` 看看有没有别人正在改的文件（本仓库常有并行会话）。
2. **按下面的规则实现**；需要现成写法时读 [references/recipes.md](references/recipes.md)（页面、表单、列表与状态、弹窗、图标、响应式、大屏、测试）。
3. **查规则**：`python .claude/skills/party-ui/scripts/check_ui_rules.py`。
4. **看实物并验收**：见文末清单。只有编译通过不算做完。

大的版式调整（换布局、移动区块、增删入口）先把打算说给用户，得到确认再改。纯视觉修复不改接口、权限、请求内容和业务流程。

## 页面骨架

```tsx
<div className="party-container">           {/* 页面唯一的纵向节奏：卡片间距 --space-lg */}
  <PageHeader title={t("x.title")} subtitle={t("x.subtitle")} actions={…} />
  <section className="party-card">…</section> {/* 内边距 --space-lg，内部间距 --space-md */}
</div>
```

- 每页以 `@core/ui/PageHeader` 开头：唯一的 `h1`、一行说明、页面级操作、页面级提示。例外只有自带页头工具栏的照片墙和对局页。
- 卡片内标题用 `h2.party-h2`；标题层级不跳级（`h1` 后面不要直接 `h3`）。
- 多个各自带 `party-container` 的面板要再包一层 `party-container`，否则卡片会零间距贴死。
- 不给单个页面另设最大宽度、外边距或页面背景。

## 间距、圆角、字号

只用 token。间距归**容器**管（`gap`），不靠子元素的 `margin` 拼凑。

| 场景 | 用法 |
|---|---|
| 页面区块之间 | `--space-lg`（`.party-container` 已给） |
| 卡片内边距 / 卡片内各块 | `--space-lg` / `--space-md`（`.party-card` 已给） |
| 同一行的按钮、徽章 | `--space-sm`（`.party-row`） |
| 标签与控件、标题与说明 | `--space-xs`（`.party-field`） |
| 圆角 | 控件 `--radius-sm`、卡片 `--radius-md`、大面板 `--radius-lg`、胶囊 `--radius-pill` |
| 字号 | 正文 `--font-size-body`、标签 `--font-size-label`、说明 `--font-size-caption`（12px 下限；只有 ≤360px 底部导航允许 11px） |

颜色只用语义变量（`--color-*`）。业务 CSS 里**不写** `#hex`、`rgb()`；两种主题相同的固定色（纸张、画纸、牌桌）定义进 `tokens.css`。写 `var(--x)` 前确认它存在：未定义的变量不报错，样式只是静默失效。

## 选哪个组件

| 需要 | 用 |
|---|---|
| 容器 / 次级容器 | `.party-card`（强调加 `--highlight`）/ `.party-subcard` |
| 主要动作 | `.party-btn.party-btn--primary`，**一个区域只有一个** |
| 次要动作 | `.party-btn`（描边） |
| 不可撤销 | `.party-btn--danger` + `ConfirmModal` 二次确认 |
| 紧凑动作、开关、单选组 | `.party-chip`；选中 `.party-chip--active` + `aria-pressed` |
| 一页里的几类内容 | `Tabs`（`@core/ui/Tabs`）+ `role="tabpanel"`，照 `SettingsPage` |
| 单选题 / 一组选项 | `fieldset.party-fieldset` + `legend.party-legend` + `.party-radio-card` |
| 输入 | `.party-field` + `label.party-label` + `.party-input` / `.party-select` / `.party-textarea` |
| 行式列表 | `ul.party-list` > `li.party-list__item` |
| 状态标记 | `.party-badge`（`--ok` / `--warn` / `--playing`），必须带文字 |
| 提示、空状态、错误 | `.party-banner`（`--success` / `--error`）+ `role="status"` 或 `"alert"` |
| 加载 | `.party-skeleton` 或带 `role="status"` 的文字 |
| 图标 | `PartyIcon`（`@core/ui/icons`）；缺的图标照同样线条风格加进去 |

- `--accent`（香槟金）只表示游戏内的选择 / 正确状态，以及需要立刻处理的声音解锁；不用来当“第二个主按钮”。
- 控件和标题里不用 emoji 或 `← ☰ ✕ ▶` 之类字符当图标。照片表情回应、RSVP 选项、游戏角色 / 特效 / 颁奖画面里的 emoji 是内容，保留。
- 同一件事只说一遍：整桌都适用的说明写一次，卡片上只放短标记；空状态不要上下重复两条。
- 所有可见文字走 `t()`，四个语言文件（`locales/{en,zh-CN,de,id}.json`）同步加键。德语最长，按它验布局。

## 响应式与场景

| 断点 | 含义 |
|---|---|
| `max-width: 649px` | 手机：顶栏 + 底部导航（`AppShell.tsx` 的 `MOBILE_QUERY` 要同步） |
| `min-width: 650px` | 侧栏布局，顶栏固定 |
| `min-width: 1200px` | 才做两栏（侧栏占掉 232px，更窄放不下） |
| `max-width: 360px` | 最窄手机的收紧 |
| `max-height: 560px` / `900px` | 手机横屏、矮窗 / 720p 电视 |
| `pointer: coarse` | 触控目标 ≥ 48px |

新断点尽量复用这几个。验收宽度 320 / 390 / 768 / 1024 / 1440，另看 720×450（约 200% 缩放）和 844×390 横屏。

- **手机**：单列；主要动作不能被底部导航、播放器盖住；对局是全屏牌桌，不滚动页面。
- **桌面对局**：画布和工具要在 1440×900 首屏内（房主工具条会换成两行，按最高的情况算）。
- **电视 / 演示**：没有人点击——不放按钮和链接；整页不滚动；720p 和 1080p 都要看。加入二维码永远完整可见；放不下就收起次要内容，**不要把二维码截一半**。

## 踩过的坑（改布局前过一遍）

- **长内容撑宽网格**：`.party-card` 是 grid，列默认按内容撑开。里面有 `nowrap` 长文本（歌名、歌词、URL）时，容器写 `grid-template-columns: minmax(0, 1fr)`，子项 `min-width: 0`。
- **“没有横向滚动”不代表没溢出**：`.party-shell` 有 `overflow-x: clip`，`scrollWidth` 检查会假通过。要比较子元素和所在卡片的 `getBoundingClientRect()`。
- `fieldset` 默认 `min-width: min-content`，会顶出卡片（`.party-fieldset` 已处理，别绕开它）。
- `text-overflow: ellipsis` 对 flex 容器无效，需要 `display: block` 的文本元素。
- 头像框里的图片用百分比高度会被高图撑开、盖住名字：图片 `position: absolute; inset: 0`。
- 状态标签带长句子时允许换行，或改短标签；`.party-badge` 默认 `nowrap`。
- 浮层、全屏弹窗挂到 `document.fullscreenElement ?? document.body`；入场动画只用 `animation-fill-mode: backwards`。
- 给元素换成图标后，检查各状态下图标没被 CSS 藏掉（播放器展开态曾出现两个空白圆按钮），并保留 `aria-label`。
- `app.css` 很长且后面有覆盖规则：改前先搜这个类的**所有**出现位置，改原处，不要只在末尾追加覆盖。
- 组件被多处复用（`GameStage`、各游戏 Board、`QrCodeCard`、歌曲卡）：手机、大屏页、电视账号都要看。
- 画图轮次、发牌是随机的：版式测试要指定画手 / 房主视角，否则偶发失败。

## 验收清单

1. `python .claude/skills/party-ui/scripts/check_ui_rules.py`
2. `npm run typecheck && npm run lint && npm run build`
3. `npm run check:i18n && npm run check:docs`
4. 看实物：`npm run dev:party -- --windows 2`（内存数据库 + 已登录账号），或用 `tests/e2e/support/fixtures.ts` 写临时脚本截图。深色浅色各看一遍，长名字 / 长歌名 / 空数据 / 错误各看一遍。**打开截图看**，不是只生成文件。
5. 缺陷或新版式补一条几何断言（见 recipes），然后 `npm run test:e2e`；逻辑有改动再跑 `test:unit`、`test:integration`。
6. 改了规则或加了新模式：同步 `UI_DESIGN_SYSTEM.md` 和本 skill；用户可见的变化写进 `docs/CHANGELOG.md`。

汇报时分清：已改 / 已提交 / 已部署；哪些场景是用模拟数据看的、哪些没看。提交和部署都要用户明确要求（部署见 `deploy-party`）；本项目提交信息不带 AI 署名。
