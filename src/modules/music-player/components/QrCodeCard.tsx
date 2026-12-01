import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";

interface QrCodeCardProps {
  locale: SupportedLocale;
  url: string;
  compact?: boolean | undefined;
  spotifyCodeUrl?: string | null | undefined;
  titleOverride?: string | undefined;
  subtitleOverride?: string | undefined;
  loopbackWarning?: boolean | undefined;
  openExternalHref?: string | null | undefined;
  onOpenDirect?: (() => void) | undefined;
}

export function QrCodeCard({
  locale,
  url,
  compact = false,
  spotifyCodeUrl = null,
  titleOverride,
  subtitleOverride,
  loopbackWarning = false,
  openExternalHref = null,
  onOpenDirect,
}: QrCodeCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [codeLoadFailed, setCodeLoadFailed] = useState(false);

  useEffect(() => {
    setCodeLoadFailed(false);
  }, [spotifyCodeUrl]);

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(url, {
      width: compact ? 164 : 220,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then((dataUrl) => {
        if (active) {
          setQrDataUrl(dataUrl);
        }
      })
      .catch(() => {
        if (active) {
          setQrDataUrl("");
        }
      });
    return () => {
      active = false;
    };
  }, [url, compact]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // fallback ignored
    }
  };

  return (
    <div className={`spotify-qr-card ${compact ? "spotify-qr-card--compact" : ""}`}>
      <div className="spotify-qr-visuals">
        <div className="spotify-qr-frame">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={defaultLocalizer.t(locale, "spotify.qrAlt")}
              className="spotify-qr-img"
              width={compact ? 140 : 188}
              height={compact ? 140 : 188}
            />
          ) : (
            <span className="party-muted">{defaultLocalizer.t(locale, "common.loading")}</span>
          )}
        </div>

        {spotifyCodeUrl && !codeLoadFailed ? (
          <div className="spotify-code-box">
            <img
              src={spotifyCodeUrl}
              alt={defaultLocalizer.t(locale, "spotify.spotifyCodeHint")}
              className="spotify-code-img"
              loading="lazy"
              onError={() => setCodeLoadFailed(true)}
            />
            <span className="spotify-code-caption">
              {defaultLocalizer.t(locale, "spotify.spotifyCodeHint")}
            </span>
          </div>
        ) : null}
      </div>

      <div className="spotify-qr-meta">
        <strong className="party-label">
          {titleOverride ?? defaultLocalizer.t(locale, "spotify.qrTitle")}
        </strong>
        <p className="party-muted" style={{ fontSize: "var(--font-size-caption)" }}>
          {subtitleOverride ?? defaultLocalizer.t(locale, "spotify.qrSubtitle")}
        </p>
        <code className="spotify-qr-url party-mono">{url}</code>

        {loopbackWarning ? (
          <p className="spotify-loopback-warn" role="status">
            {defaultLocalizer.t(locale, "spotify.loopbackWarn")}
          </p>
        ) : null}

        <div className="party-row">
          <button type="button" className="party-chip" onClick={() => void handleCopy()}>
            {copied
              ? defaultLocalizer.t(locale, "hostInvite.copied")
              : defaultLocalizer.t(locale, "spotify.copyQrLink")}
          </button>
          {openExternalHref ? (
            <a
              href={openExternalHref}
              target="_blank"
              rel="noopener noreferrer"
              className="party-chip party-chip--spotify"
            >
              {defaultLocalizer.t(locale, "spotify.openInSpotify")}
            </a>
          ) : null}
          {onOpenDirect ? (
            <button type="button" className="party-chip party-chip--spotify" onClick={onOpenDirect}>
              {defaultLocalizer.t(locale, "spotify.openQueueBtn")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
