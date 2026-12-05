import { useEffect, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch } from "@app/apiClient";
import { PartyIcon } from "@core/ui/icons";

interface TvUser {
  id: string;
  displayName: string;
  username: string;
  allowed: boolean;
}

/** The host names the guests who may run the living-room screen next to the hosts. */
export function TvAccessPanel({ locale }: { locale: SupportedLocale }) {
  const [users, setUsers] = useState<TvUser[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  useEffect(() => {
    void apiFetch<{ users: TvUser[] }>("/api/access/tv-users").then((res) => {
      if (!res.ok) return setError(errorText(locale, res.error));
      setUsers(res.data.users);
      setPicked(new Set(res.data.users.filter((u) => u.allowed).map((u) => u.id)));
    });
  }, [locale]);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError(null);
    const res = await apiFetch<{ users: TvUser[] }>("/api/access/tv-users", {
      method: "PUT",
      body: JSON.stringify({ userIds: [...picked] }),
    });
    setSaving(false);
    if (!res.ok) return setError(errorText(locale, res.error));
    setUsers(res.data.users);
    setSaved(true);
  };

  return (
    <div className="party-container">
      <section className="party-card">
        <h2 className="party-h2"><PartyIcon name="tv" size={20} /> {t("access.tvPanelTitle")}</h2>
        <p className="party-muted">{t("access.tvPanelHint")}</p>
        {error ? (
          <p className="party-banner party-banner--error" role="alert">
            {error}
          </p>
        ) : null}
        {users === null ? (
          <p role="status">{t("common.loading")}</p>
        ) : users.length === 0 ? (
          <p className="party-muted">{t("access.tvPanelEmpty")}</p>
        ) : (
          <fieldset className="party-fieldset">
            <legend className="party-legend">{t("access.tvPanelLegend")}</legend>
            <ul className="party-list">
              {users.map((u) => (
                <li key={u.id} className="party-list__item">
                  <label className="party-row">
                    <input
                      type="checkbox"
                      checked={picked.has(u.id)}
                      onChange={(e) => {
                        setSaved(false);
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(u.id);
                          else next.delete(u.id);
                          return next;
                        });
                      }}
                    />
                    <span>
                      <strong>{u.displayName}</strong> <span className="party-muted">{u.username}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {saved ? (
          <p className="party-banner party-banner--success" role="status">
            {t("access.tvPanelSaved")}
          </p>
        ) : null}
        <div className="party-row">
          <button type="button" className="party-btn party-btn--primary" disabled={saving || users === null} onClick={() => void save()}>
            {t("access.tvPanelSave")}
          </button>
        </div>
      </section>
    </div>
  );
}
