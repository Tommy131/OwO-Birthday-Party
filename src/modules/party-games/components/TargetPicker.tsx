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
  confirmLabel,
  hint,
  disabled = false,
  onConfirm,
  skip,
}: TargetPickerProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const choice = picked && targetIds.includes(picked) ? picked : null;

  return (
    <div className="game-targets">
      <div
        className="game-targets__list"
        role="group"
        aria-label={defaultLocalizer.t(locale, "games.chooseTargetLabel")}
      >
        {players
          .filter((p) => targetIds.includes(p.userId))
          .map((p) => {
            const active = (choice ?? selectedId) === p.userId;
            const extra = hint?.(p.userId);
            return (
              <button
                key={p.userId}
                type="button"
                className={`party-btn ${active ? "party-btn--accent" : ""}`}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => setPicked(p.userId)}
              >
                <span>
                  <span className="party-mono">#{p.seat}</span> {p.name}
                </span>
                {extra ? <span className="game-targets__hint">{extra}</span> : null}
              </button>
            );
          })}
      </div>
      <div className="party-row game-targets__confirm">
        <button
          type="button"
          className="party-btn party-btn--primary"
          disabled={disabled || !choice}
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
      {selectedId ? (
        <p className="party-muted" role="status">
          {defaultLocalizer.t(locale, "games.yourChoice", {
            name: players.find((p) => p.userId === selectedId)?.name ?? "",
          })}
        </p>
      ) : null}
    </div>
  );
}
