import { useEffect, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch, apiSend } from "@app/apiClient";
import { PartyIcon } from "@core/ui/icons";

interface ScreenAccount {
  userId: string | null;
  users: Array<{ id: string; displayName: string; username: string }>;
}

/** The host names the one account that turns a television into the party screen. */
export function ScreenAccountPanel({ locale }: { locale: SupportedLocale }) {
  const [account, setAccount] = useState<ScreenAccount | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const t = (key: string) => defaultLocalizer.t(locale, key);

  useEffect(() => {
    void apiFetch<ScreenAccount>("/api/screen/account").then((res) => {
      if (res.ok) setAccount(res.data);
      else setMessage({ error: true, text: errorText(locale, res.error) });
    });
  }, [locale]);

  const choose = async (userId: string | null) => {
    setMessage(null);
    const res = await apiSend<ScreenAccount>("/api/screen/account", "PUT", { userId });
    if (res.ok) {
      setAccount(res.data);
      setMessage({ error: false, text: defaultLocalizer.t(locale, "access.tvPanelSaved") });
    } else {
      setMessage({ error: true, text: errorText(locale, res.error) });
    }
  };

  return (
    <div className="party-container">
      <section className="party-card">
        <h2 className="party-h2"><PartyIcon name="monitor" size={20} /> {t("screen.accountTitle")}</h2>
        <p className="party-muted">{t("screen.accountHint")}</p>
        {message ? (
          <p
            className={`party-banner party-banner--${message.error ? "error" : "success"}`}
            role={message.error ? "alert" : "status"}
          >
            {message.text}
          </p>
        ) : null}
        <label className="party-field">
          <span className="party-label">{t("screen.accountLabel")}</span>
          <select
            className="party-input"
            disabled={account === null}
            value={account?.userId ?? ""}
            onChange={(e) => void choose(e.target.value || null)}
          >
            <option value="">{t("screen.accountNone")}</option>
            {account?.users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.displayName} ({user.username})
              </option>
            ))}
          </select>
        </label>
      </section>
    </div>
  );
}
