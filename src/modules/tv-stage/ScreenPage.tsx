/**
 * What the designated screen account sees: one full-screen page for the television. Nothing to
 * operate besides starting it; the host steers it from their phone.
 */
import { useEffect, useRef, useState } from "react";
import { DEFAULT_SCREEN_STATE } from "@domain/screen";
import { defaultLocalizer } from "@core/i18n/localizer";
import { getSharedAudio } from "@core/audio/sharedAudio";
import { unlockVoice } from "@core/audio/voicePlayer";
import { useCountdown } from "@core/ui/useCountdown";
import { apiSend } from "@app/apiClient";
import type { LiveRoom } from "@app/useLiveRoom";
import { useNarration } from "@app/useNarration";
import { countPresent } from "@modules/countdown/cakeSlices";
import { useCakeTime } from "@modules/countdown/useCakeTime";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { GameEffectLayer } from "@modules/party-games/components/GameEffectLayer";
import { SharedScreen } from "@modules/party-games/components/useSfx";
import { useGameEffects } from "@modules/party-games/components/useGameEffects";
import { useGameSession } from "@modules/party-games/useGameSession";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";
import { DanmakuLayer } from "./DanmakuLayer";
import { ScreenMusicCard } from "./ScreenMusicCard";
import { TvPresentation } from "./TvPresentation";
import { KaraokeStage } from "./KaraokeStage";
import { useSlideshow } from "./useSlideshow";
import { useWakeLock } from "./useWakeLock";

const HEARTBEAT_MS = 10_000;

interface ScreenPageProps {
  live: LiveRoom;
  wall: PhotoWall;
  player: SharedPlayer;
  onSignOut: () => void;
}

export function ScreenPage({ live, wall, player, onSignOut }: ScreenPageProps) {
  const state = player.screen?.state ?? DEFAULT_SCREEN_STATE;
  const locale = state.locale;
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const [started, setStarted] = useState(false);
  const roomCode = live.room?.code ?? null;
  const slides = useSlideshow(wall, state.slideshow);
  const cake = useCakeTime(live.bus);
  const remaining = useCountdown(cake.cakeTimeUtc);
  const { data } = useGameSession(roomCode ?? "", live.bus, { audience: true });
  const game = data?.games.find((g) => g.stage === "playing") ?? data?.game ?? null;
  const effect = useGameEffects(
    game,
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useNarration({
    roomCode: roomCode ?? "",
    game,
    locale,
    active: started && state.narration,
  });
  useWakeLock(started);

  // Phones go quiet only while this screen is on and reading.
  useEffect(() => {
    const report = () =>
      void apiSend("/api/screen/heartbeat", "POST", { reading: started && state.narration });
    report();
    const timer = window.setInterval(report, HEARTBEAT_MS);
    return () => window.clearInterval(timer);
  }, [started, state.narration]);

  const seqRef = useRef(state.slideSeq);
  const nextRef = useRef(slides.next);
  nextRef.current = slides.next;
  useEffect(() => {
    if (state.slideSeq !== seqRef.current) {
      seqRef.current = state.slideSeq;
      nextRef.current();
    }
  }, [state.slideSeq]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const start = () => {
    // All inside the tap: sound, fullscreen and the wake lock need a user gesture.
    unlockVoice();
    void getSharedAudio()
      ?.resume()
      .catch(() => {});
    void document.documentElement.requestFullscreen?.().catch(() => {});
    setStarted(true);
  };

  return (
    <SharedScreen.Provider value={true}>
      <main className="screen-page">
        <h1 className="party-visually-hidden">{t("screen.title")}</h1>
        <GameEffectLayer locale={locale} effect={effect} />
        {roomCode ? (
          <TvPresentation
            locale={locale}
            roomCode={roomCode}
            bus={live.bus}
            game={game}
            photo={slides.current}
            flying={slides.flying}
            remaining={remaining}
            present={countPresent(
              live.members.map((m) => m.userId),
              live.onlineIds
            )}
            danmu={[]}
            mode={state.mode}
            music={<ScreenMusicCard locale={locale} player={player} />}
            jam={player.state?.jam ?? null}
            song={player.screen?.nowPlaying ?? null}
            songRequests={player.screen?.requestsOpen ?? false}
            karaoke={<KaraokeStage locale={locale} player={player} />}
            wishList={false}
            overlay={
              state.danmu ? (
                <DanmakuLayer locale={locale} danmu={wall.danmu} speed={state.danmuSpeed} />
              ) : null
            }
            exit={null}
          />
        ) : (
          <section className="party-card screen-page__rooms">
            <h2 className="party-h2">{t("screen.waitingRoom")}</h2>
            <div className="party-row">
              {live.openRooms.map((room) => (
                <button
                  key={room.code}
                  type="button"
                  className="party-btn party-btn--primary"
                  onClick={() => void live.join(room.code)}
                >
                  {room.name}
                </button>
              ))}
            </div>
          </section>
        )}
        {!started ? (
          <div className="screen-page__start">
            <button type="button" className="party-btn party-btn--primary" onClick={start}>
              {t("screen.start")}
            </button>
            <button type="button" className="party-btn" onClick={onSignOut}>
              {t("screen.signOut")}
            </button>
          </div>
        ) : null}
      </main>
    </SharedScreen.Provider>
  );
}
