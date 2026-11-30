import { useState, type FormEvent } from "react";
import type {
  PublicSetupStatus,
  RoomCreationPolicy,
  SupportedLocale,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { apiFetch } from "@app/apiClient";

interface SetupWizardPageProps {
  locale: SupportedLocale;
  mode: "initial" | "settings";
  currentStatus: PublicSetupStatus;
  onUpdated: (next: PublicSetupStatus) => void;
  demoMode?: boolean | undefined;
}

export function SetupWizardPage({
  locale,
  mode,
  currentStatus,
  onUpdated,
  demoMode = false,
}: SetupWizardPageProps) {
  const [firstUserOnlyAdmin, setFirstUserOnlyAdmin] = useState(
    currentStatus.firstUserOnlyAdmin
  );
  const [roomCreationPolicy, setRoomCreationPolicy] = useState<RoomCreationPolicy>(
    currentStatus.roomCreationPolicy
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    setErrorMsg(null);

    if (demoMode) {
      setSaving(false);
      setSavedBanner(true);
      onUpdated({
        ...currentStatus,
        setupCompleted: true,
        firstUserOnlyAdmin,
        roomCreationPolicy,
        hasAnyUser: true,
        updatedAt: new Date().toISOString(),
      });
      return;
    }

    const endpoint = mode === "initial" ? "/api/setup/complete" : "/api/setup/settings";
    const method = mode === "initial" ? "POST" : "PATCH";

    const res = await apiFetch<PublicSetupStatus>(endpoint, {
      method,
      body: JSON.stringify({
        firstUserOnlyAdmin,
        roomCreationPolicy,
      }),
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }

    setSavedBanner(true);
    onUpdated(res.data);
  };

  return (
    <div className="party-container">
      <section className="party-card party-card--highlight">
        <h1 className="party-h1">
          {mode === "initial"
            ? defaultLocalizer.t(locale, "setup.title")
            : defaultLocalizer.t(locale, "setup.settingsTitle")}
        </h1>
        <p className="party-muted">{defaultLocalizer.t(locale, "setup.subtitle")}</p>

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

        <form className="party-container" onSubmit={(e) => void handleSubmit(e)}>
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
