/**
 * The whole match on one phone screen: seats down both sides, what is happening in the middle,
 * the player's controls at the bottom. Nothing scrolls except the middle feed.
 */
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import {
  MIN_SPEECH_SECONDS,
  type GameAction,
  type GameView,
  type UndercoverView,
  type WerewolfNote,
  type WerewolfView,
} from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { formatClock, useCountdown } from "@core/ui/useCountdown";
import {
  GAME_BACKGROUNDS,
  GAME_CARD_BACK_URL,
  resolveBackdropForState,
  UNDERCOVER_CARD_BACK_URL,
  UNDERCOVER_ROLE_ASSETS,
  UNDERCOVER_WORD_CARD_URL,
  WEREWOLF_ROLE_ASSETS,
} from "@modules/party-games/domain/gameAssets";
import { PlayerAvatar, usePlayerDirectory } from "./PlayerAvatar";
import { GAME_TITLE_KEYS, guidanceFor, narrationFor } from "@modules/party-games/domain/gameText";
import type { MicPermissionState } from "./useVoiceInput";
import { VoiceInputControl } from "./VoiceInputControl";
import "../gameTable.css";

const ROLE_EMOJI: Record<string, string> = {
  werewolf: "🐺",
  seer: "🔮",
  witch: "🧪",
  guard: "🛡️",
  hunter: "🏹",
  villager: "🧑",
  civilian: "🧑",
  undercover: "🕵️",
};

const SEAT_COLORS = ["#c2185b", "#6a1b9a", "#1565c0", "#00796b", "#ef6c00", "#455a64", "#ad1457", "#2e7d32"];

type Play = WerewolfView | UndercoverView;

interface GameTableProps {
  locale: SupportedLocale;
  userId: string;
  game: GameView;
  play: Play;
  busy: boolean;
  micPermission?: MicPermissionState;
  onMicPermissionChange?: (next: MicPermissionState) => void;
  onAct?: ((action: GameAction) => void) | undefined;
  onPeek?: (() => void) | undefined;
  /** Host controls, how to play, sound… shown in the sheet behind the menu button. */
  menu: ReactNode;
  /** Back to the ordinary page. */
  onClose: () => void;
}

export function GameTable({
  locale,
  userId,
  game,
  play,
  busy,
  micPermission = "prompt",
  onMicPermissionChange,
  onAct,
  onPeek,
  menu,
  onClose,
}: GameTableProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const werewolf = play.kind === "werewolf" ? play : null;
  const undercover = play.kind === "undercover" ? play : null;
  const prompt = play.prompt;
  const remaining = useCountdown(game.timerEndsAt);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [peeking, setPeeking] = useState(false);

  // A selection belongs to one moment of the match; the next phase starts clean.
  const turnKey = `${play.phase}:${play.round}:${play.voteRound}`;
  const [pick, setPick] = useState<{ key: string; id: string | null }>({ key: turnKey, id: null });
  const picked = pick.key === turnKey ? pick.id : null;
  const [poisonKey, setPoisonKey] = useState<string | null>(null);
  const poisoning = poisonKey === turnKey;
  const [draft, setDraft] = useState({ round: play.round, text: "" });
  const clue = draft.round === play.round ? draft.text : "";
  const speakerId =
    werewolf?.speech?.currentUserId ?? (undercover ? undercover.currentSpeakerId : null);
  const speechTurnKey = `${play.phase}:${play.round}:${speakerId ?? ""}`;
  const [speechDraft, setSpeechDraft] = useState({ key: speechTurnKey, text: "" });
  const speechText = speechDraft.key === speechTurnKey ? speechDraft.text : "";

  /** Close the sheet on Escape for keyboard accessibility. */
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  /** How many notes existed when this player last acted; newer ones are the answer. */
  const notes = werewolf?.myNotes ?? [];
  const [notesBeforeAct, setNotesBeforeAct] = useState<number | null>(null);
  const results = notesBeforeAct === null ? [] : notes.slice(notesBeforeAct);

  // The page behind must not scroll under a full-screen table.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // A seat that just went out falls once.
  const aliveRef = useRef<Record<string, boolean>>({});
  const [falling, setFalling] = useState<Set<string>>(new Set());
  useEffect(() => {
    const just = play.players.filter((p) => aliveRef.current[p.userId] === true && !p.alive);
    aliveRef.current = Object.fromEntries(play.players.map((p) => [p.userId, p.alive]));
    if (just.length === 0) return;
    setFalling(new Set(just.map((p) => p.userId)));
    const id = window.setTimeout(() => setFalling(new Set()), 1800);
    return () => window.clearTimeout(id);
  }, [play.players]);

  const half = Math.ceil(play.players.length / 2);
  const left = play.players.slice(0, half);
  const right = play.players.slice(half);

  const targetIds = new Set(
    poisoning && werewolf?.witch?.canPoison
      ? play.players.filter((p) => p.alive && p.userId !== userId).map((p) => p.userId)
      : prompt && onAct
        ? prompt.targetUserIds
        : []
  );
  const selectedId = picked ?? (poisoning ? null : (prompt?.selectedUserId ?? null));
  const wolfVotes = werewolf?.wolves?.votes ?? {};
  const voteCount = (id: string) => Object.values(wolfVotes).filter((target) => target === id).length;
  const over = play.phase === "game_over";
  const nameOf = (id: string) => play.players.find((p) => p.userId === id)?.name ?? "?";

  const submit = (action: GameAction) => {
    if (action.type !== "ready" && action.type !== "day_vote" && action.type !== "end_speech") {
      setNotesBeforeAct(notes.length);
    }
    onAct?.(action);
  };

  // Ending a turn is possible after ten seconds (or the whole turn, if that is shorter).
  const turnStartedAt = werewolf?.speech?.turnStartedAt ?? undercover?.turnStartedAt ?? null;
  const minimumEndsAt = turnStartedAt
    ? new Date(
        Math.min(
          Date.parse(turnStartedAt) +
            (werewolf?.speech?.minSeconds ?? undercover?.minSpeechSeconds ?? MIN_SPEECH_SECONDS) * 1000,
          game.timerEndsAt ? Date.parse(game.timerEndsAt) : Infinity
        )
      ).toISOString()
    : null;
  const minimumLeft = useCountdown(minimumEndsAt) ?? 0;

  const noteText = (note: WerewolfNote) =>
    `${note.ownerName ? `${note.ownerName}: ` : ""}${t(`games.note.${note.key}`, {
      names: note.names.join(", "),
    })}`;

  const narration = narrationFor(game);
  const guidance = guidanceFor(game, userId);

  // ---- the player's controls ----
  const confirmButton = (label: string, action: GameAction | null) => (
    <button
      type="button"
      className="party-btn party-btn--primary"
      disabled={busy || !action}
      onClick={() => action && submit(action)}
    >
      {label}
    </button>
  );
  const skipButton = (label: string, action: GameAction) => (
    <button type="button" className="party-btn" disabled={busy} onClick={() => submit(action)}>
      {label}
    </button>
  );

  const renderControls = (): ReactNode => {
    if (over || !prompt || !onAct) {
      return <p className="gt-hint">{t(over ? "games.table.over" : "games.table.waiting")}</p>;
    }
    const target = picked ?? (poisoning ? null : prompt.selectedUserId);
    const pickHint = <p className="gt-hint">{t("games.table.pickHint")}</p>;
    const pendingTarget = picked && picked !== prompt.selectedUserId ? picked : null;
    const pendingSeat = pendingTarget ? play.players.find((p) => p.userId === pendingTarget) : null;
    const canConfirmVote = Boolean(target) && !(prompt.submitted && target === prompt.selectedUserId);
    const voteStatusBanner =
      prompt.submitted && !pendingTarget ? (
        <div className="gt-hint gt-hint--confirmed" role="status">
          <span className="party-badge party-badge--ok" aria-hidden="true">
            ✓
          </span>
          <span>
            {prompt.selectedUserId
              ? t("games.yourChoice", { name: nameOf(prompt.selectedUserId) })
              : t("games.abstainDone")}
          </span>
        </div>
      ) : pendingSeat ? (
        <p className="gt-hint gt-hint--selected" role="status">
          {t("games.selectedTargetPreview", { seat: pendingSeat.seat, name: pendingSeat.name })}
        </p>
      ) : (
        pickHint
      );

    switch (prompt.action) {
      case "guard_protect":
        return (
          <>
            {pendingSeat ? (
              <p className="gt-hint gt-hint--selected" role="status">
                {t("games.selectedTargetPreview", { seat: pendingSeat.seat, name: pendingSeat.name })}
              </p>
            ) : (
              pickHint
            )}
            <div className="gt-row">
              {confirmButton(t("games.action.protect"), target ? { type: "guard_protect", targetUserId: target } : null)}
              {skipButton(t("games.action.skip"), { type: "guard_protect", targetUserId: null })}
            </div>
          </>
        );
      case "wolf_vote":
        return (
          <>
            {werewolf?.wolves?.disagree ? (
              <p className="gt-hint" role="alert">
                {t("games.table.wolfDisagree")}
              </p>
            ) : (
              voteStatusBanner
            )}
            {confirmButton(
              t("games.action.attack"),
              canConfirmVote && target ? { type: "wolf_vote", targetUserId: target } : null
            )}
          </>
        );
      case "seer_check":
        return (
          <>
            {pendingSeat ? (
              <p className="gt-hint gt-hint--selected" role="status">
                {t("games.selectedTargetPreview", { seat: pendingSeat.seat, name: pendingSeat.name })}
              </p>
            ) : (
              pickHint
            )}
            {confirmButton(t("games.action.inspect"), target ? { type: "seer_check", targetUserId: target } : null)}
          </>
        );
      case "hunter_shoot":
        return (
          <>
            {pendingSeat ? (
              <p className="gt-hint gt-hint--selected" role="status">
                {t("games.selectedTargetPreview", { seat: pendingSeat.seat, name: pendingSeat.name })}
              </p>
            ) : (
              pickHint
            )}
            <div className="gt-row">
              {confirmButton(t("games.action.shoot"), target ? { type: "hunter_shoot", targetUserId: target } : null)}
              {skipButton(t("games.action.holdFire"), { type: "hunter_shoot", targetUserId: null })}
            </div>
          </>
        );
      case "witch_act":
        return poisoning ? (
          <>
            {pickHint}
            <div className="gt-row">
              {confirmButton(
                t("games.action.poisonConfirm"),
                picked ? { type: "witch_act", save: false, poisonTargetUserId: picked } : null
              )}
              <button type="button" className="party-btn" onClick={() => setPoisonKey(null)}>
                {t("common.cancel")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="gt-hint" role="status">
              {werewolf?.witch?.victimUserId
                ? t("games.witchVictim", { name: nameOf(werewolf.witch.victimUserId) })
                : t("games.witchNoNews")}
            </p>
            <div className="gt-row">
              <button
                type="button"
                className="party-btn party-btn--primary"
                disabled={busy || !werewolf?.witch?.canSave}
                onClick={() => submit({ type: "witch_act", save: true, poisonTargetUserId: null })}
              >
                {t("games.action.save")}
              </button>
              <button
                type="button"
                className="party-btn party-btn--danger"
                disabled={busy || !werewolf?.witch?.canPoison}
                onClick={() => setPoisonKey(turnKey)}
              >
                {t("games.action.poison")}
              </button>
              {skipButton(t("games.action.skip"), { type: "witch_act", save: false, poisonTargetUserId: null })}
            </div>
          </>
        );
      case "day_vote":
        return (
          <>
            {voteStatusBanner}
            <div className="gt-row">
              {confirmButton(
                t("games.action.vote"),
                canConfirmVote && target ? { type: "day_vote", targetUserId: target } : null
              )}
              {skipButton(t("games.abstain"), { type: "day_vote", targetUserId: null })}
            </div>
          </>
        );
      case "vote":
        return (
          <>
            {voteStatusBanner}
            {confirmButton(
              t("games.action.vote"),
              canConfirmVote && target ? { type: "vote", targetUserId: target } : null
            )}
          </>
        );
      case "ready":
        return (
          <button
            type="button"
            className="party-btn party-btn--primary"
            disabled={busy || prompt.submitted}
            onClick={() => submit({ type: "ready" })}
          >
            {t(prompt.submitted ? "games.action.roleSeenDone" : "games.action.roleSeen")}
          </button>
        );
      case "peek_done":
        return (
          <button
            type="button"
            className="party-btn party-btn--primary"
            disabled={busy || prompt.submitted}
            onClick={() => submit({ type: "peek_done" })}
          >
            {t(prompt.submitted ? "games.action.seenDone" : "games.action.seen")}
          </button>
        );
      case "end_speech":
        return (
          <div className="gt-speech-controls">
            <VoiceInputControl
              compact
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
            <div className="gt-clue">
              <label htmlFor="gt-speech" className="party-visually-hidden">
                {t("games.voice.speechPlaceholder")}
              </label>
              <input
                id="gt-speech"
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
                {minimumLeft > 0 ? t("games.action.endSpeechWait", { seconds: minimumLeft }) : t("games.action.endSpeech")}
              </button>
            </div>
          </div>
        );
      case "clue": {
        const sendClue = (evt: FormEvent) => {
          evt.preventDefault();
          if (minimumLeft > 0) return;
          submit({ type: "clue", text: clue });
          setDraft({ round: play.round, text: "" });
        };
        return (
          <div className="gt-speech-controls">
            <VoiceInputControl
              compact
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
            <form className="gt-clue" onSubmit={sendClue}>
              <label htmlFor="gt-clue" className="party-visually-hidden">
                {t("games.cluePlaceholder")}
              </label>
              <input
                id="gt-clue"
                type="text"
                className="party-input"
                maxLength={160}
                placeholder={t("games.cluePlaceholder")}
                value={clue}
                onChange={(e) => setDraft({ round: play.round, text: e.target.value })}
              />
              <button type="submit" className="party-btn party-btn--primary" disabled={busy || minimumLeft > 0}>
                {minimumLeft > 0
                  ? t("games.action.endSpeechWait", { seconds: minimumLeft })
                  : t(clue.trim() ? "games.submitClueBtn" : "games.action.saidAloud")}
              </button>
            </form>
          </div>
        );
      }
    }
  };

  // ---- what the middle shows ----
  const feed = werewolf
    ? [
        ...[...(werewolf.speeches ?? [])]
          .reverse()
          .slice(0, 3)
          .map((s, idx) => ({
            id: `speech-${s.round}-${s.userId}-${idx}`,
            who: `${s.name} (R${s.round})`,
            text: s.text,
          })),
        ...[...werewolf.log].reverse().slice(0, 5).map((entry) => ({
          id: entry.id,
          who: t("games.table.judge"),
          text: t(`games.log.${entry.key}`, { names: entry.names.join(", ") }),
        })),
      ]
    : undercover
      ? undercover.players
          .flatMap((p) =>
            p.clues.map((c) => ({
              id: `${p.userId}-${c.round}`,
              round: c.round,
              seat: p.seat,
              who: `#${p.seat} ${p.name}`,
              text: c.text || t("games.clueSpoken"),
            }))
          )
          .sort((a, b) => b.round - a.round || b.seat - a.seat)
          .slice(0, 6)
      : [];

  const myCard = werewolf?.myRole
    ? {
        image: WEREWOLF_ROLE_ASSETS[werewolf.myRole].imageUrl,
        title: t(WEREWOLF_ROLE_ASSETS[werewolf.myRole].labelKey),
        detail: t(WEREWOLF_ROLE_ASSETS[werewolf.myRole].abilityKey),
      }
    : undercover?.myWord
      ? {
          image: UNDERCOVER_WORD_CARD_URL,
          title: defaultLocalizer.pick(undercover.myWord, locale),
          detail: t("games.wordHint"),
        }
      : null;

  const directory = usePlayerDirectory();

  /**
   * Game artwork for players without an SSO picture. Only the viewer's own role card is specific;
   * everybody else gets the neutral card back (or their role once the game has revealed it).
   */
  const avatarAsset = (p: Play["players"][number]): string => {
    if (werewolf) {
      const known = p.userId === userId ? werewolf.myRole : null;
      const role = known ?? (p.role as keyof typeof WEREWOLF_ROLE_ASSETS | null);
      return role ? WEREWOLF_ROLE_ASSETS[role].imageUrl : GAME_CARD_BACK_URL;
    }
    const revealed = p.role as keyof typeof UNDERCOVER_ROLE_ASSETS | null;
    return revealed ? UNDERCOVER_ROLE_ASSETS[revealed].imageUrl : UNDERCOVER_CARD_BACK_URL;
  };

  const seat = (p: Play["players"][number]) => {
    const targetable = targetIds.has(p.userId);
    const selected = selectedId === p.userId;
    const isSpeaker = speakerId === p.userId;
    const isVoted = Boolean(prompt?.submitted && prompt.selectedUserId === p.userId);
    const role = p.role ? ROLE_EMOJI[p.role] : null;
    const cls = [
      "gt-seat",
      p.alive ? "" : "gt-seat--out",
      targetable ? "gt-seat--target" : "",
      selected ? "gt-seat--selected" : "",
      isVoted ? "gt-seat--voted" : "",
      isSpeaker ? "gt-seat--speaking" : "",
      p.userId === userId ? "gt-seat--me" : "",
      falling.has(p.userId) ? "gt-seat--fall" : "",
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <li key={p.userId}>
        <button
          type="button"
          className={cls}
          disabled={!targetable || busy}
          aria-pressed={targetable ? selected : undefined}
          aria-label={`#${p.seat} ${p.name}${p.alive ? "" : ` (${t("games.out")})`}${
            directory.isOnline(p.userId) ? "" : ` (${t("lobby.offline")})`
          }`}
          onClick={() => setPick({ key: turnKey, id: p.userId })}
        >
          <span className="gt-seat__no">{p.seat}</span>
          <PlayerAvatar
            className="gt-seat__avatar"
            userId={p.userId}
            name={p.name}
            locale={locale}
            color={SEAT_COLORS[(p.seat - 1) % SEAT_COLORS.length]}
            assetUrl={avatarAsset(p)}
            dead={!p.alive}
            glyph={p.alive ? undefined : "💀"}
          />
          {role ? <span className="gt-seat__role" aria-hidden="true">{role}</span> : null}
          {isVoted ? <span className="gt-seat__voted" aria-hidden="true">✓</span> : null}
          {p.userId === userId ? <span className="gt-seat__me">{t("games.you")}</span> : null}
          {voteCount(p.userId) > 0 ? <span className="gt-seat__votes">🗳{voteCount(p.userId)}</span> : null}
          <span className="gt-seat__name">{p.name}</span>
        </button>
      </li>
    );
  };

  return (
    <div
      className="game-table"
      data-kind={play.kind}
      data-phase={play.phase}
      style={{ "--rows": half } as CSSProperties}
    >
      <img
        className="gt-bg"
        alt=""
        src={GAME_BACKGROUNDS[resolveBackdropForState(game.kind, play.phase)]}
      />
      <div className="gt-scrim" aria-hidden="true" />
      <header className="gt-head">
        <button type="button" className="gt-iconbtn" aria-label={t("games.table.back")} onClick={onClose}>
          ←
        </button>
        <div className="gt-head__title">
          <strong>
            {t(GAME_TITLE_KEYS[game.kind])} · {t("games.roundBadge", { round: play.round })}
          </strong>
          <span>{t(`games.phase.${play.phase}`)}</span>
        </div>
        {remaining !== null ? (
          <span className="gt-timer party-mono" role="timer">
            ⏱ {formatClock(remaining)}
          </span>
        ) : null}
        <button
          type="button"
          className="gt-iconbtn"
          aria-label={t("games.table.menu")}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
        >
          ☰
        </button>
      </header>

      <div className="gt-body">
        <ol className="gt-col" aria-label={t("games.playersTitle")}>
          {left.map(seat)}
        </ol>

        <section className="gt-center">
          <h2 className="gt-narration" aria-live="polite">
            {t(narration.key, narration.params)}
          </h2>
          {guidance ? (
            <p className="gt-guidance" role="status">
              {t(guidance.key, guidance.params)}
            </p>
          ) : null}
          {play.voteProgress ? (
            <p className="gt-progress" role="status">
              {t(play.phase === "role_reveal" ? "games.readyProgress" : "games.voteProgress", {
                ...play.voteProgress,
              })}
            </p>
          ) : null}
          {myCard ? (
            <button
              type="button"
              className="gt-peek"
              onPointerDown={() => {
                if (!peeking) onPeek?.();
                setPeeking(true);
              }}
              onPointerUp={() => setPeeking(false)}
              onPointerLeave={() => setPeeking(false)}
              onPointerCancel={() => setPeeking(false)}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  setPeeking(true);
                }
              }}
              onKeyUp={() => setPeeking(false)}
              onBlur={() => setPeeking(false)}
              aria-pressed={peeking}
            >
              <img src={undercover ? UNDERCOVER_CARD_BACK_URL : GAME_CARD_BACK_URL} alt="" draggable={false} />
              <span>{t("games.table.holdPeek")}</span>
            </button>
          ) : null}
          <ul className="gt-feed" aria-live="polite">
            {over && undercover?.pairReveal ? (
              <li className="gt-bubble gt-bubble--report">
                <span className="gt-bubble__who">{t("games.pairRevealTitle")}</span>
                <strong>
                  {defaultLocalizer.pick(undercover.pairReveal.civilian, locale)} ↔{" "}
                  {defaultLocalizer.pick(undercover.pairReveal.undercover, locale)}
                </strong>
                {undercover.pairReveal.why ? (
                  <p>{defaultLocalizer.pick(undercover.pairReveal.why, locale)}</p>
                ) : null}
                {undercover.pairReveal.origin ? (
                  <p>{defaultLocalizer.pick(undercover.pairReveal.origin, locale)}</p>
                ) : null}
                {undercover.pairReveal.sourceUrl &&
                undercover.pairReveal.sourceUrl.startsWith("https://") ? (
                  <p>
                    <a
                      href={undercover.pairReveal.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="party-chip"
                    >
                      {t("games.pairRevealSource")}
                    </a>
                  </p>
                ) : null}
              </li>
            ) : null}
            {game.reports[locale] && over ? (
              <li className="gt-bubble gt-bubble--report">{game.reports[locale]}</li>
            ) : null}
            {feed.map((item) => (
              <li key={item.id} className="gt-bubble">
                <span className="gt-bubble__who">{item.who}</span>
                {item.text}
              </li>
            ))}
          </ul>
        </section>

        <ol className="gt-col gt-col--right" aria-label={t("games.playersTitle")}>
          {right.map(seat)}
        </ol>
      </div>

      <footer className="gt-actions">
        {results.length > 0 ? (
          <div className="game-result" role="status">
            <strong>{t("games.newNoteTitle")}</strong>
            {results.map((note) => (
              <p key={note.id} className="game-result__line">
                {noteText(note)}
              </p>
            ))}
            <button type="button" className="party-btn party-btn--primary" onClick={() => setNotesBeforeAct(null)}>
              {t("games.noteDismiss")}
            </button>
          </div>
        ) : (
          renderControls()
        )}
      </footer>

      {peeking && myCard ? (
        <div className="gt-peek-card" aria-hidden="true">
          <img src={myCard.image} alt="" />
          <strong>{myCard.title}</strong>
          <span>{myCard.detail}</span>
        </div>
      ) : null}

      {menuOpen ? (
        <div
          className="gt-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={t("games.table.menu")}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMenuOpen(false);
          }}
        >
          <div className="gt-sheet__panel">
            <div className="gt-sheet__handle" aria-hidden="true" />
            <div className="gt-sheet__header">
              <h2 className="party-h2">{t("games.table.menu")}</h2>
              <button
                type="button"
                className="party-chip"
                onClick={() => setMenuOpen(false)}
              >
                {t("tutorial.close")}
              </button>
            </div>
            {werewolf ? (
              <button
                type="button"
                className="party-btn gt-sheet__notes-btn"
                onClick={() => setNotesOpen((o) => !o)}
                aria-expanded={notesOpen}
              >
                📓 {t("games.table.notes")}
              </button>
            ) : null}
            {werewolf && notesOpen ? (
              notes.length > 0 ? (
                <ul className="party-list">
                  {notes.map((note) => (
                    <li key={note.id} className="party-list__item">
                      <span>{noteText(note)}</span>
                      <span className="party-badge">{t("games.roundBadge", { round: note.round })}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="party-muted">{t("games.noNotes")}</p>
              )
            ) : null}
            {menu}
          </div>
        </div>
      ) : null}
    </div>
  );
}
