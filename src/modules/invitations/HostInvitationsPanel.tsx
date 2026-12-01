import { useCallback, useEffect, useState, type FormEvent } from "react";
import { sanitizeRichHtml } from "@domain/sanitizeRichHtml";
import type { HostInvitationItem, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { RichTextEditor } from "@core/ui/RichTextEditor";
import { apiFetch } from "@app/apiClient";
import {
  OsmLocationPicker,
  type SelectedLocationValue,
} from "@modules/invitations/OsmLocationPicker";

interface HostInvitationsPanelProps {
  locale: SupportedLocale;
  demoMode?: boolean | undefined;
  demoItems?: HostInvitationItem[] | undefined;
  onDemoCreate?: ((input: {
    location: string;
    locationLat: number | null;
    locationLng: number | null;
    locationDisplayName: string | null;
    eventTimeUtc: string;
    customNoteHtml: string;
  }) => void) | undefined;
  onDemoDelete?: ((id: string) => void) | undefined;
}

export function HostInvitationsPanel({
  locale,
  demoMode = false,
  demoItems,
  onDemoCreate,
  onDemoDelete,
}: HostInvitationsPanelProps) {
  const [items, setItems] = useState<HostInvitationItem[]>([]);
  const [loading, setLoading] = useState(!demoMode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocationValue>({
    location: "",
    lat: null,
    lng: null,
    displayName: null,
  });
  const [eventTimeLocal, setEventTimeLocal] = useState("2026-12-05T19:00");
  const [customNoteHtml, setCustomNoteHtml] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<HostInvitationItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadList = useCallback(async () => {
    if (demoMode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const res = await apiFetch<{ items: HostInvitationItem[] }>("/api/invitations");
    if (!res.ok) {
      setErrorMsg(res.error.message);
      setLoading(false);
      return;
    }
    setItems(res.data.items);
    setLoading(false);
  }, [demoMode]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const effectiveItems = demoMode ? (demoItems ?? []) : items;

  const handleRequestCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedLocation.location.trim()) {
      return;
    }
    setConfirmCreateOpen(true);
  };

  const handleConfirmCreate = async () => {
    setCreating(true);
    setErrorMsg(null);
    const isoTime = new Date(eventTimeLocal).toISOString();
    const cleanedNote = sanitizeRichHtml(customNoteHtml);

    if (demoMode && onDemoCreate) {
      onDemoCreate({
        location: selectedLocation.location,
        locationLat: selectedLocation.lat,
        locationLng: selectedLocation.lng,
        locationDisplayName: selectedLocation.displayName,
        eventTimeUtc: isoTime,
        customNoteHtml: cleanedNote,
      });
      setCreating(false);
      setConfirmCreateOpen(false);
      setCustomNoteHtml("");
      return;
    }

    const res = await apiFetch<{ invitation: HostInvitationItem["invitation"]; shareUrl: string }>(
      "/api/invitations",
      {
        method: "POST",
        body: JSON.stringify({
          eventTitle: {
            en: "OwO Birthday Celebration",
            "zh-CN": "OwO 生日狂欢派对",
            de: "OwO Geburtstagsfeier",
            id: "Perayaan Ulang Tahun OwO",
          },
          eventTimeUtc: isoTime,
          location: selectedLocation.location,
          locationLat: selectedLocation.lat,
          locationLng: selectedLocation.lng,
          locationDisplayName: selectedLocation.displayName,
          welcomeMessage: {
            en: "Register with OwO SSO in advance so we can save your seat and language!",
            "zh-CN": "请提前通过 OwO SSO 注册登录，选好你的语言并确认席位吧！",
            de: "Registriere dich vorab über OwO SSO und wähle deine Sprache für die Party!",
            id: "Daftar lewat OwO SSO lebih awal untuk konfirmasi kehadiran dan pilihan bahasamu!",
          },
          customNoteHtml: cleanedNote,
        }),
      }
    );
    setCreating(false);
    setConfirmCreateOpen(false);
    if (!res.ok) {
      setErrorMsg(res.error.message);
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
    if (demoMode && onDemoDelete) {
      onDemoDelete(pendingDelete.invitation.id);
      setDeleting(false);
      setPendingDelete(null);
      return;
    }

    const res = await apiFetch<{ deletedId: string }>(
      `/api/invitations/${encodeURIComponent(pendingDelete.invitation.id)}`,
      { method: "DELETE" }
    );
    setDeleting(false);
    setPendingDelete(null);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    await loadList();
  };

  const handleCopy = async (code: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      setCopiedCode(code);
    }
  };

  const cleanedPreviewHtml = sanitizeRichHtml(customNoteHtml);

  return (
    <div className="party-container">
      <section className="party-card">
        <h1 className="party-h1">{defaultLocalizer.t(locale, "hostInvite.title")}</h1>
        {errorMsg ? (
          <p className="party-banner party-banner--error" role="alert">
            {errorMsg}
          </p>
        ) : null}

        <form className="party-grid" onSubmit={handleRequestCreate}>
          <OsmLocationPicker
            locale={locale}
            value={selectedLocation}
            onChange={setSelectedLocation}
            demoMode={demoMode}
          />

          <RichTextEditor
            label={defaultLocalizer.t(locale, "hostInvite.customNoteLabel")}
            placeholder={defaultLocalizer.t(locale, "hostInvite.customNotePlaceholder")}
            value={customNoteHtml}
            onChange={setCustomNoteHtml}
            toolbarLabels={{
              bold: defaultLocalizer.t(locale, "richText.bold"),
              italic: defaultLocalizer.t(locale, "richText.italic"),
              underline: defaultLocalizer.t(locale, "richText.underline"),
              heading: defaultLocalizer.t(locale, "richText.heading"),
              bulletList: defaultLocalizer.t(locale, "richText.bulletList"),
              quote: defaultLocalizer.t(locale, "richText.quote"),
              clear: defaultLocalizer.t(locale, "richText.clear"),
            }}
          />

          <div className="party-field">
            <label htmlFor="invite-time" className="party-label">
              {defaultLocalizer.t(locale, "hostInvite.timeLabel")}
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
              {creating
                ? defaultLocalizer.t(locale, "common.loading")
                : defaultLocalizer.t(locale, "hostInvite.createBtn")}
            </button>
          </div>
        </form>
      </section>

      {loading ? (
        <section className="party-card" aria-busy="true">
          <p role="status">{defaultLocalizer.t(locale, "common.loading")}</p>
        </section>
      ) : effectiveItems.length === 0 ? (
        <section className="party-card">
          <p className="party-muted">{defaultLocalizer.t(locale, "hostInvite.empty")}</p>
        </section>
      ) : (
        effectiveItems.map((entry) => {
          const safeNote = sanitizeRichHtml(entry.invitation.customNoteHtml);
          return (
            <section key={entry.invitation.id} className="party-card">
              <div className="party-row" style={{ justifyContent: "space-between" }}>
                <div>
                  <h2 className="party-h2">
                    {defaultLocalizer.pick(entry.invitation.eventTitle, locale)}
                  </h2>
                  <p className="party-muted">
                    {entry.invitation.locationDisplayName || entry.invitation.location}
                  </p>
                  <p className="party-muted party-mono">{entry.shareUrl}</p>
                </div>
                <div className="party-row">
                  <button
                    type="button"
                    className="party-btn party-btn--accent"
                    onClick={() => void handleCopy(entry.invitation.code, entry.shareUrl)}
                  >
                    {copiedCode === entry.invitation.code
                      ? defaultLocalizer.t(locale, "hostInvite.copied")
                      : defaultLocalizer.t(locale, "hostInvite.copyLink")}
                  </button>
                  <button
                    type="button"
                    className="party-btn party-btn--danger"
                    onClick={() => setPendingDelete(entry)}
                  >
                    {defaultLocalizer.t(locale, "hostInvite.deleteBtn")}
                  </button>
                </div>
              </div>

              {safeNote ? (
                <div
                  className="rich-note-rendered party-banner"
                  dangerouslySetInnerHTML={{ __html: safeNote }}
                />
              ) : null}

              <p className="party-muted">
                {defaultLocalizer.t(locale, "invite.summary", entry.summary)}
              </p>

              <h3 className="party-label">
                {defaultLocalizer.t(locale, "hostInvite.rsvpListTitle", {
                  count: entry.rsvps.length,
                })}
              </h3>
              {entry.rsvps.length > 0 ? (
                <ul className="party-list">
                  {entry.rsvps.map((rsvp) => (
                    <li key={rsvp.id} className="party-list__item">
                      <div>
                        <strong>{rsvp.displayName}</strong>{" "}
                        <span className="party-badge">{rsvp.preferredLocale}</span>
                        {rsvp.wishMessage ? <p className="party-muted">{rsvp.wishMessage}</p> : null}
                      </div>
                      <span className="party-badge party-badge--ok">{rsvp.status}</span>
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
        title={defaultLocalizer.t(locale, "hostInvite.confirmCreateTitle")}
        description={defaultLocalizer.t(locale, "hostInvite.confirmCreateDesc")}
        confirmLabel={defaultLocalizer.t(locale, "hostInvite.confirmCreateBtn")}
        cancelLabel={defaultLocalizer.t(locale, "hostInvite.cancelBtn")}
        tone="primary"
        busy={creating}
        onConfirm={() => void handleConfirmCreate()}
        onCancel={() => setConfirmCreateOpen(false)}
      >
        <div className="party-banner">
          <div>
            <strong>{defaultLocalizer.t(locale, "invite.where")}:</strong>{" "}
            {selectedLocation.displayName || selectedLocation.location}
          </div>
          <div>
            <strong>{defaultLocalizer.t(locale, "invite.when")}:</strong>{" "}
            <span className="party-mono">{new Date(eventTimeLocal).toLocaleString()}</span>
          </div>
          {selectedLocation.lat !== null && selectedLocation.lng !== null ? (
            <div className="party-mono">
              {selectedLocation.lat.toFixed(5)}, {selectedLocation.lng.toFixed(5)}
            </div>
          ) : null}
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
        title={defaultLocalizer.t(locale, "hostInvite.confirmDeleteTitle")}
        description={defaultLocalizer.t(locale, "hostInvite.confirmDeleteDesc", {
          code: pendingDelete?.invitation.code ?? "",
        })}
        confirmLabel={defaultLocalizer.t(locale, "hostInvite.confirmDeleteBtn")}
        cancelLabel={defaultLocalizer.t(locale, "hostInvite.cancelBtn")}
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
