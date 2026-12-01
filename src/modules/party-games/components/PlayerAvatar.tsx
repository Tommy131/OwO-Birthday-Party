import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { RoomMember, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";

/** Who the room knows: SSO pictures and who currently has a connection. */
export interface PlayerDirectory {
  avatarOf(userId: string): string | null;
  isOnline(userId: string): boolean;
}

const EMPTY_DIRECTORY: PlayerDirectory = { avatarOf: () => null, isOnline: () => true };

const PlayerDirectoryContext = createContext<PlayerDirectory>(EMPTY_DIRECTORY);

export function PlayerDirectoryProvider({
  members,
  onlineIds,
  children,
}: {
  members: readonly RoomMember[];
  onlineIds: readonly string[];
  children: ReactNode;
}) {
  const pictures = new Map(members.map((m) => [m.userId, m.avatarUrl ?? null]));
  const online = new Set(onlineIds);
  const directory: PlayerDirectory = {
    avatarOf: (userId) => pictures.get(userId) ?? null,
    isOnline: (userId) => online.has(userId),
  };
  return (
    <PlayerDirectoryContext.Provider value={directory}>{children}</PlayerDirectoryContext.Provider>
  );
}

export function usePlayerDirectory(): PlayerDirectory {
  return useContext(PlayerDirectoryContext);
}

interface PlayerAvatarProps {
  userId: string;
  name: string;
  locale: SupportedLocale;
  /**
   * Game artwork used when the player has no SSO picture. The caller decides what may be shown:
   * the player's own role card for themselves, a neutral card back for everybody else, so the
   * picture never gives a role away.
   */
  assetUrl?: string | null | undefined;
  /** Seat colour behind the initial. */
  color?: string | undefined;
  dead?: boolean | undefined;
  className?: string | undefined;
  /** Replaces the initial, e.g. a skull for a dead player. */
  glyph?: string | undefined;
}

type Source = "sso" | "asset" | "letter";

/**
 * Picture, in this order: the SSO profile picture, the game artwork the caller allows, the first
 * letter of the name. A picture that fails to load falls through to the next one.
 */
export function PlayerAvatar({
  userId,
  name,
  locale,
  assetUrl,
  color,
  dead,
  className,
  glyph,
}: PlayerAvatarProps) {
  const directory = usePlayerDirectory();
  const ssoUrl = directory.avatarOf(userId);
  const online = directory.isOnline(userId);
  const [failed, setFailed] = useState<ReadonlySet<Source>>(new Set());
  useEffect(() => setFailed(new Set()), [ssoUrl, assetUrl]);

  const fail = (source: Source) => setFailed((prev) => new Set(prev).add(source));
  const source: Source =
    ssoUrl && !failed.has("sso") ? "sso" : assetUrl && !failed.has("asset") ? "asset" : "letter";
  const url = source === "sso" ? ssoUrl : source === "asset" ? assetUrl : null;
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const style: CSSProperties | undefined = source === "letter" && color ? { background: color } : undefined;

  return (
    <span
      className={[
        "player-avatar",
        `player-avatar--${source}`,
        dead ? "player-avatar--dead" : "",
        online ? "" : "player-avatar--offline",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={style}
      title={online ? undefined : defaultLocalizer.t(locale, "games.offlineSkipped")}
    >
      {url ? (
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => fail(source)}
        />
      ) : (
        <span aria-hidden="true">{glyph ?? initial}</span>
      )}
      {online ? null : (
        <span className="player-avatar__status" role="img" aria-label={defaultLocalizer.t(locale, "lobby.offline")} />
      )}
    </span>
  );
}
