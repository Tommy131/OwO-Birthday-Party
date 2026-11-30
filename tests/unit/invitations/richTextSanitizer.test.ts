import { describe, expect, it } from "vitest";
import { sanitizeRichHtml, stripHtmlToText } from "@domain/sanitizeRichHtml";

describe("sanitizeRichHtml", () => {
  it("preserves safe formatting tags allowed for birthday host notes", () => {
    const raw =
      "<h3>Dress Code</h3><p>Wear <strong>bright colors</strong> or <em>party hats</em> and <u>warm smiles</u>.</p><ul><li>Doors open at 19:00</li><li>Cake at 21:00</li></ul><blockquote>See you soon!</blockquote>";
    const cleaned = sanitizeRichHtml(raw);
    expect(cleaned).toContain("<h3>Dress Code</h3>");
    expect(cleaned).toContain("<strong>bright colors</strong>");
    expect(cleaned).toContain("<em>party hats</em>");
    expect(cleaned).toContain("<u>warm smiles</u>");
    expect(cleaned).toContain("<ul><li>Doors open at 19:00</li><li>Cake at 21:00</li></ul>");
    expect(cleaned).toContain("<blockquote>See you soon!</blockquote>");
  });

  it("strips dangerous tags, event handlers, javascript URIs, and attributes", () => {
    const dirty =
      '<p class="evil" onclick="alert(1)">Hello<script>fetch("https://evil.test")</script><img src="x" onerror="xss()" /><a href="javascript:alert(2)">link</a></p>';
    const cleaned = sanitizeRichHtml(dirty);
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("onclick");
    expect(cleaned).not.toContain("onerror");
    expect(cleaned).not.toContain("javascript:");
    expect(cleaned).not.toContain("<img");
    expect(cleaned).not.toContain("class=");
    expect(cleaned).toContain("<p>Hello");
  });

  it("extracts readable plain text via stripHtmlToText", () => {
    const html = "<p><strong>Party</strong><br>Tonight with friends</p>";
    expect(stripHtmlToText(html)).toBe("Party\nTonight with friends");
  });
});
