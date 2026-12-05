import { useState, type FormEvent } from "react";
import { useCountdown } from "@core/ui/useCountdown";
import type { GameAction, UndercoverView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import {
  UNDERCOVER_CARD_BACK_URL,
  UNDERCOVER_ROLE_ASSETS,
  UNDERCOVER_WORD_CARD_URL,
} from "@modules/party-games/domain/gameAssets";
import { SecretCard } from "./SecretCard";
import { TargetPicker } from "./TargetPicker";
import type { MicPermissionState } from "./useVoiceInput";
import { VoiceInputControl } from "./VoiceInputControl";
import { GameLog, VoteSummary } from "./VoteSummary";
import { PlayerAvatar, usePlayerDirectory } from "./PlayerAvatar";

interface UndercoverBoardProps {
  locale: SupportedLocale;
  userId: string;
  play: UndercoverView;
  busy: boolean;
  micPermission?: MicPermissionState;
  onMicPermissionChange?: (next: MicPermissionState) => void;
  onAct?: ((action: GameAction) => void) | undefined;
  onPeek?: (() => void) | undefined;
}

export function UndercoverBoard({
  locale,
  userId,
  play,
  busy,
  micPermission = "prompt",
  onMicPermissionChange,
  onAct,
  onPeek,
}: UndercoverBoardProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const directory = usePlayerDirectory();
  // A draft belongs to one round; a timer or the host may move on before it is sent.
  const [draft, setDraft] = useState({ round: play.round, text: "" });
  const clue = draft.round === play.round ? draft.text : "";
  const setClue = (text: string) => setDraft({ round: play.round, text });
  const clueOf = (id: string) => {
    const given = play.players
      .find((p) => p.userId === id)
      ?.clues.find((c) => c.round === play.round);
    return given ? t("games.currentClue", { text: given.text || t("games.clueSpoken") }) : null;
  };
  const prompt = play.prompt;
  const minimumLeft =
    useCountdown(
      play.turnStartedAt
        ? new Date(Date.parse(play.turnStartedAt) + play.minSpeechSeconds * 1000).toISOString()
        : null
    ) ?? 0;
  const speaker = play.players.find((p) => p.userId === play.currentSpeakerId);

  const submitClue = (evt: FormEvent) => {
    evt.preventDefault();
    onAct?.({ type: "clue", text: clue });
    setClue("");
  };

  return (
    <div className="party-container">
      {play.myWord ? (
        <section className="party-card game-turn-card">
          <SecretCard
            locale={locale}
            imageUrl={UNDERCOVER_WORD_CARD_URL}
            cardBackUrl={UNDERCOVER_CARD_BACK_URL}
            badge={t("games.yourWord")}
            title={defaultLocalizer.pick(play.myWord, locale)}
            detail={t("games.wordHint")}
            onReveal={onPeek}
          />
          <div className="game-turn-card__actions">
            {onAct && prompt?.action === "peek_done" ? (
              <button
                type="button"
                className="party-btn party-btn--primary"
                disabled={busy || prompt.submitted}
                onClick={() => onAct({ type: "peek_done" })}
              >
                {t(prompt.submitted ? "games.action.seenDone" : "games.action.seen")}
              </button>
            ) : null}
            {onAct && prompt?.action === "clue" ? (
              <form className="game-targets" onSubmit={submitClue}>
                <VoiceInputControl
                  locale={locale}
                  active={prompt.action === "clue"}
                  disabled={busy}
                  micPermission={micPermission}
                  onMicPermissionChange={(next) => onMicPermissionChange?.(next)}
                  onTranscript={(chunk) =>
                    setDraft((prev) => {
                      const base = prev.round === play.round ? prev.text : "";
                      const merged = base.trim() ? `${base.trim()} ${chunk}` : chunk;
                      return { round: play.round, text: merged.slice(0, 160) };
                    })
                  }
                />
                <label htmlFor="undercover-clue" className="party-label">
                  {t("games.cluePlaceholder")}
                </label>
                <input
                  id="undercover-clue"
                  type="text"
                  className="party-input"
                  maxLength={160}
                  value={clue}
                  onChange={(e) => setClue(e.target.value)}
                />
                <p className="party-muted">{t("games.clueTimerHint")}</p>
                <button
                  type="submit"
                  className="party-btn party-btn--primary"
                  disabled={busy || minimumLeft > 0}
                >
                  {minimumLeft > 0
                    ? t("games.action.endSpeechWait", { seconds: minimumLeft })
                    : t(clue.trim() ? "games.submitClueBtn" : "games.action.saidAloud")}
                </button>
              </form>
            ) : null}
            {onAct && prompt?.action === "vote" ? (
              <TargetPicker
                key={`${play.round}:${play.voteRound}`}
                hint={clueOf}
                locale={locale}
                players={play.players}
                targetIds={prompt.targetUserIds}
                selectedId={prompt.selectedUserId}
                submitted={prompt.submitted}
                disabled={busy}
                confirmLabel={t("games.action.vote")}
                onConfirm={(id) => onAct({ type: "vote", targetUserId: id })}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="party-card">
        <div className="party-row party-row--between">
          <h2 className="party-h2">{t("games.playersTitle")}</h2>
          <span className="party-badge">
            {t("games.undercoverCount", { count: play.undercoverCount })}
          </span>
        </div>
        {speaker ? (
          <p className="party-banner" role="status">
            {t("games.speakingNow", { name: speaker.name })}
          </p>
        ) : null}
        {play.voteProgress ? (
          <p className="party-muted" role="status">
            {t(play.phase === "vote" ? "games.voteProgress" : "games.readyProgress", {
              ...play.voteProgress,
            })}
          </p>
        ) : null}
        {play.players.some((p) => !directory.isOnline(p.userId)) ? (
          // Said once for the whole table; each card only carries the short mark.
          <p className="party-muted party-caption">{t("games.offlineSkipped")}</p>
        ) : null}
        <ul className="party-list">
          {play.players.map((p) => {
            const meta = p.role ? UNDERCOVER_ROLE_ASSETS[p.role] : null;
            return (
              <li key={p.userId} className="party-list__item">
                <div className="seat-pill__identity">
                  <PlayerAvatar
                    className="seat-avatar"
                    userId={p.userId}
                    name={p.name}
                    locale={locale}
                    assetUrl={meta ? meta.imageUrl : UNDERCOVER_CARD_BACK_URL}
                    dead={!p.alive}
                  />
                  <div>
                    <strong>
                      #{p.seat} {p.name}
                    </strong>{" "}
                    {p.userId === userId ? (
                      <span className="party-badge">{t("games.you")}</span>
                    ) : null}
                    {directory.isOnline(p.userId) ? null : (
                      <span className="party-badge party-badge--warn">{t("lobby.offline")}</span>
                    )}
                    {meta ? <span className="party-badge">{t(meta.labelKey)}</span> : null}
                    {p.word ? (
                      <span className="party-badge">
                        {defaultLocalizer.pick(p.word, locale)}
                      </span>
                    ) : null}
                    {p.clues.length > 0 ? (
                      <p className="party-muted">
                        {p.clues
                          .map((c) => `R${c.round}: ${c.text || t("games.clueSpoken")}`)
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span
                  className={`party-badge ${p.alive ? "party-badge--ok" : "party-badge--warn"}`}
                >
                  {t(p.alive ? "games.alive" : "games.out")}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {play.pairReveal ? (
        <section className="party-card party-card--highlight">
          <h2 className="party-h2">{t("games.pairRevealTitle")}</h2>
          <div className="party-row">
            <span className="party-badge party-badge--ok">
              {t("games.role.civilian")}: {defaultLocalizer.pick(play.pairReveal.civilian, locale)}
            </span>
            <span className="party-badge party-badge--warn">
              {t("games.role.undercover")}:{" "}
              {defaultLocalizer.pick(play.pairReveal.undercover, locale)}
            </span>
          </div>
          {play.pairReveal.why ? (
            <div>
              <strong>{t("games.pairRevealWhy")}</strong>
              <p>{defaultLocalizer.pick(play.pairReveal.why, locale)}</p>
            </div>
          ) : null}
          {play.pairReveal.origin ? (
            <div>
              <strong>{t("games.pairRevealOrigin")}</strong>
              <p className="party-muted">{defaultLocalizer.pick(play.pairReveal.origin, locale)}</p>
            </div>
          ) : null}
          {play.pairReveal.sourceUrl && play.pairReveal.sourceUrl.startsWith("https://") ? (
            <div className="party-row">
              <a
                href={play.pairReveal.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="party-chip"
              >
                {t("games.pairRevealSource")}
              </a>
            </div>
          ) : null}
        </section>
      ) : null}

      {play.lastVote ? (
        <VoteSummary locale={locale} result={play.lastVote} players={play.players} />
      ) : null}
      <GameLog locale={locale} log={play.log} />
    </div>
  );
}
