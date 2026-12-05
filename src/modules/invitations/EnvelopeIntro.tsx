/**
 * "You've got mail": the envelope arrives, the seal breaks, the flap opens, the folded letter
 * slides out and unfolds, then gives way to the invitation itself. Pure CSS; each stage is a
 * class so the timing lives in one table.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PartyIcon } from "@core/ui/icons";

type Stage = "sealed" | "breaking" | "opening" | "sliding" | "unfolding" | "leaving";

/** How long each stage lasts before the next one starts. */
const TIMELINE: Record<Exclude<Stage, "sealed">, { ms: number; next: Stage | null }> = {
  breaking: { ms: 600, next: "opening" },
  opening: { ms: 900, next: "sliding" },
  sliding: { ms: 1100, next: "unfolding" },
  unfolding: { ms: 2600, next: "leaving" },
  leaving: { ms: 800, next: null },
};
/** A guest who does not tap still gets the letter opened. */
const AUTO_OPEN_MS = 6000;

const seenKey = (code: string) => `owo.invite.opened.${code}`;

export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function hasOpenedLetter(code: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(code)) === "1";
  } catch {
    return false;
  }
}

function rememberOpened(code: string): void {
  try {
    window.localStorage.setItem(seenKey(code), "1");
  } catch {
    // Without storage the letter is simply sealed again next time.
  }
}

interface EnvelopeIntroProps {
  locale: SupportedLocale;
  code: string;
  title: string;
  /** First lines of the host's note; empty when there is none. */
  message: string;
  when: string;
  city: string;
  onDone: () => void;
  /** The letter is on its way out: time for the party to start. */
  onCelebrate?: (() => void) | undefined;
}

export function EnvelopeIntro({
  locale,
  code,
  title,
  message,
  when,
  city,
  onDone,
  onCelebrate,
}: EnvelopeIntroProps) {
  const [stage, setStage] = useState<Stage>("sealed");
  const openRef = useRef<HTMLButtonElement | null>(null);
  const t = (key: string) => defaultLocalizer.t(locale, key);

  const finish = useCallback(() => {
    rememberOpened(code);
    onDone();
  }, [code, onDone]);

  const celebrateRef = useRef(onCelebrate);
  celebrateRef.current = onCelebrate;
  useEffect(() => {
    if (stage === "sliding") celebrateRef.current?.();
  }, [stage]);

  const open = () => setStage((s) => (s === "sealed" ? "breaking" : s));

  useEffect(() => {
    if (stage === "sealed") {
      const timer = window.setTimeout(open, AUTO_OPEN_MS);
      return () => window.clearTimeout(timer);
    }
    const { ms, next } = TIMELINE[stage];
    const timer = window.setTimeout(() => (next ? setStage(next) : finish()), ms);
    return () => window.clearTimeout(timer);
  }, [stage, finish]);

  useEffect(() => {
    openRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [finish]);

  return createPortal(
    <div
      className={`letter-intro letter-intro--${stage}`}
      data-stage={stage}
      role="dialog"
      aria-modal="true"
      aria-label={t("invite.letterLabel")}
    >
      <div className="letter-intro__sparks" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <span key={i} style={{ "--i": i } as React.CSSProperties} />
        ))}
      </div>

      <div className="letter-intro__scene" aria-hidden="true">
        <div className="envelope">
          <div className="envelope__back" />
          <div className="envelope__note">
            <span>{title}</span>
          </div>
          <div className="envelope__pocket" />
          <div className="envelope__flap" />
          <div className="envelope__seal">
            <span className="envelope__seal-half envelope__seal-half--left" />
            <span className="envelope__seal-half envelope__seal-half--right" />
            <span className="envelope__seal-mark">OwO</span>
          </div>
          <div className="envelope__address">{t("invite.letterTo")}</div>
        </div>

        {/* Three panels of one sheet, unfolding from the middle outwards. */}
        <div className="unfold">
          <div className="unfold__panel unfold__panel--top">
            <span className="unfold__eyebrow">{t("invite.pageTitle")}</span>
            <strong className="unfold__title">{title}</strong>
          </div>
          <div className="unfold__panel unfold__panel--middle">
            <p className="unfold__welcome">{message || t("invite.letterTo")}</p>
          </div>
          <div className="unfold__panel unfold__panel--bottom">
            <span><PartyIcon name="calendar" size={16} /> {when}</span>
            <span><PartyIcon name="pin" size={16} /> {city || t("invite.cityUnknown")}</span>
          </div>
        </div>
      </div>

      <div className="letter-intro__controls">
        {stage === "sealed" ? (
          <button ref={openRef} type="button" className="party-btn party-btn--primary" onClick={open}>
            <PartyIcon name="mail" /> {t("invite.openLetter")}
          </button>
        ) : null}
        <button type="button" className="party-chip letter-intro__skip" onClick={finish}>
          {t("invite.skipLetter")}
        </button>
      </div>
    </div>,
    document.body
  );
}
