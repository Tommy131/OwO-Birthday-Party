import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";

interface QrCodeCardProps {
  locale: SupportedLocale;
  url: string;
  compact?: boolean | undefined;
  title: string;
  subtitle: string;
  /** Label of the open link; defaults to the Spotify wording. */
  openLabel?: string | undefined;
}

/** QR code plus copy / open actions for a link: Spotify Jam invites and room join links. */
export function QrCodeCard({
  locale,
  url,
  compact = false,
  title,
  subtitle,
  openLabel,
}: QrCodeCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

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
    <div
      // A caller with its own open label shows a party link, not a Spotify one: told apart by colour.
      className={`spotify-qr-card ${compact ? "spotify-qr-card--compact" : ""} ${
        openLabel ? "spotify-qr-card--link" : ""
      }`}
    >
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

      <div className="spotify-qr-meta">
        <strong className="party-label">{title}</strong>
        <p className="party-muted party-caption">{subtitle}</p>
        <code className="spotify-qr-url party-mono">{url}</code>

        <div className="party-row">
          <button type="button" className="party-chip" onClick={() => void handleCopy()}>
            {copied
              ? defaultLocalizer.t(locale, "hostInvite.copied")
              : defaultLocalizer.t(locale, "spotify.copyQrLink")}
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={`party-chip party-chip--link ${openLabel ? "" : "party-chip--spotify"}`}
          >
            {openLabel ?? defaultLocalizer.t(locale, "spotify.openInSpotify")}
          </a>
        </div>
      </div>
    </div>
  );
}
