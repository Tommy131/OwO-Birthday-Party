import { useState } from "react";
import { MIN_SPEECH_SECONDS } from "@domain/gameViews";
import { useCountdown } from "@core/ui/useCountdown";
import type { GameAction, WerewolfNote, WerewolfView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { GAME_CARD_BACK_URL, WEREWOLF_ROLE_ASSETS } from "@modules/party-games/domain/gameAssets";
import { SecretCard } from "./SecretCard";
import { TargetPicker } from "./TargetPicker";
import type { MicPermissionState } from "./useVoiceInput";
import { VoiceInputControl } from "./VoiceInputControl";
import { GameLog, VoteSummary } from "./VoteSummary";
import { PlayerAvatar, usePlayerDirectory } from "./PlayerAvatar";

interface WerewolfBoardProps {
  locale: SupportedLocale;
  userId: string;
  play: WerewolfView;
  busy: boolean;
  micPermission?: MicPermissionState;
  onMicPermissionChange?: (next: MicPermissionState) => void;
  /** Absent on read-only screens. */
  onAct?: ((action: GameAction) => void) | undefined;
  onPeek?: (() => void) | undefined;
}

export function WerewolfBoard({
  locale,
  userId,
  play,
  busy,
  micPermission = "prompt",
  onMicPermissionChange,
  onAct,
  onPeek,
}: WerewolfBoardProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const directory = usePlayerDirectory();
  /** Selections never carry over into the next phase, night or ballot. */
  const turnKey = `${play.phase}:${play.round}:${play.voteRound}`;
  const speechTurnKey = `${play.phase}:${play.round}:${play.speech?.currentUserId ?? ""}`;
  const [speechDraft, setSpeechDraft] = useState({ key: speechTurnKey, text: "" });
  const speechText = speechDraft.key === speechTurnKey ? speechDraft.text : "";
  const [poisonTurn, setPoisonTurn] = useState<string | null>(null);
  const witchPoisoning = poisonTurn === turnKey;
  const notes = play.myNotes ?? [];
  // Ending a speaking turn only works after ten seconds.
  const turnStart = play.speech?.turnStartedAt ?? null;
  const minimumLeft =
    useCountdown(
      turnStart
        ? new Date(
            Date.parse(turnStart) + (play.speech?.minSeconds ?? MIN_SPEECH_SECONDS) * 1000
          ).toISOString()
        : null
    ) ?? 0;
  /** How many notes existed when this player last acted; newer ones are the answer. */
  const [notesBeforeAct, setNotesBeforeAct] = useState<number | null>(null);
  const results = notesBeforeAct === null ? [] : notes.slice(notesBeforeAct);
  const submit = (action: GameAction) => {
    if (action.type !== "ready" && action.type !== "day_vote") {
      setNotesBeforeAct(notes.length);
    }
    onAct?.(action);
  };
  const noteText = (note: WerewolfNote) =>
    `${note.ownerName ? `${note.ownerName}: ` : ""}${t(`games.note.${note.key}`, {
      names: note.names.join(", "),
    })}`;
  const noteList = (items: WerewolfNote[]) => (
    <ul className="party-list">
      {items.map((note) => (
        <li key={note.id} className="party-list__item">
          <span>{noteText(note)}</span>
          <span className="party-badge">{t("games.roundBadge", { round: note.round })}</span>
        </li>
      ))}
    </ul>
  );
  const name = (id: string) => play.players.find((p) => p.userId === id)?.name ?? "?";
  const role = play.myRole ? WEREWOLF_ROLE_ASSETS[play.myRole] : null;
  const prompt = play.prompt;
  const picker = {
    locale,
    players: play.players,
    targetIds: prompt?.targetUserIds ?? [],
    selectedId: prompt?.selectedUserId,
    disabled: busy,
  };

  const renderPrompt = () => {
    if (!prompt || !onAct) return null;
    switch (prompt.action) {
      case "guard_protect":
        return (
          <TargetPicker
            {...picker}
            confirmLabel={t("games.action.protect")}
            onConfirm={(id) => submit({ type: "guard_protect", targetUserId: id })}
            skip={{
              label: t("games.action.skip"),
              onSkip: () => submit({ type: "guard_protect", targetUserId: null }),
            }}
          />
        );
      case "wolf_vote":
        return (
          <>
            {play.wolves?.disagree ? (
              <p className="party-banner party-banner--error" role="alert">
                {t("games.table.wolfDisagree")}
              </p>
            ) : null}
            <TargetPicker
              {...picker}
              submitted={prompt.submitted}
              confirmLabel={t("games.action.attack")}
              onConfirm={(id) => submit({ type: "wolf_vote", targetUserId: id })}
            />
          </>
        );
      case "seer_check":
        return (
          <TargetPicker
            {...picker}
            confirmLabel={t("games.action.inspect")}
            onConfirm={(id) => submit({ type: "seer_check", targetUserId: id })}
          />
        );
      case "witch_act":
        return (
          <div className="game-targets">
            <p className="party-banner" role="status">
              {play.witch?.victimUserId
                ? t("games.witchVictim", { name: name(play.witch.victimUserId) })
                : t("games.witchNoNews")}
            </p>
            <div className="party-row">
              <button
                type="button"
                className="party-btn party-btn--primary"
                disabled={busy || !play.witch?.canSave}
                onClick={() => submit({ type: "witch_act", save: true, poisonTargetUserId: null })}
              >
                {t("games.action.save")}
              </button>
              <button
                type="button"
                className="party-btn party-btn--danger"
                disabled={busy || !play.witch?.canPoison}
                aria-expanded={witchPoisoning}
                onClick={() => setPoisonTurn(witchPoisoning ? null : turnKey)}
              >
                {t("games.action.poison")}
              </button>
              <button
                type="button"
                className="party-btn"
                disabled={busy}
                onClick={() => submit({ type: "witch_act", save: false, poisonTargetUserId: null })}
              >
                {t("games.action.skip")}
              </button>
            </div>
            {witchPoisoning && play.witch?.canPoison ? (
              <TargetPicker
                {...picker}
                confirmLabel={t("games.action.poisonConfirm")}
                onConfirm={(id) =>
                  submit({ type: "witch_act", save: false, poisonTargetUserId: id })
                }
              />
            ) : null}
          </div>
        );
      case "hunter_shoot":
        return (
          <TargetPicker
            {...picker}
            confirmLabel={t("games.action.shoot")}
            onConfirm={(id) => submit({ type: "hunter_shoot", targetUserId: id })}
            skip={{
              label: t("games.action.holdFire"),
              onSkip: () => submit({ type: "hunter_shoot", targetUserId: null }),
            }}
          />
        );
      case "end_speech":
        return (
          <div className="game-targets">
            <VoiceInputControl
              locale={locale}
              active={prompt.action === "end_speech"}
              disabled={busy}
              micPermission={micPermission}
              onMicPermissionChange={(next) => onMicPermissionChange?.(next)}
              onTranscript={(chunk) =>
                setSpeechDraft((prev) => {
                  const base = prev.key === speechTurnKey ? prev.text : "";
                  const merged = base.trim() ? `${base.trim()} ${chunk}` : chunk;
                  return { key: speechTurnKey, text: merged.slice(0, 300) };
                })
              }
            />
            <label htmlFor="werewolf-speech" className="party-label">
              {t("games.voice.speechLabel")}
            </label>
            <input
              id="werewolf-speech"
              type="text"
              className="party-input"
              maxLength={300}
              placeholder={t("games.voice.speechPlaceholder")}
              value={speechText}
              onChange={(e) => setSpeechDraft({ key: speechTurnKey, text: e.target.value })}
            />
            <button
              type="button"
              className="party-btn party-btn--primary"
              disabled={busy || minimumLeft > 0}
              onClick={() => {
                const text = speechText.trim();
                submit(text ? { type: "end_speech", text } : { type: "end_speech" });
                setSpeechDraft({ key: speechTurnKey, text: "" });
              }}
            >
              {minimumLeft > 0
                ? t("games.action.endSpeechWait", { seconds: minimumLeft })
                : t("games.action.endSpeech")}
            </button>
          </div>
        );
      case "ready":
        return (
          <button
            type="button"
            className="party-btn party-btn--primary"
            disabled={busy || prompt.submitted}
            onClick={() => submit({ type: "ready" })}
          >
            {t(
              play.phase === "role_reveal"
                ? prompt.submitted
                  ? "games.action.roleSeenDone"
                  : "games.action.roleSeen"
                : prompt.submitted
                  ? "games.action.readyDone"
                  : "games.action.ready"
            )}
          </button>
        );
      case "day_vote":
        return (
          <TargetPicker
            {...picker}
            submitted={prompt.submitted}
            confirmLabel={t("games.action.vote")}
            onConfirm={(id) => submit({ type: "day_vote", targetUserId: id })}
            skip={{
              label: t("games.abstain"),
              onSkip: () => submit({ type: "day_vote", targetUserId: null }),
            }}
          />
        );
    }
  };

  const wolfVotes = Object.entries(play.wolves?.votes ?? {});

  return (
    <div className="party-container">
      {play.myRole && role ? (
        <section className="party-card game-turn-card">
          <SecretCard
            locale={locale}
            imageUrl={role.imageUrl}
            title={t(role.labelKey)}
            detail={t(role.abilityKey)}
            onReveal={onPeek}
          />
          <div className="game-turn-card__actions">
            {results.length > 0 ? (
              <div className="game-result" role="status">
                <strong>{t("games.newNoteTitle")}</strong>
                {results.map((note) => (
                  <p key={note.id} className="game-result__line">
                    {noteText(note)}
                  </p>
                ))}
                <button
                  type="button"
                  className="party-btn party-btn--primary"
                  onClick={() => setNotesBeforeAct(null)}
                >
                  {t("games.noteDismiss")}
                </button>
              </div>
            ) : null}
            <div key={turnKey} className="game-targets">
              {renderPrompt()}
            </div>
            {play.wolves && play.phase === "night_wolf" && wolfVotes.length > 0 ? (
              <ul className="party-list" aria-live="polite">
                {wolfVotes.map(([voter, target]) => (
                  <li key={voter} className="party-list__item">
                    {name(voter)} → {name(target)}
                  </li>
                ))}
              </ul>
            ) : null}
            {/* Every player has this drawer, so opening it says nothing about the role. */}
            <details className="game-private">
              <summary>{t("games.privateNotes")}</summary>
              {notes.length > 0 ? (
                noteList(notes)
              ) : (
                <p className="party-muted">{t("games.noNotes")}</p>
              )}
            </details>
          </div>
        </section>
      ) : null}

      {play.myRole === null && notes.length > 0 ? (
        <section className="party-card">
          <details className="game-private">
            <summary>{t("games.privateNotes")}</summary>
            {noteList(notes)}
          </details>
        </section>
      ) : null}

      <section className="party-card">
        <div className="party-row party-row--between">
          <h2 className="party-h2">{t("games.playersTitle")}</h2>
          <div className="party-row">
            {Object.entries(play.roleCounts).map(([key, count]) => (
              <span key={key} className="party-badge">
                {t(`games.role.${key}`)} × {count}
              </span>
            ))}
          </div>
        </div>
        {play.voteProgress ? (
          <p className="party-muted" role="status">
            {t(
              play.phase === "day_vote" ? "games.voteProgress" : "games.readyProgress",
              { ...play.voteProgress }
            )}
          </p>
        ) : null}
        {play.players.some((p) => !directory.isOnline(p.userId)) ? (
          // Said once for the whole table; each card only carries the short mark.
          <p className="party-muted party-caption">{t("games.offlineSkipped")}</p>
        ) : null}
        <div className="seat-grid">
          {play.players.map((p) => {
            const meta = p.role ? WEREWOLF_ROLE_ASSETS[p.role] : null;
            // On a player's phone the list stays face down until the end, so a glance over the
            // shoulder gives nothing away; the referee view shows every card.
            const show = meta && (play.myRole === null || play.phase === "game_over");
            return (
              <div key={p.userId} className={`seat-pill ${!p.alive ? "seat-pill--dead" : ""}`}>
                <div className="seat-pill__identity">
                  <PlayerAvatar
                    className="seat-avatar"
                    userId={p.userId}
                    name={p.name}
                    locale={locale}
                    assetUrl={
                      show
                        ? meta.imageUrl
                        : p.userId === userId && play.myRole
                          ? WEREWOLF_ROLE_ASSETS[play.myRole].imageUrl
                          : GAME_CARD_BACK_URL
                    }
                    dead={!p.alive}
                  />
                  <div>
                    <span className="party-mono">#{p.seat}</span> <strong>{p.name}</strong>
                    {p.userId === userId ? (
                      <span className="party-badge">{t("games.you")}</span>
                    ) : null}
                    {directory.isOnline(p.userId) ? null : (
                      <span className="party-badge party-badge--warn">{t("lobby.offline")}</span>
                    )}
                  </div>
                </div>
                <div className="party-row">
                  {show ? <span className="party-badge">{t(meta.labelKey)}</span> : null}
                  <span
                    className={`party-badge ${p.alive ? "party-badge--ok" : "party-badge--warn"}`}
                  >
                    {t(p.alive ? "games.alive" : "games.out")}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {(play.speeches?.length ?? 0) > 0 ? (
        <section className="party-card">
          <h2 className="party-h2">{t("games.voice.speechesTitle")}</h2>
          <ul className="party-list">
            {play.speeches!.slice(-6).map((s, idx) => (
              <li key={`${s.round}-${s.userId}-${idx}`} className="party-list__item">
                <span>
                  <strong>{s.name}</strong>: {s.text}
                </span>
                <span className="party-badge">{t("games.roundBadge", { round: s.round })}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {play.lastVote ? (
        <VoteSummary locale={locale} result={play.lastVote} players={play.players} />
      ) : null}
      <GameLog locale={locale} log={play.log} />
    </div>
  );
}
