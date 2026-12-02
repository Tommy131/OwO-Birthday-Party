/** Paints the keepsake pictures in the browser; nothing is rendered on the server. */
import type { DrawingStroke } from "@domain/drawing";
import type { DrawChainView, DrawGuessView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { wildestBook, wrapText } from "../domain/keepsake";
import { drawStrokesOnContext } from "./DrawingCanvas";

const WIDTH = 900;
const PADDING = 48;
/** A printed card: the same colours whatever theme the phone is in. */
const PAPER = "#fff9f4";
const INK = "#2b1a22";
const MUTED = "#6d5160";
const BERRY = "#be123c";
const FONT = '"Noto Sans SC", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif';

type Block =
  | { kind: "text"; text: string; size: number; color: string; bold?: boolean }
  | { kind: "drawing"; strokes: DrawingStroke[] }
  | { kind: "gap" };

export interface Poster {
  dataUrl: string;
  width: number;
  height: number;
}

function paint(blocks: Block[]): Poster {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  const inner = WIDTH - PADDING * 2;
  const drawingHeight = Math.round((inner * 3) / 4);
  const font = (size: number, bold?: boolean) => `${bold ? "700 " : ""}${size}px ${FONT}`;

  const laid = blocks.map((block) => {
    if (block.kind === "gap") return { block, lines: [], height: 24 };
    if (block.kind === "drawing") return { block, lines: [], height: drawingHeight + 12 };
    ctx.font = font(block.size, block.bold);
    const lines = wrapText(block.text, inner, (part) => ctx.measureText(part).width);
    return { block, lines, height: lines.length * Math.round(block.size * 1.4) };
  });

  canvas.width = WIDTH;
  canvas.height = PADDING * 2 + laid.reduce((sum, item) => sum + item.height, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = "top";

  let y = PADDING;
  for (const { block, lines, height } of laid) {
    if (block.kind === "text") {
      ctx.font = font(block.size, block.bold);
      ctx.fillStyle = block.color;
      lines.forEach((line, i) => ctx.fillText(line, PADDING, y + i * Math.round(block.size * 1.4)));
    } else if (block.kind === "drawing") {
      const sheet = document.createElement("canvas");
      sheet.width = inner;
      sheet.height = drawingHeight;
      const pen = sheet.getContext("2d");
      if (pen) {
        drawStrokesOnContext(pen, sheet.width, sheet.height, block.strokes);
        ctx.drawImage(sheet, PADDING, y);
        ctx.strokeStyle = MUTED;
        ctx.strokeRect(PADDING, y, inner, drawingHeight);
      }
    }
    y += height;
  }
  return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
}

const heading = (text: string): Block => ({ kind: "text", text, size: 44, color: BERRY, bold: true });

export function awardsPoster(locale: SupportedLocale, play: DrawGuessView | DrawChainView): Poster {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const awards = play.awards!;
  const best = play.gallery?.entries.find((e) => awards.bestEntryIds.includes(e.id));
  return paint([
    heading(t("games.keepsake.awardsCaption")),
    { kind: "gap" },
    ...awards.headline.flatMap((award): Block[] => [
      { kind: "text", text: t(`games.awards.headline.${award.id}`), size: 24, color: MUTED },
      { kind: "text", text: award.names.join(" · "), size: 34, color: INK, bold: true },
    ]),
    { kind: "gap" },
    ...(best ? [{ kind: "drawing", strokes: best.strokes } as Block, { kind: "gap" } as Block] : []),
    ...awards.titles.map(
      (winner): Block => ({
        kind: "text",
        text: `${winner.name} · ${t(`games.awards.title.${winner.title}`)}`,
        size: 28,
        color: INK,
      })
    ),
  ]);
}

export function storyPoster(locale: SupportedLocale, play: DrawChainView): Poster | null {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const book = wildestBook(play);
  if (!book) return null;
  return paint([
    heading(t("games.keepsake.storyCaption")),
    ...book.entries.flatMap((entry): Block[] =>
      entry.kind === "drawing"
        ? [
            { kind: "gap" },
            {
              kind: "text",
              text: t("games.drawChain.drewBy", { name: entry.authorName }),
              size: 24,
              color: MUTED,
            },
            { kind: "drawing", strokes: entry.strokes },
          ]
        : [
            { kind: "gap" },
            {
              kind: "text",
              text: t(entry.step === 1 ? "games.drawChain.wrote" : "games.drawChain.guessedBy", {
                name: entry.authorName,
              }),
              size: 24,
              color: MUTED,
            },
            {
              kind: "text",
              text: entry.localized
                ? defaultLocalizer.pick(entry.localized, locale)
                : entry.text,
              size: 36,
              color: INK,
              bold: true,
            },
          ]
    ),
  ]);
}
