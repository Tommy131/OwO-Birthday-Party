import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { GameKind, PlayerLimits } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer, SUPPORTED_LOCALES } from "@core/i18n/localizer";
import { say, stopVoice, unlockVoice, type SpokenSegment } from "@core/audio/voicePlayer";
import { apiSend } from "@app/apiClient";
import { GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import { stepDurationMs, TUTORIALS } from "./tutorialScripts";
import { TutorialScene } from "./TutorialScene";

interface HowToPlayDialogProps {
  locale: SupportedLocale;
  kind: GameKind;
  limits?: PlayerLimits | undefined;
  onLocaleChange: (locale: SupportedLocale) => void;
  onClose: () => void;
}

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const FOCUSABLE = 'button:not([disabled]), select, [href], input, [tabindex]:not([tabindex="-1"])';

export function HowToPlayDialog({
  locale,
  kind,
  limits,
  onLocaleChange,
  onClose,
}: HowToPlayDialogProps) {
  const script = TUTORIALS[kind];
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());
  const [voice, setVoice] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const step = script[Math.min(index, script.length - 1)]!;
  const title = t(step.titleKey);
  const body = t(step.bodyKey, { min: limits?.min ?? 0, max: limits?.max ?? 0 });
  const isLast = index >= script.length - 1;
  const duration = stepDurationMs(body);

  useEffect(() => {
    setIndex(0);
  }, [kind]);

  useEffect(() => {
    if (!playing || isLast) return;
    const timer = window.setTimeout(() => setIndex((i) => i + 1), duration);
    return () => window.clearTimeout(timer);
  }, [playing, isLast, index, duration]);

  const stepId = step.id;
  useEffect(() => {
    if (!voice) return;
    let cancelled = false;
    void apiSend<{ segments: SpokenSegment[] }>("/api/voice/clips", "POST", {
      kind: "tutorial",
      game: kind,
      step: stepId,
      locale,
    }).then((res) => {
      if (cancelled) return;
      say(res.ok ? res.data.segments : [{ text: `${title}. ${body}`, url: null }], locale);
    });
    return () => {
      cancelled = true;
      stopVoice();
    };
  }, [voice, kind, stepId, title, body, locale]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => previous?.focus();
  }, []);

  const handleKeyDown = (evt: KeyboardEvent<HTMLDivElement>) => {
    if (evt.key === "Escape") {
      evt.preventDefault();
      onClose();
    } else if (evt.key === "ArrowRight") {
      setPlaying(false);
      setIndex((i) => Math.min(script.length - 1, i + 1));
    } else if (evt.key === "ArrowLeft") {
      setPlaying(false);
      setIndex((i) => Math.max(0, i - 1));
    } else if (evt.key === "Tab") {
      // Keep keyboard focus inside the dialog.
      const items = dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!items?.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (evt.shiftKey && (active === first || active === dialogRef.current)) {
        evt.preventDefault();
        last.focus();
      } else if (!evt.shiftKey && active === last) {
        evt.preventDefault();
        first.focus();
      }
    }
  };

  const goTo = (next: number) => {
    setPlaying(false);
    setIndex(next);
  };

  return createPortal(
    <div
      className="party-modal-backdrop"
      role="presentation"
      onClick={(evt) => {
        if (evt.target === evt.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="party-modal tutorial"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className="party-row party-row--between">
          <h2 id={titleId} className="party-h2">
            {t("tutorial.heading", { game: t(GAME_TITLE_KEYS[kind]) })}
          </h2>
          <button type="button" className="party-chip" onClick={onClose}>
            {t("tutorial.close")}
          </button>
        </div>

        <div className="party-row party-row--between">
          <select
            className="party-select tutorial__locale"
            aria-label={t("common.language")}
            value={locale}
            onChange={(e) => onLocaleChange(e.target.value as SupportedLocale)}
          >
            {SUPPORTED_LOCALES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.nativeLabel}
              </option>
            ))}
          </select>
          <span className="party-badge party-mono">
            {t("tutorial.stepOf", { number: index + 1, total: script.length })}
          </span>
        </div>

        {/* Remounting on every step restarts the animation. */}
        <TutorialScene key={`${kind}-${step.id}`} step={step} playing={playing} />

        <div className="tutorial__text" aria-live="polite">
          <h3 className="party-h2">{title}</h3>
          <p>{body}</p>
        </div>

        <div className="tutorial__progress" role="group" aria-label={t("tutorial.steps")}>
          {script.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={`tutorial__dot ${i === index ? "tutorial__dot--active" : ""}`}
              aria-label={t(s.titleKey)}
              aria-current={i === index ? "step" : undefined}
              onClick={() => goTo(i)}
            >
              {i === index && playing && !isLast ? (
                <span
                  key={`${s.id}-${locale}`}
                  className="tutorial__fill"
                  style={{ animationDuration: `${duration}ms` }}
                />
              ) : null}
            </button>
          ))}
        </div>

        <div className="party-modal__actions">
          <button
            type="button"
            className={`party-chip ${voice ? "party-chip--active" : ""}`}
            aria-pressed={voice}
            onClick={() => {
              if (!voice) unlockVoice();
              setVoice((v) => !v);
            }}
          >
            {t("tutorial.readAloud")}
          </button>
          <button
            type="button"
            className="party-btn"
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
          >
            {t("tutorial.previous")}
          </button>
          <button
            type="button"
            className="party-btn"
            aria-pressed={playing}
            onClick={() => {
              if (isLast) {
                setIndex(0);
                setPlaying(true);
              } else {
                setPlaying((p) => !p);
              }
            }}
          >
            {t(isLast ? "tutorial.replay" : playing ? "tutorial.pause" : "tutorial.play")}
          </button>
          <button
            type="button"
            className="party-btn party-btn--primary"
            onClick={() => (isLast ? onClose() : goTo(index + 1))}
          >
            {t(isLast ? "tutorial.done" : "tutorial.next")}
          </button>
        </div>
      </div>
    </div>,
    document.fullscreenElement ?? document.body
  );
}
