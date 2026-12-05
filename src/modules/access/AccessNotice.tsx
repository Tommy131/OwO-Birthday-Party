import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { formatDateTime } from "@core/i18n/formatDate";
import type { AccessInfo } from "@app/useAccess";
import { PartyIcon } from "@core/ui/icons";

/** Shown instead of a page the user may not use (yet). */
export function AccessNotice({
  locale,
  kind,
  access,
  onBack,
}: {
  locale: SupportedLocale;
  kind: "partyClosed" | "tvForbidden";
  access: AccessInfo | null;
  onBack: () => void;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const hours =
    kind === "partyClosed" && access?.opensAt && access.closesAt
      ? t("access.closedUntil", {
          opens: formatDateTime(locale, access.opensAt),
          closes: formatDateTime(locale, access.closesAt),
        })
      : kind === "partyClosed"
        ? t("access.closedOver")
        : null;

  return (
    <div className="party-container">
      <section className="party-card party-card--highlight">
        <h1 className="party-h1"><PartyIcon name="lock" size={22} /> {t(kind === "partyClosed" ? "access.closedTitle" : "access.tvTitle")}</h1>
        <p className="party-banner" role="status">
          {t(kind === "partyClosed" ? "access.closedHint" : "access.tvHint")}
        </p>
        {hours ? <p className="party-muted">{hours}</p> : null}
        <div className="party-row">
          <button type="button" className="party-btn" onClick={onBack}>
            {t("access.back")}
          </button>
        </div>
      </section>
    </div>
  );
}
