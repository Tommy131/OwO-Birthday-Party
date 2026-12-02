/** What goes on the keepsake pictures of a finished drawing match. */
import type { DrawChainBookView, DrawChainView } from "@domain/gameViews";

/** The book whose guesses the room most often called off the rails. */
export function wildestBook(play: DrawChainView): DrawChainBookView | null {
  const offVotes = (book: DrawChainBookView) =>
    book.entries.reduce(
      (sum, entry) => sum + (play.tallies[`${book.bookIndex}:${entry.step}`]?.no ?? 0),
      0
    );
  const told = play.revealedBooks.filter((book) =>
    book.entries.some((entry) => entry.kind === "drawing")
  );
  return told.reduce<DrawChainBookView | null>(
    (best, book) => (!best || offVotes(book) > offVotes(best) ? book : best),
    null
  );
}

/** Breaks text to a width; works for languages with and without spaces between words. */
export function wrapText(
  text: string,
  maxWidth: number,
  widthOf: (part: string) => number
): string[] {
  const lines: string[] = [];
  let line = "";
  // Words stay whole where there are spaces; Chinese breaks between any two characters.
  for (const part of text.match(/\p{Script=Han}|[^\s\p{Script=Han}]+\s*|\s+/gu) ?? []) {
    if (line && widthOf((line + part).trimEnd()) > maxWidth) {
      lines.push(line.trimEnd());
      line = "";
    }
    line += part;
    // A single word longer than the line is cut.
    while (line.length > 1 && widthOf(line.trimEnd()) > maxWidth) {
      let cut = line.length - 1;
      while (cut > 1 && widthOf(line.slice(0, cut)) > maxWidth) cut -= 1;
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}
