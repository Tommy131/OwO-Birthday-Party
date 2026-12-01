import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { GAME_BGM_TRACKS, type GameBgmTrackId } from "@modules/party-games/domain/gameAssets";
import type { GameAudio } from "./useGameAudio";

export function GameAudioBar({
  locale,
  trackId,
  audio,
}: {
  locale: SupportedLocale;
  trackId: GameBgmTrackId;
  audio: GameAudio;
}) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const chip = (active: boolean) => `party-chip ${active ? "party-chip--active" : ""}`;
  return (
    <div className="game-audio-bar">
      <div className="party-row">
        <span className="party-badge party-badge--ok">{t(GAME_BGM_TRACKS[trackId].titleKey)}</span>
      </div>
      <div className="party-row">
        <button type="button" className={chip(audio.playing)} onClick={audio.togglePlaying}>
          {t(audio.playing ? "games.bgmPause" : "games.bgmPlay")}
        </button>
        <button type="button" className={chip(audio.muted)} onClick={audio.toggleMuted}>
          {t(audio.muted ? "games.bgmUnmute" : "games.bgmMute")}
        </button>
        <button type="button" className={chip(audio.sfxEnabled)} onClick={audio.toggleSfx}>
          {t(audio.sfxEnabled ? "games.bgmSfxOn" : "games.bgmSfxOff")}
        </button>
        <input
          type="range"
          className="game-audio-slider"
          min={0}
          max={1}
          step={0.05}
          value={audio.volume}
          aria-label={t("games.bgmVolume")}
          onChange={(e) => audio.setVolume(Number(e.target.value))}
        />
      </div>
    </div>
  );
}
