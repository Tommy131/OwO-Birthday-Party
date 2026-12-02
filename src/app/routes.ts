/** Every page has its own address, so reload, back and forward keep the player where they were. */
import type { ModuleId } from "@core/registry/moduleRegistry";

export const MODULE_PATHS: Record<ModuleId, string> = {
  lobby: "/",
  "photo-wall": "/photos",
  "party-games": "/games",
  artworks: "/artworks",
  "tv-stage": "/tv",
  feedback: "/feedback",
  invitations: "/invitations",
  settings: "/settings",
};

export function moduleFromPath(pathname: string): ModuleId {
  const path = pathname.replace(/\/+$/, "") || "/";
  const match = (Object.entries(MODULE_PATHS) as Array<[ModuleId, string]>).find(
    ([, modulePath]) => modulePath === path
  );
  return match?.[0] ?? "lobby";
}

export function extractCode(pathname: string, prefix: "invite" | "join"): string | null {
  const match = new RegExp(`^/${prefix}/([A-Za-z0-9_-]+)`).exec(pathname);
  return match?.[1] ?? null;
}
