import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RoomMember } from "@domain/types";
import {
  PlayerAvatar,
  PlayerDirectoryProvider,
} from "../../../src/modules/party-games/components/PlayerAvatar";

const member = (userId: string, avatarUrl: string | null): RoomMember => ({
  userId,
  username: userId,
  displayName: userId,
  avatarUrl,
  role: "guest",
  preferredLocale: "en",
  joinedAt: "2026-12-01T00:00:00.000Z",
});

function render(opts: { avatar: string | null; asset?: string; online?: boolean; name?: string }) {
  return renderToStaticMarkup(
    <PlayerDirectoryProvider
      members={[member("u1", opts.avatar)]}
      onlineIds={opts.online === false ? [] : ["u1"]}
    >
      <PlayerAvatar userId="u1" name={opts.name ?? "mia"} locale="en" assetUrl={opts.asset} />
    </PlayerDirectoryProvider>
  );
}

describe("PlayerAvatar", () => {
  it("prefers the SSO picture over game artwork", () => {
    const html = render({ avatar: "https://sso.example/me.png", asset: "/assets/card.webp" });
    expect(html).toContain("https://sso.example/me.png");
    expect(html).not.toContain("/assets/card.webp");
    expect(html).toContain('referrerPolicy="no-referrer"');
  });

  it("uses the game artwork the caller allows when there is no SSO picture", () => {
    const html = render({ avatar: null, asset: "/assets/card-back.webp" });
    expect(html).toContain("/assets/card-back.webp");
  });

  it("falls back to the first letter of the name", () => {
    const html = render({ avatar: null, name: "mia" });
    expect(html).not.toContain("<img");
    expect(html).toContain(">M<");
    expect(render({ avatar: null, name: "  " })).toContain(">?<");
  });

  it("marks players without a connection as offline", () => {
    expect(render({ avatar: null, online: false })).toContain("player-avatar--offline");
    expect(render({ avatar: null, online: true })).not.toContain("player-avatar--offline");
  });
});
