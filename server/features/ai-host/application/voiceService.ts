/**
 * Cached speech. One clip is synthesized at a time (the gateway queues anyway): requests from
 * people waiting go first, preparation runs behind them.
 */
import type { GameKind, GameView } from "../../../../src/domain/gameViews.js";
import { spokenParts, type SpokenPart } from "../../../../src/domain/narration.js";
import { translate, type Dictionaries } from "../../../framework/localeText.js";
import type { Logger } from "../../../framework/logger.js";
import type { SupportedLocale } from "../../auth/domain/types.js";
import type { LocalTtsPort } from "../domain/ports.js";
import { spokenForm } from "../domain/spokenForm.js";
import {
  matchParts,
  staticParts,
  tutorialPages,
  type CatalogContent,
  type PlayerLimitsByKind,
} from "../domain/voiceCatalog.js";
import { clipId, type VoiceClipStore } from "../infrastructure/voiceClipStore.js";

export interface SpokenSegment {
  text: string;
  /** `null`: no clip (yet), the client reads the text with the browser's voice. */
  url: string | null;
}

export interface PrewarmStatus {
  running: boolean;
  total: number;
  done: number;
  failed: number;
  /** Sentences that need no player names: how many there are, and how many have a clip. */
  expected: number;
  ready: number;
}

/** One "prepare" run, kept in memory. */
type PrewarmRun = Pick<PrewarmStatus, "running" | "total" | "done" | "failed">;

export interface VoiceDeps {
  tts: LocalTtsPort;
  store: VoiceClipStore;
  dictionaries: () => Dictionaries;
  content: () => CatalogContent;
  limits: () => PlayerLimitsByKind[];
  logger: Logger;
  /** How long someone waiting for a sentence is kept before the browser voice takes over. */
  waitMs: number;
}

const LOCALES: readonly SupportedLocale[] = ["en", "zh-CN", "de", "id"];
/** Preparation is not waited for, so a slow first model load may take its time. */
const BACKGROUND_TIMEOUT_MS = 60_000;
const RETRY_AFTER_MS = 60_000;
const MAX_TEXT = 600;

export const clipUrl = (id: string) => `/api/voice/clips/${id}.wav`;

interface Job {
  id: string;
  text: string;
  locale: SupportedLocale;
  urgent: boolean;
  /** The store's epoch when the job was asked for. */
  epoch: string;
  settle: Array<(ok: boolean) => void>;
}

export class VoiceService {
  private readonly queue: Job[] = [];
  private readonly pending = new Map<string, Job>();
  private readonly failedAt = new Map<string, number>();
  private busy = false;
  private closed = false;
  private warmup: PrewarmRun = { running: false, total: 0, done: 0, failed: 0 };

  constructor(private readonly deps: VoiceDeps) {}

  render(part: SpokenPart, locale: SupportedLocale): string {
    if ("text" in part) return part.text[locale] ?? part.text.en ?? "";
    return translate(this.deps.dictionaries(), locale, part.key, part.params);
  }

  /** The sentences for the current moment of a match, from its public view. */
  matchSegments(game: GameView, locale: SupportedLocale): Promise<SpokenSegment[]> {
    return this.segments(
      spokenParts(game).map((part) => this.render(part, locale)),
      locale
    );
  }

  tutorialSegments(
    kind: GameKind,
    step: string,
    locale: SupportedLocale
  ): Promise<SpokenSegment[]> | null {
    const page = this.pages().find((p) => p.bodyKey === `tutorial.${kind}.${step}.body`);
    return page ? this.segments([this.pageText(page, locale)], locale) : null;
  }

  async segments(texts: string[], locale: SupportedLocale): Promise<SpokenSegment[]> {
    return Promise.all(
      texts
        .map((text) => text.trim().slice(0, MAX_TEXT))
        .filter(Boolean)
        .map(async (text) => ({ text, url: await this.clipWithin(text, locale) }))
    );
  }

  findClip(id: string): string | null {
    return this.deps.store.find(id);
  }

  status(): PrewarmStatus {
    const wanted = this.staticSentences();
    const ready = wanted.filter(({ text, locale }) => {
      const id = this.identify(text, locale)?.id;
      return id !== undefined && this.deps.store.find(id) !== null;
    }).length;
    return { ...this.warmup, expected: wanted.length, ready };
  }

  /** Prepares everything that needs no player names. Already cached clips are skipped. */
  prewarmStatic(): PrewarmStatus {
    if (this.warmup.running) return this.status();
    const wanted = this.staticSentences();
    const run = { running: wanted.length > 0, total: wanted.length, done: 0, failed: 0 };
    this.warmup = run;
    for (const { text, locale } of wanted) {
      // A cleared run is no longer shown, so late answers cannot disturb the next one.
      void this.request(text, locale, false).then((url) => {
        if (url) run.done += 1;
        else run.failed += 1;
        run.running = run.done + run.failed < run.total;
      });
    }
    return this.status();
  }

  /** Prepares the sentences naming this match's players, in the languages that will hear them. */
  prewarmMatch(
    kind: GameKind,
    names: readonly string[],
    drawRounds: number,
    locales: ReadonlySet<SupportedLocale>
  ): void {
    for (const part of matchParts(kind, names, drawRounds)) {
      for (const locale of locales) void this.request(this.render(part, locale), locale, false);
    }
  }

  prewarmText(text: string, locale: SupportedLocale): void {
    void this.request(text.trim().slice(0, MAX_TEXT), locale, false);
  }

  /** Throws away every clip, including what is still waiting to be made. */
  clear(): number {
    for (const job of this.queue.splice(0)) this.finish(job, false);
    this.pending.clear();
    this.failedAt.clear();
    this.warmup = { running: false, total: 0, done: 0, failed: 0 };
    return this.deps.store.clear();
  }

  close(): void {
    this.closed = true;
    for (const job of this.queue.splice(0)) this.finish(job, false);
  }

  private staticSentences(): Array<{ text: string; locale: SupportedLocale }> {
    const parts = staticParts(this.deps.content());
    const pages = this.pages();
    return LOCALES.flatMap((locale) =>
      [
        ...parts.map((part) => this.render(part, locale)),
        ...pages.map((page) => this.pageText(page, locale)),
      ].map((text) => ({ text: text.trim().slice(0, MAX_TEXT), locale }))
    ).filter((item) => item.text && this.deps.tts.voiceFor(item.locale));
  }

  /** The clip a sentence is kept as; `null` when no voice would read it. */
  private identify(written: string, locale: SupportedLocale) {
    // Numbers become words before hashing too, so clips with garbled digits are not reused.
    const text = spokenForm(written, locale);
    const voice = this.deps.tts.voiceFor(locale);
    if (!voice || !text) return null;
    const epoch = this.deps.store.epoch();
    return { id: clipId(epoch ? `${voice}#${epoch}` : voice, locale, text), text, epoch };
  }

  private pages() {
    return tutorialPages(Object.keys(this.deps.dictionaries().en), this.deps.limits());
  }

  private pageText(page: ReturnType<VoiceService["pages"]>[number], locale: SupportedLocale) {
    const dictionaries = this.deps.dictionaries();
    const title = translate(dictionaries, locale, page.titleKey);
    return `${title}. ${translate(dictionaries, locale, page.bodyKey, page.params)}`;
  }

  private clipWithin(text: string, locale: SupportedLocale): Promise<string | null> {
    const clip = this.request(text, locale, true);
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), this.deps.waitMs);
      timer.unref();
    });
    return Promise.race([clip, timeout]).finally(() => clearTimeout(timer));
  }

  /** Resolves with the clip's URL once it exists, or `null` when it cannot be made. */
  private request(
    written: string,
    locale: SupportedLocale,
    urgent: boolean
  ): Promise<string | null> {
    const clip = this.identify(written, locale);
    if (!clip || this.closed) return Promise.resolve(null);
    const { id, text, epoch } = clip;
    if (this.deps.store.find(id)) return Promise.resolve(clipUrl(id));
    if (Date.now() - (this.failedAt.get(id) ?? -RETRY_AFTER_MS) < RETRY_AFTER_MS) {
      return Promise.resolve(null);
    }

    let job = this.pending.get(id);
    if (!job) {
      job = { id, text, locale, urgent, epoch, settle: [] };
      this.pending.set(id, job);
      this.queue.push(job);
    }
    job.urgent ||= urgent;
    const target = job;
    const result = new Promise<string | null>((resolve) => {
      target.settle.push((ok) => resolve(ok ? clipUrl(id) : null));
    });
    void this.work();
    return result;
  }

  private async work(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (;;) {
        const urgent = this.queue.findIndex((job) => job.urgent);
        const [job] = this.queue.splice(urgent < 0 ? 0 : urgent, 1);
        if (!job) return;
        this.finish(job, await this.synthesize(job));
      }
    } finally {
      this.busy = false;
    }
  }

  private async synthesize(job: Job): Promise<boolean> {
    try {
      const result = await this.deps.tts.synthesize(job.text, job.locale, {
        timeoutMs: BACKGROUND_TIMEOUT_MS,
      });
      // Cleared while it was being made: the old clip is not wanted any more.
      if (job.epoch !== this.deps.store.epoch()) return false;
      if (result.mode === "cosyvoice-audio" && result.audioBase64) {
        this.deps.store.save(job.id, Buffer.from(result.audioBase64, "base64"));
        return true;
      }
    } catch (error) {
      this.deps.logger.warn("Voice clip could not be made", {
        reason: error instanceof Error ? error.message : String(error),
      });
    }
    this.failedAt.set(job.id, Date.now());
    return false;
  }

  private finish(job: Job, ok: boolean): void {
    this.pending.delete(job.id);
    for (const settle of job.settle) settle(ok);
  }
}
