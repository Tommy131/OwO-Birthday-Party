import { useState } from "react";
import type { GameSeat } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";

interface TargetPickerProps {
  locale: SupportedLocale;
  players: GameSeat[];
  targetIds: string[];
  /** Choice already stored on the server. */
  selectedId?: string | null | undefined;
  /** Whether the player has already submitted in this phase (including abstaining). */
  submitted?: boolean | undefined;
  confirmLabel: string;
  /** Extra line under a candidate, such as the clue they gave. */
  hint?: ((userId: string) => string | null) | undefined;
  disabled?: boolean | undefined;
  onConfirm: (userId: string) => void;
  /** Optional second button, such as abstaining or skipping. */
  skip?: { label: string; onSkip: () => void } | undefined;
}

export function TargetPicker({
  locale,
  players,
  targetIds,
  selectedId = null,
  submitted = false,
  confirmLabel,
  hint,
  disabled = false,
  onConfirm,
  skip,
}: TargetPickerProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [picked, setPicked] = useState<string | null>(null);
  const choice = picked && targetIds.includes(picked) ? picked : null;
  const pickedSeat = choice ? players.find((p) => p.userId === choice) : null;
  const confirmedName = selectedId ? (players.find((p) => p.userId === selectedId)?.name ?? "") : "";
  const isUnchangedConfirmed = submitted && choice === selectedId;

  return (
    <div className="game-targets">
      <div
        className="game-targets__list"
        role="group"
        aria-label={t("games.chooseTargetLabel")}
      >
        {players
          .filter((p) => targetIds.includes(p.userId))
          .map((p) => {
            const active = (choice ?? selectedId) === p.userId;
            const isConfirmed = (submitted || Boolean(selectedId)) && selectedId === p.userId;
            const extra = hint?.(p.userId);
            return (
              <button
                key={p.userId}
                type="button"
                className={`party-btn ${active ? "party-btn--accent" : ""} ${
                  isConfirmed ? "game-target--confirmed" : ""
                }`}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => setPicked(p.userId)}
              >
                <span>
                  <span className="party-mono">#{p.seat}</span> {p.name}
                </span>
                {isConfirmed ? (
                  <span className="party-badge party-badge--ok" aria-hidden="true">
                    ✓
                  </span>
                ) : null}
                {extra ? <span className="game-targets__hint">{extra}</span> : null}
              </button>
            );
          })}
      </div>

      {pickedSeat && choice !== selectedId ? (
        <p className="party-banner game-targets__status" role="status">
          {t("games.selectedTargetPreview", { seat: pickedSeat.seat, name: pickedSeat.name })}
        </p>
      ) : selectedId ? (
        <div className="party-banner party-banner--success party-row game-targets__status" role="status">
          <span className="party-badge party-badge--ok" aria-hidden="true">
            ✓
          </span>
          <span>{t("games.yourChoice", { name: confirmedName })}</span>
        </div>
      ) : submitted ? (
        <div className="party-banner party-banner--success party-row game-targets__status" role="status">
          <span className="party-badge party-badge--ok" aria-hidden="true">
            ✓
          </span>
          <span>{t("games.abstainDone")}</span>
        </div>
      ) : null}

      <div className="party-row game-targets__confirm">
        <button
          type="button"
          className="party-btn party-btn--primary"
          disabled={disabled || !choice || isUnchangedConfirmed}
          onClick={() => choice && onConfirm(choice)}
        >
          {confirmLabel}
        </button>
        {skip ? (
          <button type="button" className="party-btn" disabled={disabled} onClick={skip.onSkip}>
            {skip.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
