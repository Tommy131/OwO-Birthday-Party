import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { formatDateTime } from "@core/i18n/formatDate";
import type { ApiErrorBody } from "@app/apiClient";
import type { CakeTime } from "./useCakeTime";
import { PartyIcon } from "@core/ui/icons";

const QUICK_MINUTES = [5, 15, 30, 60];

/** Host controls: pick the moment, or start a countdown of a few minutes right now. */
export function CakeTimeEditor({ locale, cake }: { locale: SupportedLocale; cake: CakeTime }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const apply = (next: string | null) => void cake.set(next).then(setError);
  const inMinutes = (minutes: number) =>
    apply(new Date(Date.now() + minutes * 60_000).toISOString());

  const submit = (evt: FormEvent) => {
    evt.preventDefault();
    if (value) apply(new Date(value).toISOString());
  };

  return (
    <div className="cake-editor">
      <p className="party-muted" role="status">
        {cake.cakeTimeUtc
          ? t("countdown.cakeSetFor", { time: formatDateTime(locale, cake.cakeTimeUtc) })
          : t("tv.countdownUnset")}
      </p>
      <div className="party-row" role="group" aria-label={t("countdown.quickLabel")}>
        {QUICK_MINUTES.map((minutes) => (
          <button
            key={minutes}
            type="button"
            className="party-chip"
            onClick={() => inMinutes(minutes)}
          >
            {t("countdown.inMinutes", { minutes })}
          </button>
        ))}
        <button type="button" className="party-chip" onClick={() => inMinutes(0)}>
          <PartyIcon name="cake" size={16} /> {t("tv.celebrateNow")}
        </button>
        {cake.cakeTimeUtc ? (
          <button type="button" className="party-chip" onClick={() => apply(null)}>
            {t("countdown.clear")}
          </button>
        ) : null}
      </div>
      <form className="party-row" onSubmit={submit}>
        <input
          type="datetime-local"
          className="party-input cake-editor__input"
          aria-label={t("tv.setCountdown")}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="submit" className="party-btn party-btn--primary" disabled={!value}>
          {t("tv.setCountdown")}
        </button>
      </form>
      {error ? (
        <p className="party-banner party-banner--error" role="alert">
          {errorText(locale, error)}
        </p>
      ) : null}
    </div>
  );
}
