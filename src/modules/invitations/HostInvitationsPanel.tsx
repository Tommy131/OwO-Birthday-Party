import { useCallback, useEffect, useState, type FormEvent } from "react";
import { sanitizeRichHtml } from "@domain/sanitizeRichHtml";
import type {
  HostInvitationItem,
  LocalizedTextMap,
  RsvpStatus,
  SupportedLocale,
} from "@domain/types";
import { defaultLocalizer, SUPPORTED_LOCALES } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { formatDateTime } from "@core/i18n/formatDate";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { RichTextEditor } from "@core/ui/RichTextEditor";
import { apiFetch } from "@app/apiClient";
import { CakeTimeEditor } from "@modules/countdown/CakeTimeEditor";
import { useCakeTime } from "@modules/countdown/useCakeTime";
import "./invitation.css";
import {
  OsmLocationPicker,
  type SelectedLocationValue,
} from "@modules/invitations/OsmLocationPicker";
import { PartyIcon } from "@core/ui/icons";
import { PageHeader } from "@core/ui/PageHeader";

interface HostInvitationsPanelProps {
  locale: SupportedLocale;
}

const STATUS_KEYS: Record<RsvpStatus, string> = {
  attending: "invite.statusAttending",
  maybe: "invite.statusMaybe",
  declined: "invite.statusDeclined",
};

/** The suggested wording in each language; the host may change any of it. */
const defaultTexts = (key: string): LocalizedTextMap =>
  Object.fromEntries(
    SUPPORTED_LOCALES.map(({ code }) => [code, defaultLocalizer.t(code, key)])
  ) as LocalizedTextMap;

export function HostInvitationsPanel({ locale }: HostInvitationsPanelProps) {
  const [items, setItems] = useState<HostInvitationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocationValue>({
    location: "",
    city: "",
    autoLocation: null,
    autoCity: null,
    lat: null,
    lng: null,
    displayName: null,
  });
  const [eventTimeLocal, setEventTimeLocal] = useState("");
  const [titles, setTitles] = useState(() => defaultTexts("hostInvite.defaultTitle"));
  const [textLocale, setTextLocale] = useState<SupportedLocale>(locale);
  const [customNoteHtml, setCustomNoteHtml] = useState("");
  const [copied, setCopied] = useState<{ code: string; ok: boolean } | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<HostInvitationItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const cake = useCakeTime();
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const loadList = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await apiFetch<{ items: HostInvitationItem[] }>("/api/invitations");
    if (!res.ok) {
      setErrorMsg(errorText(locale, res.error));
      setLoading(false);
      return;
    }
    setItems(res.data.items);
    setLoading(false);
  }, [locale]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const textsComplete = SUPPORTED_LOCALES.every(
    ({ code }) => titles[code].trim()
  );

  const handleRequestCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedLocation.location.trim() || !selectedLocation.city.trim() || !eventTimeLocal) {
      return;
    }
    if (!textsComplete) {
      setErrorMsg(t("hostInvite.textsIncomplete"));
      return;
    }
    setErrorMsg(null);
    setConfirmCreateOpen(true);
  };

  const handleConfirmCreate = async () => {
    setCreating(true);
    setErrorMsg(null);
    const res = await apiFetch<{ invitation: HostInvitationItem["invitation"]; shareUrl: string }>(
      "/api/invitations",
      {
        method: "POST",
        body: JSON.stringify({
          eventTitle: titles,
          eventTimeUtc: new Date(eventTimeLocal).toISOString(),
          location: selectedLocation.location,
          locationCity: selectedLocation.city.trim(),
          // Still the map's own wording: each guest may read it in their language.
          localizeAddress:
            selectedLocation.lat !== null &&
            selectedLocation.location === selectedLocation.autoLocation,
          localizeCity:
            selectedLocation.lat !== null && selectedLocation.city === selectedLocation.autoCity,
          locationLat: selectedLocation.lat,
          locationLng: selectedLocation.lng,
          locationDisplayName: selectedLocation.displayName,
          customNoteHtml: sanitizeRichHtml(customNoteHtml),
        }),
      }
    );
    setCreating(false);
    setConfirmCreateOpen(false);
    if (!res.ok) {
      setErrorMsg(errorText(locale, res.error));
      return;
    }
    setCustomNoteHtml("");
    await loadList();
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) {
      return;
    }
    setDeleting(true);
    setErrorMsg(null);
    const res = await apiFetch<{ deletedId: string }>(
      `/api/invitations/${encodeURIComponent(pendingDelete.invitation.id)}`,
      { method: "DELETE" }
    );
    setDeleting(false);
    setPendingDelete(null);
    if (!res.ok) {
      setErrorMsg(errorText(locale, res.error));
      return;
    }
    await loadList();
  };

  const handleCopy = async (code: string, url: string) => {
    let ok = true;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      ok = false;
    }
    setCopied({ code, ok });
    window.setTimeout(() => setCopied(null), 2500);
  };

  const cleanedPreviewHtml = sanitizeRichHtml(customNoteHtml);

  return (
    <div className="party-container">
      <PageHeader title={t("hostInvite.title")}>
        {errorMsg ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorMsg}
          </p>
        ) : null}
      </PageHeader>

      <section className="party-card">

        <form className="party-grid" onSubmit={handleRequestCreate}>
          <fieldset className="party-fieldset invite-texts">
            <legend className="party-legend">{t("hostInvite.textsLegend")}</legend>
            <div className="party-row" role="group" aria-label={t("common.language")}>
              {SUPPORTED_LOCALES.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  className={`party-chip ${textLocale === item.code ? "party-chip--active" : ""}`}
                  aria-pressed={textLocale === item.code}
                  onClick={() => setTextLocale(item.code)}
                >
                  {item.nativeLabel}
                </button>
              ))}
            </div>
            <div className="party-field">
              <label htmlFor="invite-title" className="party-label">
                {t("hostInvite.titleLabel")}
              </label>
              <input
                id="invite-title"
                type="text"
                className="party-input"
                maxLength={120}
                value={titles[textLocale]}
                onChange={(e) => setTitles((prev) => ({ ...prev, [textLocale]: e.target.value }))}
              />
            </div>
          </fieldset>

          <OsmLocationPicker
            locale={locale}
            value={selectedLocation}
            onChange={setSelectedLocation}
          />
          <p className="party-banner invite-privacy"><PartyIcon name="lock" size={16} /> {t("hostInvite.privacyHint")}</p>

          <RichTextEditor
            label={t("hostInvite.customNoteLabel")}
            placeholder={t("hostInvite.customNotePlaceholder")}
            value={customNoteHtml}
            onChange={setCustomNoteHtml}
            toolbarLabels={{
              bold: t("richText.bold"),
              italic: t("richText.italic"),
              underline: t("richText.underline"),
              heading: t("richText.heading"),
              bulletList: t("richText.bulletList"),
              quote: t("richText.quote"),
              clear: t("richText.clear"),
            }}
          />

          <div className="party-field">
            <label htmlFor="invite-time" className="party-label">
              {t("hostInvite.timeLabel")}
            </label>
            <input
              id="invite-time"
              type="datetime-local"
              className="party-input"
              required
              value={eventTimeLocal}
              onChange={(e) => setEventTimeLocal(e.target.value)}
            />
          </div>

          <div className="party-row" style={{ alignItems: "end" }}>
            <button type="submit" className="party-btn party-btn--primary" disabled={creating}>
              {creating ? t("common.loading") : t("hostInvite.createBtn")}
            </button>
          </div>
        </form>
      </section>

      <section className="party-card">
        <h2 className="party-h2"><PartyIcon name="cake" size={20} /> {t("tv.countdownTitle")}</h2>
        <CakeTimeEditor locale={locale} cake={cake} />
      </section>

      {loading ? (
        <section className="party-card" aria-busy="true">
          <p role="status">{t("common.loading")}</p>
        </section>
      ) : items.length === 0 ? (
        <section className="party-card">
          <p className="party-muted">{t("hostInvite.empty")}</p>
        </section>
      ) : (
        items.map((entry) => {
          const safeNote = sanitizeRichHtml(entry.invitation.customNoteHtml);
          return (
            <section key={entry.invitation.id} className="party-card">
              <div className="party-row" style={{ justifyContent: "space-between" }}>
                <div>
                  <h2 className="party-h2">
                    {defaultLocalizer.pick(entry.invitation.eventTitle, locale)}
                  </h2>
                  <p className="party-muted">
                    {formatDateTime(locale, entry.invitation.eventTimeUtc)}
                  </p>
                  <p className="party-muted">
                    {entry.invitation.location}
                  </p>
                  <p className="party-muted">
                    {t("hostInvite.publicCity", {
                      city: entry.invitation.locationCity || t("invite.cityUnknown"),
                    })}
                  </p>
                  <p className="party-muted party-mono">{entry.shareUrl}</p>
                </div>
                <div className="party-row">
                  <button
                    type="button"
                    className="party-btn"
                    onClick={() => void handleCopy(entry.invitation.code, entry.shareUrl)}
                  >
                    {copied?.code === entry.invitation.code
                      ? t(copied.ok ? "hostInvite.copied" : "hostInvite.copyFailed")
                      : t("hostInvite.copyLink")}
                  </button>
                  <button
                    type="button"
                    className="party-btn party-btn--danger"
                    onClick={() => setPendingDelete(entry)}
                  >
                    {t("hostInvite.deleteBtn")}
                  </button>
                </div>
              </div>

              <div className="party-row" role="group" aria-label={t("hostInvite.previewLangLabel")}>
                <span className="party-muted">{t("hostInvite.previewLangLabel")}</span>
                {SUPPORTED_LOCALES.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className="party-chip"
                    aria-label={t("hostInvite.copyLinkIn", { lang: item.nativeLabel })}
                    onClick={() =>
                      void handleCopy(
                        entry.invitation.code,
                        `${entry.shareUrl}?lang=${encodeURIComponent(item.code)}`
                      )
                    }
                  >
                    {item.nativeLabel}
                  </button>
                ))}
              </div>

              {safeNote ? (
                <div
                  className="rich-note-rendered party-banner"
                  dangerouslySetInnerHTML={{ __html: safeNote }}
                />
              ) : null}

              <p className="party-muted">{t("invite.summary", entry.summary)}</p>
              <p className="party-muted" role="status">
                {t("hostInvite.participationSummary", entry.participationSummary)}
              </p>

              <h3 className="party-label">
                {t("hostInvite.rsvpListTitle", { count: entry.rsvps.length })}
              </h3>
              {entry.rsvps.length > 0 ? (
                <ul className="party-list">
                  {entry.rsvps.map((rsvp) => (
                    <li key={rsvp.id} className="party-list__item">
                      <div>
                        <strong>{rsvp.displayName}</strong>{" "}
                        <span className="party-badge">{rsvp.preferredLocale}</span>
                        {rsvp.status === "attending" ? (
                          <>
                            {" "}
                            <span className="party-badge">
                              {t(
                                rsvp.participation === "games_only"
                                  ? "hostInvite.participationGamesBadge"
                                  : "hostInvite.participationDinnerBadge"
                              )}
                            </span>
                          </>
                        ) : null}
                        {rsvp.dietaryNote ? (
                          <p className="party-muted">
                            {t("hostInvite.dietary", { note: rsvp.dietaryNote })}
                          </p>
                        ) : null}
                        {rsvp.wishMessage ? (
                          <p className="party-muted">{rsvp.wishMessage}</p>
                        ) : null}
                      </div>
                      <span
                        className={`party-badge ${
                          rsvp.status === "attending" ? "party-badge--ok" : "party-badge--warn"
                        }`}
                      >
                        {t(STATUS_KEYS[rsvp.status])}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          );
        })
      )}

      <ConfirmModal
        open={confirmCreateOpen}
        title={t("hostInvite.confirmCreateTitle")}
        description={t("hostInvite.confirmCreateDesc")}
        confirmLabel={t("hostInvite.confirmCreateBtn")}
        cancelLabel={t("hostInvite.cancelBtn")}
        tone="primary"
        busy={creating}
        onConfirm={() => void handleConfirmCreate()}
        onCancel={() => setConfirmCreateOpen(false)}
      >
        <div className="party-banner">
          <div>
            <strong>{titles[locale]}</strong>
          </div>
          <div>
            <strong>{t("invite.where")}:</strong>{" "}
            {selectedLocation.location}
          </div>
          <div>{t("hostInvite.publicCity", { city: selectedLocation.city })}</div>
          <div>
            <strong>{t("invite.when")}:</strong>{" "}
            <span className="party-mono">
              {eventTimeLocal
                ? formatDateTime(locale, new Date(eventTimeLocal).toISOString())
                : "—"}
            </span>
          </div>
        </div>
        {cleanedPreviewHtml ? (
          <div
            className="rich-note-rendered party-banner"
            dangerouslySetInnerHTML={{ __html: cleanedPreviewHtml }}
          />
        ) : null}
      </ConfirmModal>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title={t("hostInvite.confirmDeleteTitle")}
        description={t("hostInvite.confirmDeleteDesc", {
          code: pendingDelete?.invitation.code ?? "",
        })}
        confirmLabel={t("hostInvite.confirmDeleteBtn")}
        cancelLabel={t("hostInvite.cancelBtn")}
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
