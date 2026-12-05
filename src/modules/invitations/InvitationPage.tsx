import { useCallback, useEffect, useState, type FormEvent } from "react";
import { sanitizeRichHtml } from "@domain/sanitizeRichHtml";
import type {
  PublicInvitation,
  RsvpRecord,
  RsvpParticipation,
  RsvpStatus,
  SupportedLocale,
  UserProfile,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { formatDateTime } from "@core/i18n/formatDate";
import { apiFetch } from "@app/apiClient";
import { useCakeTime } from "@modules/countdown/useCakeTime";
import { OsmLocationPreview } from "@modules/invitations/OsmLocationPicker";
import { EnvelopeIntro, hasOpenedLetter, prefersReducedMotion } from "./EnvelopeIntro";
import { PartyCountdownCard } from "./PartyCountdownCard";
import { PARTY_EFFECTS_MS, PartyEffects } from "./PartyEffects";
import "./invitation.css";
import { PartyIcon } from "@core/ui/icons";

interface InvitationPageProps {
  code: string;
  locale: SupportedLocale;
  user: UserProfile | null;
  onStartSsoLogin: (inviteCode: string) => void;
  onEnterParty: () => void;
}

const CHOICES: ReadonlyArray<{ status: RsvpStatus; icon: string; key: string }> = [
  { status: "attending", icon: "🥳", key: "invite.statusAttending" },
  { status: "maybe", icon: "🤔", key: "invite.statusMaybe" },
  { status: "declined", icon: "😢", key: "invite.statusDeclined" },
];

const PARTICIPATION_CHOICES: ReadonlyArray<{
  value: RsvpParticipation;
  icon: string;
  key: string;
}> = [
  { value: "dinner", icon: "🍽️", key: "invite.participationDinner" },
  { value: "games_only", icon: "🎲", key: "invite.participationGames" },
];

export function InvitationPage({
  code,
  locale,
  user,
  onStartSsoLogin,
  onEnterParty,
}: InvitationPageProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [view, setView] = useState<PublicInvitation | null>(null);
  const [savedStatus, setSavedStatus] = useState<RsvpStatus | null>(null);
  const [status, setStatus] = useState<RsvpStatus>("attending");
  const [participation, setParticipation] = useState<RsvpParticipation>("dinner");
  const [dietaryNote, setDietaryNote] = useState("");
  const [wishMessage, setWishMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [justAccepted, setJustAccepted] = useState(false);
  const [letterOpen, setLetterOpen] = useState(
    () => !prefersReducedMotion() && !hasOpenedLetter(code)
  );
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const userId = user?.id ?? null;

  const loadInvitation = useCallback(async () => {
    setErrorMsg(null);
    const res = await apiFetch<{ view: PublicInvitation; myRsvp: RsvpRecord | null }>(
      `/api/invitations/${encodeURIComponent(code)}?lang=${encodeURIComponent(locale)}`
    );
    if (!res.ok) {
      setErrorMsg(errorText(locale, res.error));
      setView(null);
      setLoading(false);
      return;
    }
    setView(res.data.view);
    if (res.data.myRsvp) {
      setSavedStatus(res.data.myRsvp.status);
      setStatus(res.data.myRsvp.status);
      setParticipation(res.data.myRsvp.participation);
      setDietaryNote(res.data.myRsvp.dietaryNote);
      setWishMessage(res.data.myRsvp.wishMessage);
    }
    setLoading(false);
    // The address depends on who is signed in, so reload when that changes.
  }, [code, locale, userId]);

  useEffect(() => {
    void loadInvitation();
  }, [loadInvitation]);

  // The address appears by itself when the party day begins.
  const unlockAt = view?.addressAccess === "wait" ? Date.parse(view.addressUnlockAt) : null;
  useEffect(() => {
    if (unlockAt === null) return;
    // Timers cannot be longer than about 24 days; check again at that point.
    const delay = Math.min(Math.max(unlockAt - Date.now(), 0) + 1000, 2 ** 31 - 1);
    const id = window.setTimeout(() => void loadInvitation(), delay);
    return () => window.clearTimeout(id);
  }, [unlockAt, loadInvitation]);

  const closeLetter = useCallback(() => setLetterOpen(false), []);

  // Balloons and streamers start as the letter slides out and keep going into the page.
  const [celebration, setCelebration] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const startCelebration = useCallback(() => {
    setCelebration((n) => n + 1);
    setCelebrating(true);
  }, []);
  useEffect(() => {
    if (!celebrating) return;
    const id = window.setTimeout(() => setCelebrating(false), PARTY_EFFECTS_MS);
    return () => window.clearTimeout(id);
  }, [celebrating, celebration]);

  const handleRsvpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess(false);
    setErrorMsg(null);
    const res = await apiFetch<{ rsvp: RsvpRecord }>(
      `/api/invitations/${encodeURIComponent(code)}/rsvp`,
      {
        method: "POST",
        body: JSON.stringify({
          status,
          participation,
          preferredLocale: locale,
          dietaryNote,
          wishMessage,
        }),
      }
    );
    setSaving(false);
    if (!res.ok) {
      setErrorMsg(errorText(locale, res.error));
      return;
    }
    setSaveSuccess(true);
    const accepted = status === "attending" && savedStatus !== "attending";
    setJustAccepted(accepted);
    setSavedStatus(status);
    await loadInvitation();
    if (accepted) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }
  };

  if (loading) {
    return (
      <section className="party-card" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </section>
    );
  }

  if (!view) {
    return (
      <section className="party-card">
        <h1 className="party-h1">{t("invite.pageTitle")}</h1>
        <p className="party-banner party-banner--error" role="alert">
          {errorMsg ?? t("invite.notFound")}
        </p>
        <div className="party-row">
          <button type="button" className="party-btn" onClick={() => void loadInvitation()}>
            {t("common.retry")}
          </button>
        </div>
      </section>
    );
  }

  const title = defaultLocalizer.pick(view.eventTitle, locale);
  const note = sanitizeRichHtml(view.customNoteHtml);
  const noteText = note.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const when = formatDateTime(locale, view.eventTimeUtc);
  const { address } = view;
  const lockedNote =
    view.addressAccess === "wait"
      ? t("invite.addressUnlocksAt", { when: formatDateTime(locale, view.addressUnlockAt) })
      : view.addressAccess === "confirm"
        ? t("invite.addressNeedsRsvp")
        : t("invite.addressLocked");

  return (
    <div className="party-container invite">
      {letterOpen ? (
        <EnvelopeIntro
          locale={locale}
          code={view.code}
          title={title}
          message={noteText}
          when={when}
          city={view.locationCity}
          onDone={closeLetter}
          onCelebrate={startCelebration}
        />
      ) : null}
      {celebrating ? <PartyEffects key={celebration} /> : null}

      {user && savedStatus === "attending" && !letterOpen ? (
        <AcceptedCountdown
          locale={locale}
          eventTimeUtc={view.eventTimeUtc}
          justAccepted={justAccepted}
          onEnterParty={onEnterParty}
        />
      ) : null}

      <article className={`invite-sheet ${letterOpen ? "" : "invite-sheet--enter"}`}>
        <header className="invite-sheet__header">
          <span className="invite-sheet__eyebrow">{t("invite.pageTitle")}</span>
          <h1 className="invite-sheet__title">{title}</h1>
        </header>

        <div className="invite-facts">
          <div className="invite-fact">
            <span className="invite-fact__icon" aria-hidden="true">
              <PartyIcon name="calendar" size={24} />
            </span>
            <div>
              <h2 className="invite-fact__label">{t("invite.when")}</h2>
              <p className="invite-fact__value">{when}</p>
            </div>
          </div>
          <div className="invite-fact">
            <span className="invite-fact__icon" aria-hidden="true">
              <PartyIcon name="pin" size={24} />
            </span>
            <div>
              <h2 className="invite-fact__label">{t("invite.where")}</h2>
              {address ? (
                <>
                  <p className="invite-fact__value">{address.location}</p>
                </>
              ) : (
                <>
                  <p className="invite-fact__value">
                    {view.locationCity || t("invite.cityUnknown")}
                  </p>
                  <p className="invite-fact__note"><PartyIcon name="lock" size={14} /> {lockedNote}</p>
                </>
              )}
            </div>
          </div>
        </div>

        {address && address.lat !== null && address.lng !== null ? (
          <OsmLocationPreview
            lat={address.lat}
            lng={address.lng}
            label={address.location}
            locale={locale}
          />
        ) : null}

        {note ? (
          <div
            className="rich-note-rendered invite-sheet__note"
            dangerouslySetInnerHTML={{ __html: note }}
          />
        ) : null}

        <p className="invite-sheet__summary" role="status">
          {t("invite.summary", view.rsvpSummary)}
        </p>

        <section className="invite-rsvp" aria-labelledby="invite-rsvp-title">
          <h2 id="invite-rsvp-title" className="party-h2">
            {t("invite.rsvpTitle")}
          </h2>
          {!user ? (
            <>
              <p className="party-banner">{t("invite.registerPrompt")}</p>
              <button
                type="button"
                className="party-btn party-btn--primary invite-rsvp__main"
                onClick={() => onStartSsoLogin(view.code)}
              >
                {t("auth.signInSso")}
              </button>
            </>
          ) : (
            <form className="invite-rsvp__form" onSubmit={(e) => void handleRsvpSubmit(e)}>
              <fieldset className="invite-choices">
                <legend className="party-visually-hidden">{t("invite.rsvpTitle")}</legend>
                {CHOICES.map((choice) => (
                  <label
                    key={choice.status}
                    className={`invite-choice ${
                      status === choice.status ? "invite-choice--active" : ""
                    }`}
                  >
                    <input
                      type="radio"
                      name="rsvp-status"
                      className="party-visually-hidden"
                      value={choice.status}
                      checked={status === choice.status}
                      onChange={() => setStatus(choice.status)}
                    />
                    <span className="invite-choice__icon" aria-hidden="true">
                      {choice.icon}
                    </span>
                    <span>{t(choice.key)}</span>
                  </label>
                ))}
              </fieldset>

              {status === "attending" ? (
                <fieldset className="invite-choices">
                  <legend className="party-label">{t("invite.participationLabel")}</legend>
                  {PARTICIPATION_CHOICES.map((choice) => (
                    <label
                      key={choice.value}
                      className={`invite-choice ${
                        participation === choice.value ? "invite-choice--active" : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="rsvp-participation"
                        className="party-visually-hidden"
                        value={choice.value}
                        checked={participation === choice.value}
                        onChange={() => setParticipation(choice.value)}
                      />
                      <span className="invite-choice__icon" aria-hidden="true">
                        {choice.icon}
                      </span>
                      <span>{t(choice.key)}</span>
                    </label>
                  ))}
                </fieldset>
              ) : null}

              <div className="party-field">
                <label htmlFor="rsvp-dietary" className="party-label">
                  {t("invite.dietaryLabel")}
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
                  {t("invite.wishLabel")}
                </label>
                <textarea
                  id="rsvp-wish"
                  className="party-textarea"
                  maxLength={600}
                  value={wishMessage}
                  onChange={(e) => setWishMessage(e.target.value)}
                />
              </div>

              {errorMsg ? (
                <p className="party-banner party-banner--error" role="alert">
                  {errorMsg}
                </p>
              ) : null}
              {saveSuccess ? (
                <p className="party-banner party-banner--success" role="status">
                  {t("invite.rsvpSaved")}
                </p>
              ) : null}

              <button
                type="submit"
                className="party-btn party-btn--primary invite-rsvp__main"
                disabled={saving}
              >
                {saving ? t("common.loading") : t("invite.submitRsvp")}
              </button>
              {savedStatus ? (
                <button type="button" className="party-btn" onClick={onEnterParty}>
                  {t("countdown.enterParty")}
                </button>
              ) : null}
            </form>
          )}
        </section>

        {!letterOpen && !prefersReducedMotion() ? (
          <button
            type="button"
            className="party-chip invite-sheet__replay"
            onClick={() => setLetterOpen(true)}
          >
            <PartyIcon name="mail" /> {t("invite.replayLetter")}
          </button>
        ) : null}
      </article>
    </div>
  );
}

/** Separate so the cake time is only requested for a signed-in guest who accepted. */
function AcceptedCountdown(props: {
  locale: SupportedLocale;
  eventTimeUtc: string;
  justAccepted: boolean;
  onEnterParty: () => void;
}) {
  const { cakeTimeUtc } = useCakeTime();
  return <PartyCountdownCard {...props} cakeTimeUtc={cakeTimeUtc} />;
}
