import {
  GAME_BGM_TRACKS,
  GAME_SFX_CLIPS,
  type GameBgmTrackId,
  type GameSfxId,
} from "@modules/party-games/domain/gameAssets";

export class GameAudioEngine {
  private bgmAudio: HTMLAudioElement | null = null;
  private currentTrackId: GameBgmTrackId | null = null;
  private playing = false;
  private muted = false;
  private sfxEnabled = true;
  private volume = 0.45;
  private fadeTimer: number | null = null;

  private get effectiveVolume(): number {
    return this.muted ? 0 : this.volume;
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer !== null && typeof window !== "undefined") {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private createLoopElement(url: string): HTMLAudioElement | null {
    if (typeof Audio === "undefined") {
      return null;
    }
    const audio = new Audio(url);
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    return audio;
  }

  private fadeToVolume(audio: HTMLAudioElement, target: number, onDone?: () => void): void {
    this.clearFadeTimer();
    if (typeof window === "undefined") {
      audio.volume = target;
      onDone?.();
      return;
    }
    const startVol = audio.volume;
    const steps = 8;
    let step = 0;
    this.fadeTimer = window.setInterval(() => {
      step += 1;
      const ratio = step / steps;
      audio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * ratio));
      if (step >= steps) {
        this.clearFadeTimer();
        audio.volume = target;
        onDone?.();
      }
    }, 45);
  }

  public setTrack(trackId: GameBgmTrackId): void {
    if (this.currentTrackId === trackId) {
      return;
    }
    this.currentTrackId = trackId;
    const trackMeta = GAME_BGM_TRACKS[trackId];
    if (!trackMeta) {
      return;
    }

    const oldAudio = this.bgmAudio;
    const nextAudio = this.createLoopElement(trackMeta.url);
    this.bgmAudio = nextAudio;

    if (oldAudio) {
      oldAudio.pause();
      oldAudio.src = "";
    }

    if (nextAudio && this.playing && !this.muted) {
      nextAudio
        .play()
        .then(() => {
          this.fadeToVolume(nextAudio, this.effectiveVolume);
        })
        .catch(() => {
          // Browser autoplay may require user gesture first; ignore silently
        });
    }
  }

  public setPlaying(playing: boolean): void {
    this.playing = playing;
    if (!this.bgmAudio) {
      return;
    }
    if (playing) {
      this.bgmAudio
        .play()
        .then(() => {
          if (this.bgmAudio) {
            this.fadeToVolume(this.bgmAudio, this.effectiveVolume);
          }
        })
        .catch(() => {
          // Autoplay blocked prior to gesture
        });
    } else {
      const targetAudio = this.bgmAudio;
      this.fadeToVolume(targetAudio, 0, () => {
        targetAudio.pause();
      });
    }
  }

  public unlockOnGesture(): void {
    if (!this.playing) {
      this.setPlaying(true);
    } else if (this.bgmAudio && this.bgmAudio.paused) {
      this.setPlaying(true);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.bgmAudio && !this.fadeTimer) {
      this.bgmAudio.volume = this.effectiveVolume;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgmAudio) {
      this.bgmAudio.volume = this.effectiveVolume;
      if (!muted && this.playing && this.bgmAudio.paused) {
        this.bgmAudio.play().catch(() => {});
      }
    }
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
  }

  public playSfx(sfxId: GameSfxId): void {
    if (!this.sfxEnabled || this.muted || typeof Audio === "undefined") {
      return;
    }
    const url = GAME_SFX_CLIPS[sfxId];
    if (!url) {
      return;
    }
    try {
      const clip = new Audio(url);
      clip.volume = Math.min(1, Math.max(0.2, this.volume + 0.25));
      clip.play().catch(() => {});
    } catch {
      // ignore playback failure
    }
  }

  public dispose(): void {
    this.clearFadeTimer();
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio.src = "";
      this.bgmAudio = null;
    }
  }
}
