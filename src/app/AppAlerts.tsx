/** Messages that must reach the player wherever they are in the app. */
import { useEffect, useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import type { OpenLobby } from "./useOpenLobby";
import type { WakeCue } from "./useWakeCue";

/** Short drops reconnect on their own and are not worth a banner. */
const OFFLINE_GRACE_MS = 2500;

function useSustained(active: boolean, delayMs: number): boolean {
  const [sustained, setSustained] = useState(false);
  useEffect(() => {
    if (!active) {
      setSustained(false);
      return;
    }
    const id = window.setTimeout(() => setSustained(true), delayMs);
    return () => window.clearTimeout(id);
  }, [active, delayMs]);
  return sustained;
}

export function AppAlerts({
  locale,
  disconnected,
  onGamesPage,
  wake,
  lobby,
  onDismissLobby,
  onOpenGames,
}: {
  locale: SupportedLocale;
  disconnected: boolean;
  onGamesPage: boolean;
  wake: WakeCue;
  lobby: OpenLobby | null;
  onDismissLobby: () => void;
  onOpenGames: () => void;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const offline = useSustained(disconnected, OFFLINE_GRACE_MS);
  const { pending, acknowledge } = wake;

  // Opening the games page is looking.
  useEffect(() => {
    if (onGamesPage && pending) acknowledge();
  }, [onGamesPage, pending, acknowledge]);

  return (
    <>
      {wake.flashing ? <div className="wake-flash" aria-hidden="true" /> : null}
      <div className="app-alerts" role="status">
        {offline ? (
          <div className="app-alert app-alert--warn">
            <span>📡 {t("app.reconnecting")}</span>
          </div>
        ) : null}
        {pending && !onGamesPage ? (
          <div className="app-alert app-alert--turn">
            <strong>🔔 {t("app.wakeTitle")}</strong>
            <button type="button" className="party-btn party-btn--primary" onClick={onOpenGames}>
              {t("app.openGames")}
            </button>
          </div>
        ) : null}
        {lobby && !onGamesPage ? (
          <div className="app-alert">
            <span>
              🎲 {t("app.lobbyOpen", { game: t(GAME_TITLE_KEYS[lobby.kind]) })}
            </span>
            <button type="button" className="party-btn party-btn--primary" onClick={onOpenGames}>
              {t("app.joinNow")}
            </button>
            <button type="button" className="party-btn" onClick={onDismissLobby}>
              {t("app.later")}
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
