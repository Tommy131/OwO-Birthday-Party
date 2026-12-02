import { useState, type ChangeEvent, type FormEvent } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { prepareImage, type PreparedImage } from "./imagePreprocess";
import type { PhotoWall } from "./usePhotoWall";

interface PhotoComposerProps {
  locale: SupportedLocale;
  upload: PhotoWall["upload"];
  onDone: () => void;
  onCancel: () => void;
}

type Status = "idle" | "preparing" | "uploading";

export function PhotoComposer({
  locale,
  upload,
  onDone,
  onCancel,
}: PhotoComposerProps) {
  const [caption, setCaption] = useState("");
  const [wish, setWish] = useState("");
  const [image, setImage] = useState<PreparedImage | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const handleFile = async (evt: ChangeEvent<HTMLInputElement>) => {
    const file = evt.target.files?.[0];
    // Allow picking the same file again after an error.
    evt.target.value = "";
    if (!file) {
      return;
    }
    setStatus("preparing");
    setProblem(null);
    const prepared = await prepareImage(file);
    setStatus("idle");
    if (prepared.ok) {
      setImage(prepared.image);
    } else {
      setImage(null);
      setProblem(t(prepared.messageKey));
    }
  };

  const handleSubmit = async (evt: FormEvent) => {
    evt.preventDefault();
    if (!image) {
      setProblem(t("photoWall.pickFirst"));
      return;
    }
    setStatus("uploading");
    setProblem(null);
    const failure = await upload({
      imageBase64: image.dataUrl,
      captionText: caption.trim() || t("photoWall.title"),
      wishOriginal: wish.trim(),
      naturalWidth: image.width,
      naturalHeight: image.height,
    });
    setStatus("idle");
    if (failure) {
      // Keep everything the guest typed so they can simply retry.
      setProblem(errorText(locale, failure));
      return;
    }
    onDone();
  };

  const busy = status !== "idle";

  return (
    <form className="party-card photo-composer" onSubmit={(e) => void handleSubmit(e)}>
      <div className="party-row">
        <label className="party-btn party-btn--accent photo-composer__pick">
          {t("photoWall.takePhoto")}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="party-visually-hidden"
            disabled={busy}
            onChange={(e) => void handleFile(e)}
          />
        </label>
        <label className="party-btn photo-composer__pick">
          {t("photoWall.pickFileLabel")}
          <input
            id="polaroid-file"
            type="file"
            accept="image/*"
            className="party-visually-hidden"
            disabled={busy}
            onChange={(e) => void handleFile(e)}
          />
        </label>
      </div>

      {image ? (
        <img
          src={image.dataUrl}
          alt={t("photoWall.previewAlt")}
          className="photo-composer__preview"
        />
      ) : null}

      <div className="party-grid">
        <div className="party-field">
          <label htmlFor="polaroid-caption" className="party-label">
            {t("photoWall.captionLabel")}
          </label>
          <input
            id="polaroid-caption"
            type="text"
            className="party-input"
            maxLength={80}
            required
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
        </div>

        <div className="party-field">
          <label htmlFor="polaroid-wish" className="party-label">
            {t("photoWall.wishLabel")}
          </label>
          <input
            id="polaroid-wish"
            type="text"
            className="party-input"
            maxLength={240}
            required
            value={wish}
            onChange={(e) => setWish(e.target.value)}
          />
        </div>
      </div>

      {problem ? (
        <p className="party-banner party-banner--error" role="alert">
          {problem}
        </p>
      ) : null}
      {busy ? (
        <p className="party-muted" role="status">
          {t(status === "preparing" ? "photoWall.preparing" : "photoWall.uploading")}
        </p>
      ) : null}

      <div className="party-row">
        <button type="submit" className="party-btn party-btn--primary" disabled={busy || !image}>
          {t("photoWall.postAction")}
        </button>
        <button type="button" className="party-btn" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
