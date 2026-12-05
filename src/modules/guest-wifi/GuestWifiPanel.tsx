import { useState, type ChangeEvent } from "react";
import type { GuestWifi } from "@domain/guestWifi";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { PartyIcon } from "@core/ui/icons";
import { apiSend } from "@app/apiClient";
import { useGuestWifi } from "./useGuestWifi";

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

/** The host replaces the guest Wi-Fi picture the big screen shows; the old one is deleted. */
export function GuestWifiPanel({ locale }: { locale: SupportedLocale }) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const wifi = useGuestWifi();
  // The picture is not compressed: the QR code in it has to stay sharp.
  const [picked, setPicked] = useState<{ name: string; dataUrl: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setMessage(null);
    try {
      setPicked({ name: file.name, dataUrl: await readAsDataUrl(file) });
    } catch {
      setMessage({ error: true, text: t("photoWall.invalidImage") });
    }
  };

  const upload = async () => {
    if (!picked) return;
    setBusy(true);
    const res = await apiSend<GuestWifi>("/api/guest-wifi", "PUT", {
      imageBase64: picked.dataUrl,
    });
    setBusy(false);
    setConfirming(false);
    if (res.ok) {
      wifi.setImageUrl(res.data.imageUrl);
      setPicked(null);
      setMessage({ error: false, text: t("guestWifi.saved") });
    } else {
      setMessage({ error: true, text: errorText(locale, res.error) });
    }
  };

  const shown = picked?.dataUrl ?? wifi.imageUrl;

  return (
    <section className="party-card guest-wifi">
      <h2 className="party-h2">
        <PartyIcon name="wifi" size={20} /> {t("guestWifi.title")}
      </h2>
      <p className="party-muted">{t("guestWifi.hint")}</p>
      {message ? (
        <p
          className={`party-banner party-banner--${message.error ? "error" : "success"}`}
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      ) : null}

      <div className="party-field">
        <span className="party-label">
          {picked ? t("guestWifi.newPicture") : t("guestWifi.currentPicture")}
        </span>
        {shown ? (
          <figure className="guest-wifi__preview">
            <img src={shown} alt={t("guestWifi.alt")} />
            {picked ? <figcaption className="party-caption">{picked.name}</figcaption> : null}
          </figure>
        ) : (
          <p className="party-muted">{t("guestWifi.empty")}</p>
        )}
      </div>

      <div className="party-row">
        <label className={`party-btn guest-wifi__pick ${picked ? "" : "party-btn--primary"}`}>
          {wifi.imageUrl || picked ? t("guestWifi.choose") : t("guestWifi.chooseFirst")}
          <input
            type="file"
            accept={ACCEPT}
            className="party-visually-hidden"
            disabled={busy}
            onChange={(event) => void pick(event)}
          />
        </label>
        {picked ? (
          <>
            <button
              type="button"
              className="party-btn party-btn--primary"
              disabled={busy}
              onClick={() => (wifi.imageUrl ? setConfirming(true) : void upload())}
            >
              {busy ? t("common.sending") : t("guestWifi.upload")}
            </button>
            <button type="button" className="party-btn" onClick={() => setPicked(null)}>
              {t("common.cancel")}
            </button>
          </>
        ) : null}
      </div>

      <ConfirmModal
        open={confirming}
        tone="danger"
        busy={busy}
        title={t("guestWifi.confirmTitle")}
        description={t("guestWifi.confirmDesc")}
        confirmLabel={t("guestWifi.upload")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => void upload()}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}
