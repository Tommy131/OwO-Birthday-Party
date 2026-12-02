/**
 * A chain book told as a conversation: a drawing is quoted and the guess answers it in a bubble.
 * While revealing, each new page is held back for a drum roll and then judged by everybody.
 */
import { useEffect, useRef, useState } from "react";
import type {
  DrawChainEntry,
  DrawChainView,
  DrawChainDrawingEntry,
  DrawChainTextEntry,
  GameAction,
} from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { DrawingCanvas } from "./DrawingCanvas";
import { PlayerAvatar } from "./PlayerAvatar";
import { chainText } from "./DrawShared";
import { useSfx } from "./useSfx";

/** Matches `REVEAL_SUSPENSE_MS`, which the server adds to every page. */
const SUSPENSE_MS = 2500;

type Act = ((action: GameAction) => void) | undefined;

interface Block {
  /** The sentence that starts the book. */
  prompt?: DrawChainTextEntry;
  drawing?: DrawChainDrawingEntry;
  /** The sentence the drawing was made from. */
  source?: DrawChainTextEntry;
  guess?: DrawChainTextEntry;
}

/** A guess is shown together with the drawing it answers. */
function toBlocks(entries: DrawChainEntry[]): Block[] {
  const blocks: Block[] = [];
  let lastText: DrawChainTextEntry | undefined;
  for (const entry of entries) {
    if (entry.kind === "drawing") {
      blocks.push({ drawing: entry, ...(lastText ? { source: lastText } : {}) });
      continue;
    }
    const open = blocks[blocks.length - 1];
    if (entry.step === 1) blocks.push({ prompt: entry });
    else if (open?.drawing && !open.guess) open.guess = entry;
    else blocks.push({ guess: entry });
    lastText = entry;
  }
  return blocks;
}

/** True for a moment after `key` changes, with a drum roll. */
function useSuspense(key: string | null): boolean {
  const [revealed, setRevealed] = useState<string | null>(null);
  const play = useSfx();
  useEffect(() => {
    if (key === null) return;
    play("suspense");
    const id = window.setTimeout(() => setRevealed(key), SUSPENSE_MS);
    return () => window.clearTimeout(id);
  }, [key, play]);
  return key !== null && revealed !== key;
}

function Bubble({
  locale,
  userId,
  name,
  label,
  text,
  original,
}: {
  locale: SupportedLocale;
  userId: string;
  name: string;
  label: string;
  /** `null` while the page is still being held back. */
  text: string | null;
  /** What was really typed, when `text` is a translation of it. */
  original?: string | undefined;
}) {
  return (
    <div className="chain-msg">
      <PlayerAvatar className="chain-msg__avatar" userId={userId} name={name} locale={locale} />
      <div className="chain-msg__body">
        <span className="chain-msg__who">{label}</span>
        {text === null ? (
          <p className="chain-msg__bubble chain-msg__bubble--typing" aria-hidden="true">
            <i />
            <i />
            <i />
          </p>
        ) : (
          <>
            <p className="chain-msg__bubble">{text}</p>
            {original && original !== text ? (
              <span className="chain-msg__who">
                {defaultLocalizer.t(locale, "games.drawChain.original", { text: original })}
              </span>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function JudgePanel({
  locale,
  play,
  busy,
  onAct,
}: {
  locale: SupportedLocale;
  play: DrawChainView;
  busy: boolean;
  onAct: Act;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const judging = play.judging!;
  return (
    <div className="chain-judge">
      <p className="chain-judge__ask">
        {t(judging.isMine ? "games.drawChain.yourGuess" : "games.drawChain.judgeLabel")}
      </p>
      {judging.canVote ? (
        <div className="chain-judge__buttons" role="group" aria-label={t("games.drawChain.judgeLabel")}>
          {[true, false].map((matched) => (
            <button
              key={String(matched)}
              type="button"
              className={`party-btn ${judging.myVote === matched ? "party-btn--primary" : ""}`}
              aria-pressed={judging.myVote === matched}
              disabled={busy || !onAct}
              onClick={() => onAct?.({ type: "draw_chain_judge", matched })}
            >
              {t(matched ? "games.drawChain.matched" : "games.drawChain.derailed")}
            </button>
          ))}
        </div>
      ) : null}
      <span className="party-badge party-mono" role="status">
        {t("games.vote.progress", judging.progress)}
      </span>
    </div>
  );
}

function Verdict({
  locale,
  play,
  verdictKey,
}: {
  locale: SupportedLocale;
  play: DrawChainView;
  verdictKey: string;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const tally = play.tallies[verdictKey];
  const verdict = play.verdicts[verdictKey];
  const key =
    verdict === undefined
      ? "games.drawChain.undecided"
      : verdict
        ? "games.drawChain.matched"
        : "games.drawChain.derailed";
  return (
    <p className="chain-verdict" role="status">
      <span
        className={`party-badge ${
          verdict === undefined ? "" : verdict ? "party-badge--ok" : "party-badge--warn"
        }`}
      >
        {t(key)}
      </span>
      {tally ? <span className="party-muted">{t("games.drawChain.tally", { ...tally })}</span> : null}
    </p>
  );
}

export function ChainStory({
  locale,
  play,
  bookIndex,
  entries,
  busy = false,
  onAct,
}: {
  locale: SupportedLocale;
  play: DrawChainView;
  bookIndex: number;
  entries: DrawChainEntry[];
  busy?: boolean;
  onAct?: Act;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const live = play.phase === "reveal" && play.revealBookIndex === bookIndex;
  const newest = live ? entries[entries.length - 1] : undefined;
  const waiting = useSuspense(newest ? `${bookIndex}:${newest.step}` : null);
  const newestRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    if (newest) newestRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [newest?.step, waiting]);

  const held = (entry: DrawChainEntry | undefined) => waiting && entry === newest;
  const blocks = toBlocks(entries);

  return (
    <ol className={`chain-story ${live ? "chain-story--live" : ""}`}>
      {blocks.map((block, index) => {
        const { prompt, drawing, source, guess } = block;
        const key = guess ? `${bookIndex}:${guess.step}` : null;
        const judgingThis = key !== null && play.judging?.key === key && live;
        return (
          <li
            key={`${bookIndex}-${index}`}
            ref={index === blocks.length - 1 ? newestRef : undefined}
            className="chain-story__block"
          >
            {prompt ? (
              <Bubble
                locale={locale}
                userId={prompt.authorUserId}
                name={prompt.authorName}
                label={t("games.drawChain.wrote", { name: prompt.authorName })}
                text={held(prompt) ? null : chainText(locale, prompt.text, prompt.localized)}
                original={prompt.translated ? prompt.text : undefined}
              />
            ) : null}

            {drawing ? (
              <figure className="chain-quote">
                <figcaption className="chain-quote__head">
                  <strong>{t("games.drawChain.drewBy", { name: drawing.authorName })}</strong>
                  {source && !held(drawing) ? (
                    <span className="party-muted">
                      {t("games.drawChain.from", {
                        text: chainText(locale, source.text, source.localized),
                      })}
                    </span>
                  ) : null}
                </figcaption>
                {held(drawing) ? (
                  <div className="chain-quote__curtain" role="status">
                    {t("games.drawChain.suspense")}
                  </div>
                ) : (
                  <DrawingCanvas
                    locale={locale}
                    strokes={drawing.strokes}
                    editable={false}
                    compact
                    ariaLabel={t("games.drawGuess.canvasAria", { name: drawing.authorName })}
                  />
                )}
              </figure>
            ) : null}

            {guess ? (
              <>
                <Bubble
                  locale={locale}
                  userId={guess.authorUserId}
                  name={guess.authorName}
                  label={t(held(guess) ? "games.drawChain.suspense" : "games.drawChain.guessedBy", {
                    name: guess.authorName,
                  })}
                  text={held(guess) ? null : chainText(locale, guess.text, guess.localized)}
                  original={guess.translated ? guess.text : undefined}
                />
                {held(guess) ? null : judgingThis && play.judging!.open ? (
                  <JudgePanel locale={locale} play={play} busy={busy} onAct={onAct} />
                ) : key && play.tallies[key] ? (
                  <Verdict locale={locale} play={play} verdictKey={key} />
                ) : null}
              </>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
