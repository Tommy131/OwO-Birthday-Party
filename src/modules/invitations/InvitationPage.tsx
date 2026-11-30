import { useCallback, useEffect, useState, type FormEvent } from "react";
import { sanitizeRichHtml } from "@domain/sanitizeRichHtml";
import type {
  PublicInvitation,
  RsvpRecord,
  RsvpStatus,
  SupportedLocale,
  UserProfile,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { apiFetch } from "@app/apiClient";
import { OsmLocationPreview } from "@modules/invitations/OsmLocationPicker";

interface InvitationPageProps {
  code: string;
  locale: SupportedLocale;
  user: UserProfile | null;
  onStartSsoLogin: (inviteCode: string) => void;
  demoInvitation?: PublicInvitation | undefined;
  demoMyRsvp?: RsvpRecord | null | undefined;
  onDemoSubmitRsvp?: ((input: {
    status: RsvpStatus;
    preferredLocale: SupportedLocale;
    dietaryNote: string;
    wishMessage: string;
  }) => void) | undefined;
}

export function InvitationPage({
  code,
  locale,
  user,
  onStartSsoLogin,
  demoInvitation,
  demoMyRsvp,
  onDemoSubmitRsvp,
}: InvitationPageProps) {
  const isDemo = Boolean(demoInvitation);
  const [loading, setLoading] = useState(!isDemo);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [view, setView] = useState<PublicInvitation | null>(demoInvitation ?? null);
  const [status, setStatus] = useState<RsvpStatus>(demoMyRsvp?.status ?? "attending");
  const [dietaryNote, setDietaryNote] = useState(demoMyRsvp?.dietaryNote ?? "");
  const [wishMessage, setWishMessage] = useState(demoMyRsvp?.wishMessage ?? "");
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const loadInvitation = useCallback(async () => {
    if (isDemo) {
      setView(demoInvitation ?? null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const res = await apiFetch<{ view: PublicInvitation; myRsvp: RsvpRecord | null }>(
      `/api/invitations/${encodeURIComponent(code)}`
    );
    if (!res.ok) {
      setErrorMsg(res.error.message);
      setView(null);
      setLoading(false);
      return;
    }
    setView(res.data.view);
    if (res.data.myRsvp) {
      setStatus(res.data.myRsvp.status);
      setDietaryNote(res.data.myRsvp.dietaryNote);
      setWishMessage(res.data.myRsvp.wishMessage);
    }
    setLoading(false);
  }, [code, isDemo, demoInvitation]);

  useEffect(() => {
    void loadInvitation();
  }, [loadInvitation]);

  const handleRsvpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess(false);
    setErrorMsg(null);

    if (isDemo && onDemoSubmitRsvp) {
      onDemoSubmitRsvp({
        status,
        preferredLocale: locale,
        dietaryNote,
        wishMessage,
      });
      setSaving(false);
      setSaveSuccess(true);
      return;
    }

    const res = await apiFetch<{ rsvp: RsvpRecord }>(
      `/api/invitations/${encodeURIComponent(code)}/rsvp`,
      {
        method: "POST",
        body: JSON.stringify({
          status,
          preferredLocale: locale,
          dietaryNote,
          wishMessage,
        }),
      }
    );
    setSaving(false);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    setSaveSuccess(true);
    await loadInvitation();
  };

  if (loading) {
    return (
      <section className="party-card" aria-busy="true">
        <p role="status">{defaultLocalizer.t(locale, "common.loading")}</p>
      </section>
    );
  }

  if (!view) {
    return (
      <section className="party-card">
        <h1 className="party-h1">{defaultLocalizer.t(locale, "invite.pageTitle")}</h1>
        <p className="party-banner party-banner--error" role="alert">
          {errorMsg ?? defaultLocalizer.t(locale, "invite.notFound")}
        </p>
        <div className="party-row">
          <button type="button" className="party-btn" onClick={() => void loadInvitation()}>
            {defaultLocalizer.t(locale, "common.retry")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="party-container">
      <section className="party-card party-card--highlight">
        <span className="party-badge party-mono">{view.code}</span>
        <h1 className="party-h1">{defaultLocalizer.pick(view.eventTitle, locale)}</h1>
        <p className="party-muted">{defaultLocalizer.pick(view.welcomeMessage, locale)}</p>

        {view.customNoteHtml ? (
          <div
            className="rich-note-rendered party-banner"
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(view.customNoteHtml) }}
          />
        ) : null}

        <div className="party-grid">
          <div className="party-banner">
            <div className="party-label">{defaultLocalizer.t(locale, "invite.when")}</div>
            <div className="party-mono">{new Date(view.eventTimeUtc).toLocaleString()}</div>
          </div>
          <div className="party-banner">
            <div className="party-label">{defaultLocalizer.t(locale, "invite.where")}</div>
            <div>{view.location}</div>
            {view.locationDisplayName && view.locationDisplayName !== view.location ? (
              <p className="party-muted">{view.locationDisplayName}</p>
            ) : null}
          </div>
        </div>

        {view.locationLat !== null && view.locationLng !== null ? (
          <OsmLocationPreview
            lat={view.locationLat}
            lng={view.locationLng}
            label={view.location}
            locale={locale}
          />
        ) : null}

        <p className="party-muted" role="status">
          {defaultLocalizer.t(locale, "invite.summary", view.rsvpSummary)}
        </p>
      </section>

      {!user ? (
        <section className="party-card">
          <h2 className="party-h2">{defaultLocalizer.t(locale, "invite.rsvpTitle")}</h2>
          <p className="party-banner">{defaultLocalizer.t(locale, "invite.registerPrompt")}</p>
          <div className="party-row">
            <button
              type="button"
              className="party-btn party-btn--primary"
              onClick={() => onStartSsoLogin(view.code)}
            >
              {defaultLocalizer.t(locale, "auth.signInSso")}
            </button>
          </div>
        </section>
      ) : (
        <section className="party-card">
          <h2 className="party-h2">{defaultLocalizer.t(locale, "invite.rsvpTitle")}</h2>
          {errorMsg ? (
            <p className="party-banner party-banner--error" role="alert">
              {errorMsg}
            </p>
          ) : null}
          {saveSuccess ? (
            <p className="party-banner party-banner--success" role="status">
              {defaultLocalizer.t(locale, "invite.rsvpSaved")}
            </p>
          ) : null}

          <form className="party-container" onSubmit={(e) => void handleRsvpSubmit(e)}>
            <div className="party-field">
              <label htmlFor="rsvp-status" className="party-label">
                {defaultLocalizer.t(locale, "invite.rsvpTitle")}
              </label>
              <select
                id="rsvp-status"
                className="party-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as RsvpStatus)}
              >
                <option value="attending">
                  {defaultLocalizer.t(locale, "invite.statusAttending")}
                </option>
                <option value="maybe">
                  {defaultLocalizer.t(locale, "invite.statusMaybe")}
                </option>
                <option value="declined">
                  {defaultLocalizer.t(locale, "invite.statusDeclined")}
                </option>
              </select>
            </div>

            <div className="party-field">
              <label htmlFor="rsvp-dietary" className="party-label">
                {defaultLocalizer.t(locale, "invite.dietaryLabel")}
              </label>
              <input
                id="rsvp-dietary"
                type="text"
                className="party-input"
                maxLength={300}
                value={dietaryNote}
                onChange={(e) => setDietaryNote(e.target.value)}
              />
            </div>

            <div className="party-field">
              <label htmlFor="rsvp-wish" className="party-label">
                {defaultLocalizer.t(locale, "invite.wishLabel")}
              </label>
              <textarea
                id="rsvp-wish"
                className="party-textarea"
                maxLength={600}
                value={wishMessage}
                onChange={(e) => setWishMessage(e.target.value)}
              />
            </div>

            <div className="party-row">
              <button type="submit" className="party-btn party-btn--primary" disabled={saving}>
                {saving
                  ? defaultLocalizer.t(locale, "common.loading")
                  : defaultLocalizer.t(locale, "invite.submitRsvp")}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
