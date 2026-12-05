# 现成写法

照抄结构，换文案键和数据。路径别名：`@core/*`、`@app/*`、`@modules/*`、`@domain/*`。

目录：[页面](#页面) · [表单](#表单) · [列表与四种状态](#列表与四种状态) · [确认弹窗](#确认弹窗) · [图标](#图标) · [新写-css](#新写-css) · [大屏](#大屏) · [测试](#测试)

## 页面

```tsx
import { PageHeader } from "@core/ui/PageHeader";

export function ThingPage({ locale }: { locale: SupportedLocale }) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  return (
    <div className="party-container">
      <PageHeader title={t("thing.title")} subtitle={t("thing.subtitle")} />
      <section className="party-card">
        <h2 className="party-h2">{t("thing.sectionTitle")}</h2>
        <p className="party-muted">{t("thing.sectionHint")}</p>
      </section>
    </div>
  );
}
```

新页面还要登记 `src/core/registry/moduleRegistry.ts`、`src/app/routes.ts`、`AppShell.tsx` 的导航图标、`App.tsx` 的 `renderContent`。手机底栏最多 4 项 + “更多”。

## 表单

```tsx
<form className="party-form" onSubmit={handleSubmit}>
  <fieldset className="party-fieldset">
    <legend className="party-legend">{t("thing.question")}</legend>
    <label className="party-radio-card">
      <input type="radio" name="mode" checked={mode === "a"} onChange={() => setMode("a")} />
      <span>{t("thing.optionA")}</span>
    </label>
  </fieldset>

  <div className="party-field">
    <label htmlFor="thing-name" className="party-label">{t("thing.nameLabel")}</label>
    <input id="thing-name" className="party-input" maxLength={100} value={name}
      onChange={(e) => setName(e.target.value)} />
  </div>

  <div className="party-row">
    <button type="submit" className="party-btn party-btn--primary" disabled={saving}>
      {saving ? t("common.sending") : t("thing.save")}
    </button>
  </div>
</form>
```

失败时保留已填内容；提示放在表单里，不弹全局框。placeholder 不能代替 `label`。

## 列表与四种状态

```tsx
{error ? (
  <div className="party-banner party-banner--error party-row" role="alert">
    <span>{errorText(locale, error)}</span>
    <button type="button" className="party-chip" onClick={() => void load()}>{t("common.retry")}</button>
  </div>
) : loading ? (
  <p role="status">{t("common.loading")}</p>
) : items.length === 0 ? (
  <p className="party-muted">{t("thing.empty")}</p>
) : (
  <ul className="party-list">
    {items.map((item) => (
      <li key={item.id} className="party-list__item">
        <strong>{item.name}</strong>
        <span className="party-row">
          <span className="party-badge party-badge--ok">{t("thing.ready")}</span>
          <button type="button" className="party-chip" onClick={() => remove(item)}>{t("thing.remove")}</button>
        </span>
      </li>
    ))}
  </ul>
)}
```

请求用 `apiFetch` / `apiSend`（`@app/apiClient`），错误文案用 `errorText(locale, res.error)`，不显示服务端英文 `message`。

## 确认弹窗

```tsx
<ConfirmModal
  open={pending !== null}
  tone="danger"
  busy={busy}
  title={t("thing.confirmTitle")}
  description={t("thing.confirmDesc")}
  confirmLabel={t("thing.remove")}
  cancelLabel={t("common.cancel")}
  onConfirm={() => void confirm()}
  onCancel={() => setPending(null)}
/>
```

焦点、`Escape`、全屏挂载它都处理好了，不要另写弹窗。

## 图标

```tsx
<h2 className="party-h2"><PartyIcon name="tv" size={20} /> {t("thing.title")}</h2>
<button type="button" className="party-chip" aria-label={t("thing.close")}><PartyIcon name="close" size={16} /></button>
```

新图标：在 `src/core/ui/icons.tsx` 的 `IconName` 加名字，用 24×24 视窗、描边路径，不填充、不带颜色。

## 新写 CSS

先确认现有类组合不出来。类名用 `功能__部位--状态`，值全部来自 token：

```css
.thing-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr); /* 长内容不撑宽 */
  gap: var(--space-md);
  min-width: 0;
}

@media (min-width: 1200px) {
  .thing-panel {
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
    align-items: start;
  }
}
```

只属于一个功能且成规模的样式放功能目录（如 `gameTable.css`、`invitation.css`、`feedback.css`），零散的进 `src/app/app.css` 并写一行注释说明意图。动效要在 `prefers-reduced-motion` 下关闭。不用 `!important`。

## 大屏

- 电视账号（`ScreenPage`）和主持人的“演示模式”都渲染 `LiveShow` → `TvPresentation`。画面内容只在这两个组件里改，不要给演示模式另拼一套。
- 侧栏顺序：倒计时、歌曲卡、（祝福）、加入码。照片画面只放一个二维码；需要第二个时放“音乐”画面。
- 访客 Wi-Fi 图由 `useSlideshow` 的 `wifi` 轮次占照片格，不放侧栏（横版图在侧栏里字太小）。
- 加入类二维码用 `QrCodeCard` 并传 `openLabel`（主色框）；Spotify Jam 不传（绿框，大屏上自动隐藏按钮和链接）。
- 滚动祝福只在画面一栏内，不压侧栏。

## 测试

版式回归写在 `tests/e2e/`，参考 `layoutQuality.spec.ts`、`musicLayout.spec.ts`、`gameTable.spec.ts`。测“看得见的结果”，不只断言类名存在。

```ts
// 子元素没有伸出所在卡片
const spills = await page.locator(".thing-row").evaluateAll((rows) =>
  rows.filter((row) => {
    const card = row.closest(".party-card")!.getBoundingClientRect();
    return row.getBoundingClientRect().right > card.right + 1;
  }).length
);
expect(spills).toBe(0);

// 关键内容在首屏内
const box = (await page.locator(".thing-primary").boundingBox())!;
expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);

// 无障碍
expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
```

假账号、房间、对局用 `app.party`（`openAs`、`openRoom`、`call`）；要假的 Spotify / 歌词用 `test.use({ partyOptions: { config, deps } })`。两个项目（桌面、手机）都会跑，只适用一边的用 `test.skip(isMobile, "…")`。
