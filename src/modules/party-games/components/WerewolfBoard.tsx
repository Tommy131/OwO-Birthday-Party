import { useState } from "react";
import type { GameAction, WerewolfView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { GAME_CARD_BACK_URL, WEREWOLF_ROLE_ASSETS } from "@modules/party-games/domain/gameAssets";
import { SecretCard } from "./SecretCard";
import { TargetPicker } from "./TargetPicker";
import { GameLog, VoteSummary } from "./VoteSummary";

interface WerewolfBoardProps {
  locale: SupportedLocale;
  userId: string;
  play: WerewolfView;
  busy: boolean;
  /** Absent on read-only screens. */
  onAct?: ((action: GameAction) => void) | undefined;
  onPeek?: (() => void) | undefined;
}

export function WerewolfBoard({ locale, userId, play, busy, onAct, onPeek }: WerewolfBoardProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [witchPoisoning, setWitchPoisoning] = useState(false);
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
            onConfirm={(id) => onAct({ type: "guard_protect", targetUserId: id })}
            skip={{
              label: t("games.action.skip"),
              onSkip: () => onAct({ type: "guard_protect", targetUserId: null }),
            }}
          />
        );
      case "wolf_vote":
        return (
          <TargetPicker
            {...picker}
            confirmLabel={t("games.action.attack")}
            onConfirm={(id) => onAct({ type: "wolf_vote", targetUserId: id })}
          />
        );
      case "seer_check":
        return (
          <TargetPicker
            {...picker}
            confirmLabel={t("games.action.inspect")}
            onConfirm={(id) => onAct({ type: "seer_check", targetUserId: id })}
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
                onClick={() => onAct({ type: "witch_act", save: true, poisonTargetUserId: null })}
              >
                {t("games.action.save")}
              </button>
              <button
                type="button"
                className="party-btn party-btn--danger"
                disabled={busy || !play.witch?.canPoison}
                aria-expanded={witchPoisoning}
                onClick={() => setWitchPoisoning((v) => !v)}
              >
                {t("games.action.poison")}
              </button>
              <button
                type="button"
                className="party-btn"
                disabled={busy}
                onClick={() => onAct({ type: "witch_act", save: false, poisonTargetUserId: null })}
              >
                {t("games.action.skip")}
              </button>
            </div>
            {witchPoisoning && play.witch?.canPoison ? (
              <TargetPicker
                {...picker}
                confirmLabel={t("games.action.poisonConfirm")}
                onConfirm={(id) =>
                  onAct({ type: "witch_act", save: false, poisonTargetUserId: id })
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
            onConfirm={(id) => onAct({ type: "hunter_shoot", targetUserId: id })}
            skip={{
              label: t("games.action.holdFire"),
              onSkip: () => onAct({ type: "hunter_shoot", targetUserId: null }),
            }}
          />
        );
      case "ready":
        return (
          <button
            type="button"
            className="party-btn party-btn--primary"
            disabled={busy || prompt.submitted}
            onClick={() => onAct({ type: "ready" })}
          >
            {t(prompt.submitted ? "games.action.readyDone" : "games.action.ready")}
          </button>
        );
      case "day_vote":
        return (
          <TargetPicker
            {...picker}
            confirmLabel={t("games.action.vote")}
            onConfirm={(id) => onAct({ type: "day_vote", targetUserId: id })}
            skip={{
              label: t("games.abstain"),
              onSkip: () => onAct({ type: "day_vote", targetUserId: null }),
            }}
          />
        );
    }
  };

  const lastCheck = play.seerChecks?.at(-1);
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
            {renderPrompt()}
            {/* Role knowledge is only shown on request, never at a glance. */}
            {play.wolves && play.phase === "night_wolf" && wolfVotes.length > 0 ? (
              <ul className="party-list" aria-live="polite">
                {wolfVotes.map(([voter, target]) => (
                  <li key={voter} className="party-list__item">
                    {name(voter)} → {name(target)}
                  </li>
                ))}
              </ul>
            ) : null}
            {lastCheck || play.wolves ? (
              <details className="game-private">
                <summary>{t("games.privateNotes")}</summary>
                {play.wolves ? (
                  <p className="party-label">
                    {t("games.packLabel", {
                      names: play.wolves.teammateIds.map(name).join(", "),
                    })}
                  </p>
                ) : null}
                <ul className="party-list">
                  {play.seerChecks?.map((check) => (
                    <li key={check.round} className="party-list__item">
                      {t(check.isWolf ? "games.seerIsWolf" : "games.seerIsGood", {
                        name: name(check.targetUserId),
                      })}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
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
        <div className="seat-grid">
          {play.players.map((p) => {
            const meta = p.role ? WEREWOLF_ROLE_ASSETS[p.role] : null;
            // On a player's phone the list stays face down until the end, so a glance over the
            // shoulder gives nothing away; the referee view shows every card.
            const show = meta && (play.myRole === null || play.phase === "game_over");
            return (
              <div key={p.userId} className={`seat-pill ${!p.alive ? "seat-pill--dead" : ""}`}>
                <div className="seat-pill__identity">
                  <img
                    src={show ? meta.imageUrl : GAME_CARD_BACK_URL}
                    alt=""
                    className={`seat-avatar ${!p.alive ? "seat-avatar--dead" : ""}`}
                  />
                  <div>
                    <span className="party-mono">#{p.seat}</span> <strong>{p.name}</strong>
                    {p.userId === userId ? (
                      <span className="party-badge">{t("games.you")}</span>
                    ) : null}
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

      {play.lastVote ? (
        <VoteSummary locale={locale} result={play.lastVote} players={play.players} />
      ) : null}
      <GameLog locale={locale} log={play.log} />
    </div>
  );
}
