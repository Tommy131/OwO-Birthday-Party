import { useState, type FormEvent } from "react";
import type {
  GameControlPolicy,
  PublicSetupStatus,
  RoomCreationPolicy,
  SupportedLocale,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch } from "@app/apiClient";
import { PageHeader } from "@core/ui/PageHeader";

interface SetupWizardPageProps {
  locale: SupportedLocale;
  mode: "initial" | "settings";
  currentStatus: PublicSetupStatus;
  onUpdated: (next: PublicSetupStatus) => void;
}

export function SetupWizardPage({
  locale,
  mode,
  currentStatus,
  onUpdated,
}: SetupWizardPageProps) {
  const [firstUserOnlyAdmin, setFirstUserOnlyAdmin] = useState(
    currentStatus.firstUserOnlyAdmin
  );
  const [roomCreationPolicy, setRoomCreationPolicy] = useState<RoomCreationPolicy>(
    currentStatus.roomCreationPolicy
  );
  const [gameControlPolicy, setGameControlPolicy] = useState<GameControlPolicy>(
    currentStatus.gameControlPolicy
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    setErrorMsg(null);

    const endpoint = mode === "initial" ? "/api/setup/complete" : "/api/setup/settings";
    const method = mode === "initial" ? "POST" : "PATCH";

    const res = await apiFetch<PublicSetupStatus>(endpoint, {
      method,
      body: JSON.stringify({
        firstUserOnlyAdmin,
        roomCreationPolicy,
        gameControlPolicy,
      }),
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(errorText(locale, res.error));
      return;
    }

    setSavedBanner(true);
    onUpdated(res.data);
  };

  return (
    <div className="party-container">
      {mode === "initial" ? (
        <PageHeader
          title={defaultLocalizer.t(locale, "setup.title")}
          subtitle={defaultLocalizer.t(locale, "setup.subtitle")}
        />
      ) : null}

      <section className="party-card">
        {mode === "settings" ? (
          <h2 className="party-h2">{defaultLocalizer.t(locale, "setup.settingsTitle")}</h2>
        ) : null}
        {errorMsg ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorMsg}
          </p>
        ) : null}
        {savedBanner ? (
          <p className="party-banner party-banner--success" role="status">
            {defaultLocalizer.t(locale, "setup.saved")}
          </p>
        ) : null}

        <form className="party-form" onSubmit={(e) => void handleSubmit(e)}>
          <fieldset className="party-fieldset">
            <legend className="party-legend">
              {defaultLocalizer.t(locale, "setup.adminQuestion")}
            </legend>

            <label className="party-radio-card">
              <input
                type="radio"
                name="firstUserOnlyAdmin"
                checked={firstUserOnlyAdmin}
                onChange={() => setFirstUserOnlyAdmin(true)}
              />
              <span>{defaultLocalizer.t(locale, "setup.adminFirstOnly")}</span>
            </label>

            <label className="party-radio-card">
              <input
                type="radio"
                name="firstUserOnlyAdmin"
                checked={!firstUserOnlyAdmin}
                onChange={() => setFirstUserOnlyAdmin(false)}
              />
              <span>{defaultLocalizer.t(locale, "setup.adminWhitelist")}</span>
            </label>
          </fieldset>

          <fieldset className="party-fieldset">
            <legend className="party-legend">
              {defaultLocalizer.t(locale, "setup.roomQuestion")}
            </legend>

            <label className="party-radio-card">
              <input
                type="radio"
                name="roomCreationPolicy"
                checked={roomCreationPolicy === "admin_only"}
                onChange={() => setRoomCreationPolicy("admin_only")}
              />
              <span>{defaultLocalizer.t(locale, "setup.roomAdminOnly")}</span>
            </label>

            <label className="party-radio-card">
              <input
                type="radio"
                name="roomCreationPolicy"
                checked={roomCreationPolicy === "all_members"}
                onChange={() => setRoomCreationPolicy("all_members")}
              />
              <span>{defaultLocalizer.t(locale, "setup.roomAllMembers")}</span>
            </label>
          </fieldset>

          <fieldset className="party-fieldset">
            <legend className="party-legend">
              {defaultLocalizer.t(locale, "setup.gameQuestion")}
            </legend>

            {(["admin_only", "all_members"] as const).map((policy) => (
              <label key={policy} className="party-radio-card">
                <input
                  type="radio"
                  name="gameControlPolicy"
                  checked={gameControlPolicy === policy}
                  onChange={() => setGameControlPolicy(policy)}
                />
                <span>
                  {defaultLocalizer.t(
                    locale,
                    policy === "admin_only" ? "setup.gameAdminOnly" : "setup.gameAllMembers"
                  )}
                </span>
              </label>
            ))}
          </fieldset>

          <div className="party-row">
            <button type="submit" className="party-btn party-btn--primary" disabled={saving}>
              {saving
                ? defaultLocalizer.t(locale, "common.loading")
                : mode === "initial"
                  ? defaultLocalizer.t(locale, "setup.completeBtn")
                  : defaultLocalizer.t(locale, "setup.updateBtn")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
