import { describe, expect, it } from "vitest";
import { wildestBook, wrapText } from "../../../src/modules/party-games/domain/keepsake.js";
import type { DrawChainView } from "../../../src/domain/gameViews.js";

const book = (bookIndex: number) => ({
  bookIndex,
  ownerUserId: "u",
  ownerName: "U",
  entries: [
    { kind: "drawing" as const, step: 2, authorUserId: "u", authorName: "U", strokes: [] },
  ],
});

describe("keepsake pictures", () => {
  it("picks the book with the most 'off the rails' votes", () => {
    const play = {
      revealedBooks: [book(0), book(1), book(2)],
      tallies: { "0:2": { yes: 3, no: 0 }, "1:2": { yes: 0, no: 3 }, "2:2": { yes: 1, no: 2 } },
    } as unknown as DrawChainView;
    expect(wildestBook(play)?.bookIndex).toBe(1);
  });

  it("wraps words with spaces and Chinese without them", () => {
    const widthOf = (part: string) => part.length;
    expect(wrapText("one two three", 7, widthOf)).toEqual(["one two", "three"]);
    expect(wrapText("一二三四五", 2, widthOf)).toEqual(["一二", "三四", "五"]);
    expect(wrapText("abcdefgh", 3, widthOf)).toEqual(["abc", "def", "gh"]);
  });
});
