import { useCallback, useEffect, useRef, useState } from "react";
import type {
  MissionCardItem,
  RoomMember,
  SupportedLocale,
  TriviaQuestionItem,
  UserProfile,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { apiFetch } from "@app/apiClient";
import {
  DEMO_MISSIONS,
  DEMO_TRIVIA,
  DEMO_UNDERCOVER_PAIRS,
} from "@core/demo/mockData";
import {
  createArenaSession,
  endArenaGame,
  startArenaGame,
  type ArenaSessionState,
  type GameKind,
} from "@modules/party-games/domain/arenaSession";
import {
  createUndercoverGame,
  stepUndercoverGame,
  type UndercoverGameState,
} from "@modules/party-games/domain/undercoverEngine";
import {
  createWerewolfGame,
  stepWerewolfGame,
  type WerewolfGameState,
} from "@modules/party-games/domain/werewolfEngine";
import {
  GAME_BACKGROUNDS,
  GAME_BGM_TRACKS,
  GAME_CARD_BACK_URL,
  UNDERCOVER_ROLE_ASSETS,
  WEREWOLF_ROLE_ASSETS,
  resolveBackdropForState,
  resolveBgmForState,
  resolvePhaseSfx,
  type GameBackdropId,
} from "@modules/party-games/domain/gameAssets";
import { GameAudioEngine } from "@modules/party-games/audio/gameAudioEngine";

interface PartyGamesArenaPageProps {
  locale: SupportedLocale;
  user: UserProfile;
  members: RoomMember[];
  demoMode?: boolean | undefined;
  externalMusicPlaying?: boolean | undefined;
  liveRoomCode?: string | null | undefined;
  liveGameRevision?: number | undefined;
  liveWakeSignal?: number | undefined;
}

interface ServerSanitizedGameData {
  activeGame: GameKind | null;
  startedAt: string | null;
  myPrivateRole: string | null;
  myPrivateWord: Record<SupportedLocale, string> | null;
  state:
    | (WerewolfGameState & { kind: "werewolf" })
    | (UndercoverGameState & { kind: "undercover" })
    | { kind: "missions"; claimedByUser: Record<string, string[]> }
    | { kind: "trivia"; answersByUser: Record<string, Record<string, number>> }
    | null;
}

function playGentleChime(): void {
  if (typeof window === "undefined") {
    return;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return;
  }
  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // ignore audio block
  }
}

export function PartyGamesArenaPage({
  locale,
  user,
  members,
  demoMode = true,
  externalMusicPlaying = false,
  liveRoomCode,
  liveGameRevision = 0,
  liveWakeSignal = 0,
}: PartyGamesArenaPageProps) {
  const isLiveMode = !demoMode && Boolean(liveRoomCode);
  const canUseGodView = demoMode || user.role === "host";

  const [session, setSession] = useState<ArenaSessionState>(() => createArenaSession());
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  // Autonomous engines & live server sync
  const [wolfState, setWolfState] = useState<WerewolfGameState | null>(null);
  const [ucState, setUcState] = useState<UndercoverGameState | null>(null);
  const [autoAdvance, setAutoAdvance] = useState(() => !(!demoMode && Boolean(liveRoomCode)));
  const [refereeGodView, setRefereeGodView] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const [cuePulse, setCuePulse] = useState(false);
  const [cueBanner, setCueBanner] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  // Audio BGM & SFX engine
  const audioEngineRef = useRef<GameAudioEngine | null>(null);
  const narratorAudioRef = useRef<HTMLAudioElement | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const [bgmPlaying, setBgmPlaying] = useState(false);
  const [bgmMuted, setBgmMuted] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(0.45);

  // Human interaction inputs & post-game report
  const [humanClue, setHumanClue] = useState("");
  const [selectedVoteId, setSelectedVoteId] = useState<string>("");
  const [battleReport, setBattleReport] = useState<string | null>(null);

  // Missions & Trivia
  const [missionsCatalog, setMissionsCatalog] = useState<MissionCardItem[]>(DEMO_MISSIONS);
  const [triviaCatalog, setTriviaCatalog] = useState<TriviaQuestionItem[]>(DEMO_TRIVIA);
  const [claimedMissions, setClaimedMissions] = useState<Record<string, boolean>>({});
  const [triviaAnswers, setTriviaAnswers] = useState<Record<string, number>>({});

  const effectiveHumanId =
    members.find((m) => m.userId === user.id)?.userId ?? members[0]?.userId ?? user.id;

  const currentTrackId = resolveBgmForState(session.activeGame, wolfState?.phase);
  const currentBackdropId = resolveBackdropForState(session.activeGame, wolfState?.phase);
  const activePhaseKey =
    session.activeGame === "werewolf"
      ? (wolfState?.phase ?? null)
      : session.activeGame === "undercover"
        ? (ucState?.phase ?? null)
        : session.activeGame;

  // Initialize and clean up GameAudioEngine
  useEffect(() => {
    const engine = new GameAudioEngine();
    audioEngineRef.current = engine;
    return () => {
      engine.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  // Sync track & volume/mute/sfx state
  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine) {
      return;
    }
    engine.setTrack(currentTrackId);
    engine.setVolume(bgmVolume);
    engine.setMuted(bgmMuted);
    engine.setSfxEnabled(sfxEnabled);
    engine.setPlaying(bgmPlaying);
  }, [currentTrackId, bgmVolume, bgmMuted, sfxEnabled, bgmPlaying]);

  // Pause local game BGM loop automatically if the Global Music Dock starts playing
  useEffect(() => {
    if (externalMusicPlaying && bgmPlaying) {
      setBgmPlaying(false);
    }
  }, [externalMusicPlaying, bgmPlaying]);

  const applyServerSnapshot = useCallback(
    (data: ServerSanitizedGameData) => {
      setSession({
        activeGame: data.activeGame,
        startedAt: data.startedAt,
      });
      if (!data.activeGame || !data.state) {
        setWolfState(null);
        setUcState(null);
        return;
      }
      if (data.state.kind === "werewolf") {
        const mappedPlayers = data.state.players.map((p) => ({
          ...p,
          isHuman: p.userId === user.id,
          role:
            p.userId === user.id && data.myPrivateRole
              ? (data.myPrivateRole as WerewolfGameState["players"][number]["role"])
              : p.role,
        }));
        setWolfState({ ...data.state, players: mappedPlayers });
        setUcState(null);
      } else if (data.state.kind === "undercover") {
        const mappedPlayers = data.state.players.map((p) => ({
          ...p,
          isHuman: p.userId === user.id,
          role:
            p.userId === user.id && (data.myPrivateRole === "undercover" || data.myPrivateRole === "civilian")
              ? data.myPrivateRole
              : p.role,
        }));
        setUcState({ ...data.state, players: mappedPlayers });
        setWolfState(null);
      } else if (data.state.kind === "missions") {
        const mine = data.state.claimedByUser[user.id] ?? [];
        const nextMap: Record<string, boolean> = {};
        for (const mId of mine) {
          nextMap[mId] = true;
        }
        setClaimedMissions(nextMap);
        setWolfState(null);
        setUcState(null);
      } else if (data.state.kind === "trivia") {
        setTriviaAnswers(data.state.answersByUser[user.id] ?? {});
        setWolfState(null);
        setUcState(null);
      }
    },
    [user.id]
  );

  // Load editable Missions & Trivia catalog from server in Live Room mode
  useEffect(() => {
    if (!isLiveMode || !liveRoomCode) {
      setMissionsCatalog(DEMO_MISSIONS);
      setTriviaCatalog(DEMO_TRIVIA);
      return;
    }
    void apiFetch<{
      missions: MissionCardItem[];
      trivia: TriviaQuestionItem[];
      undercoverWordCount: number;
    }>(`/api/rooms/${encodeURIComponent(liveRoomCode)}/game/catalog`).then((res) => {
      if (res.ok) {
        if (res.data.missions.length > 0) setMissionsCatalog(res.data.missions);
        if (res.data.trivia.length > 0) setTriviaCatalog(res.data.trivia);
      }
    });
  }, [isLiveMode, liveRoomCode]);

  // Sync authoritative game state from backend when in Live Room mode
  useEffect(() => {
    if (!isLiveMode || !liveRoomCode) {
      return;
    }
    const godParam = refereeGodView && user.role === "host" ? "1" : "0";
    void apiFetch<ServerSanitizedGameData>(
      `/api/rooms/${encodeURIComponent(liveRoomCode)}/game?godView=${godParam}`
    ).then((res) => {
      if (res.ok) {
        applyServerSnapshot(res.data);
      }
    });
  }, [isLiveMode, liveRoomCode, liveGameRevision, refereeGodView, user.role, applyServerSnapshot]);

  // Trigger haptic/audio wake cue automatically when server sends private wake event
  const prevWakeSignalRef = useRef(liveWakeSignal);
  useEffect(() => {
    if (liveWakeSignal > prevWakeSignalRef.current) {
      prevWakeSignalRef.current = liveWakeSignal;
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate([120, 60, 120]);
      }
      playGentleChime();
      setCuePulse(true);
      setCueBanner(true);
      window.setTimeout(() => setCuePulse(false), 1200);
    }
  }, [liveWakeSignal]);

  // Trigger phase-transition SFX cleanly on real state advances
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = activePhaseKey;
    const sfx = resolvePhaseSfx(session.activeGame, prev, activePhaseKey);
    if (sfx) {
      audioEngineRef.current?.playSfx(sfx);
    }
  }, [session.activeGame, activePhaseKey]);

  const handleLaunchGame = (game: GameKind) => {
    setLiveError(null);
    if (isLiveMode && liveRoomCode) {
      if (!bgmMuted && !externalMusicPlaying) {
        setBgmPlaying(true);
        audioEngineRef.current?.unlockOnGesture();
      }
      void apiFetch<ServerSanitizedGameData>(
        `/api/rooms/${encodeURIComponent(liveRoomCode)}/game/start`,
        {
          method: "POST",
          body: JSON.stringify({ game, godView: refereeGodView && user.role === "host" }),
        }
      ).then((res) => {
        if (!res.ok) {
          setLiveError(res.error.message);
          return;
        }
        setAutoAdvance(false);
        setPeeking(false);
        setSelectedVoteId("");
        setBattleReport(null);
        prevPhaseRef.current = null;
        applyServerSnapshot(res.data);
      });
      return;
    }

    const res = startArenaGame(session, game);
    if (!res.ok) {
      return;
    }
    setSession(res.state);
    setAutoAdvance(true);
    setPeeking(false);
    setSelectedVoteId("");
    setBattleReport(null);
    prevPhaseRef.current = null;

    if (!bgmMuted && !externalMusicPlaying) {
      setBgmPlaying(true);
      audioEngineRef.current?.unlockOnGesture();
    }

    if (game === "werewolf") {
      setWolfState(createWerewolfGame(members, effectiveHumanId, Date.now()));
      setUcState(null);
    } else if (game === "undercover") {
      setUcState(
        createUndercoverGame(
          members,
          effectiveHumanId,
          DEMO_UNDERCOVER_PAIRS[0]!
        )
      );
      setWolfState(null);
    } else {
      setWolfState(null);
      setUcState(null);
    }
  };

  const handleConfirmEndGame = () => {
    if (isLiveMode && liveRoomCode) {
      void apiFetch<ServerSanitizedGameData>(
        `/api/rooms/${encodeURIComponent(liveRoomCode)}/game/end`,
        { method: "POST" }
      ).then((res) => {
        if (res.ok) {
          applyServerSnapshot(res.data);
        }
        setConfirmEndOpen(false);
      });
      return;
    }
    setSession(endArenaGame());
    setWolfState(null);
    setUcState(null);
    setPeeking(false);
    prevPhaseRef.current = null;
    setConfirmEndOpen(false);
  };

  const handleStartPeek = () => {
    if (!peeking) {
      audioEngineRef.current?.playSfx("card_flip");
    }
    setPeeking(true);
  };

  const advanceActiveGame = useCallback(
    (overrideTargetId?: string) => {
      if (isLiveMode && liveRoomCode) {
        const target = overrideTargetId ?? (selectedVoteId || undefined);
        const payload: { targetUserId?: string; clue?: string; godView?: boolean } = {
          godView: refereeGodView && user.role === "host",
        };
        if (target) {
          payload.targetUserId = target;
        }
        if (humanClue) {
          payload.clue = humanClue;
        }
        void apiFetch<ServerSanitizedGameData>(
          `/api/rooms/${encodeURIComponent(liveRoomCode)}/game/step`,
          {
            method: "POST",
            body: JSON.stringify(payload),
          }
        ).then((res) => {
          if (res.ok) {
            applyServerSnapshot(res.data);
            setSelectedVoteId("");
          }
        });
        return;
      }

      if (session.activeGame === "werewolf") {
        setWolfState((prev) =>
          prev && prev.phase !== "game_over"
            ? stepWerewolfGame(prev, overrideTargetId ?? (selectedVoteId || undefined))
            : prev
        );
        setSelectedVoteId("");
      } else if (session.activeGame === "undercover") {
        const voteTarget = overrideTargetId ?? (selectedVoteId || undefined);
        const stepOptions: { humanClue?: string; humanVoteTargetId?: string } = {};
        if (humanClue) {
          stepOptions.humanClue = humanClue;
        }
        if (voteTarget) {
          stepOptions.humanVoteTargetId = voteTarget;
        }
        setUcState((prev) =>
          prev && prev.phase !== "game_over" ? stepUndercoverGame(prev, stepOptions) : prev
        );
        setSelectedVoteId("");
      }
    },
    [
      isLiveMode,
      liveRoomCode,
      refereeGodView,
      user.role,
      applyServerSnapshot,
      session.activeGame,
      humanClue,
      selectedVoteId,
    ]
  );

  // Automatic progression loop when autoAdvance is enabled
  useEffect(() => {
    if (!autoAdvance || !session.activeGame) {
      return;
    }
    const isFinished =
      (session.activeGame === "werewolf" && wolfState?.phase === "game_over") ||
      (session.activeGame === "undercover" && ucState?.phase === "game_over");
    if (isFinished) {
      return;
    }
    if (session.activeGame !== "werewolf" && session.activeGame !== "undercover") {
      return;
    }
    const timer = window.setInterval(() => {
      advanceActiveGame();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [autoAdvance, session.activeGame, wolfState?.phase, ucState?.phase, advanceActiveGame]);

  const triggerPhoneWakeCue = () => {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([120, 60, 120]);
    }
    playGentleChime();
    setCuePulse(true);
    setCueBanner(true);
    window.setTimeout(() => setCuePulse(false), 1200);
  };

  useEffect(() => {
    return () => {
      if (narratorAudioRef.current) {
        narratorAudioRef.current.pause();
        narratorAudioRef.current.src = "";
        narratorAudioRef.current = null;
      }
    };
  }, []);

  const speakWithBrowserSpeech = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const speechLocaleMap: Record<SupportedLocale, string> = {
        "zh-CN": "zh-CN",
        de: "de-DE",
        id: "id-ID",
        en: "en-US",
      };
      utter.lang = speechLocaleMap[locale];
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech errors
    }
  };

  const speakLine = async (text: string) => {
    if (!text.trim()) {
      return;
    }
    if (!isLiveMode) {
      speakWithBrowserSpeech(text);
      return;
    }
    const res = await apiFetch<{
      mode: "cosyvoice-audio" | "browser-speech-fallback";
      mimeType?: string;
      audioBase64?: string;
      fallbackText: string;
      locale: SupportedLocale;
    }>("/api/ai-host/speak", {
      method: "POST",
      body: JSON.stringify({ text, locale }),
    });
    if (res.ok && res.data.mode === "cosyvoice-audio" && res.data.audioBase64) {
      try {
        if (narratorAudioRef.current) {
          narratorAudioRef.current.pause();
          narratorAudioRef.current.src = "";
        }
        const audio = new Audio(
          `data:${res.data.mimeType ?? "audio/wav"};base64,${res.data.audioBase64}`
        );
        narratorAudioRef.current = audio;
        await audio.play();
        return;
      } catch {
        // Auto-fallback to Web Speech API if browser blocks or fails base64 WAV playback
      }
    }
    speakWithBrowserSpeech(text);
  };

  const handleGenerateBattleReport = async () => {
    if (liveRoomCode) {
      const res = await apiFetch<{ text: string }>(
        `/api/rooms/${encodeURIComponent(liveRoomCode)}/game/report`,
        {
          method: "POST",
          body: JSON.stringify({ locale }),
        }
      );
      if (res.ok) {
        setBattleReport(res.data.text);
        return;
      }
    }
    if (session.activeGame === "werewolf" && wolfState) {
      const winners = wolfState.players
        .filter((p) => (wolfState.winner === "werewolf" ? p.role === "werewolf" : p.role !== "werewolf"))
        .map((p) => p.name)
        .join(", ");
      setBattleReport(
        `${defaultLocalizer.pick(wolfState.globalAnalysis, locale)} · MVP/Winners: ${winners || "-"}`
      );
    } else if (session.activeGame === "undercover" && ucState) {
      const ucNames = ucState.players
        .filter((p) => p.role === "undercover")
        .map((p) => p.name)
        .join(", ");
      setBattleReport(
        `${defaultLocalizer.pick(ucState.globalAnalysis, locale)} · Undercover: ${ucNames || "-"}`
      );
    }
  };

  const triviaScore = triviaCatalog.reduce((sum, q) => {
    return sum + (triviaAnswers[q.id] === q.correctIndex ? 10 : 0);
  }, 0);

  const audioBar = (
    <div className="game-audio-bar">
      <div className="party-row">
        <span className="party-badge party-badge--ok">
          {defaultLocalizer.t(locale, GAME_BGM_TRACKS[currentTrackId].titleKey)}
        </span>
      </div>
      <div className="party-row">
        <button
          type="button"
          className={`party-chip ${bgmPlaying ? "party-chip--active" : ""}`}
          onClick={() => {
            if (!bgmPlaying) {
              audioEngineRef.current?.unlockOnGesture();
            }
            setBgmPlaying((p) => !p);
          }}
        >
          {bgmPlaying
            ? defaultLocalizer.t(locale, "games.bgmPause")
            : defaultLocalizer.t(locale, "games.bgmPlay")}
        </button>
        <button
          type="button"
          className={`party-chip ${bgmMuted ? "party-chip--active" : ""}`}
          onClick={() => setBgmMuted((m) => !m)}
        >
          {bgmMuted
            ? defaultLocalizer.t(locale, "games.bgmUnmute")
            : defaultLocalizer.t(locale, "games.bgmMute")}
        </button>
        <button
          type="button"
          className={`party-chip ${sfxEnabled ? "party-chip--active" : ""}`}
          onClick={() => setSfxEnabled((s) => !s)}
        >
          {sfxEnabled
            ? defaultLocalizer.t(locale, "games.bgmSfxOn")
            : defaultLocalizer.t(locale, "games.bgmSfxOff")}
        </button>
        <input
          type="range"
          className="game-audio-slider"
          min={0}
          max={1}
          step={0.05}
          value={bgmVolume}
          aria-label={defaultLocalizer.t(locale, "games.bgmVolume")}
          onChange={(e) => setBgmVolume(Number(e.target.value))}
        />
      </div>
    </div>
  );

  // Game selection lobby when no game is active
  if (!session.activeGame) {
    const cards: ReadonlyArray<{
      kind: GameKind;
      titleKey: string;
      descKey: string;
      backdropId: GameBackdropId;
    }> = [
      {
        kind: "werewolf",
        titleKey: "games.werewolf",
        descKey: "games.werewolfDesc",
        backdropId: "werewolf_night",
      },
      {
        kind: "undercover",
        titleKey: "games.undercover",
        descKey: "games.undercoverDesc",
        backdropId: "undercover_lounge",
      },
      {
        kind: "missions",
        titleKey: "games.missions",
        descKey: "games.missionsDesc",
        backdropId: "missions_party",
      },
      {
        kind: "trivia",
        titleKey: "games.trivia",
        descKey: "games.triviaDesc",
        backdropId: "trivia_stage",
      },
    ];

    return (
      <div className="party-container">
        <section className="party-card party-card--highlight">
          <h1 className="party-h1">{defaultLocalizer.t(locale, "games.title")}</h1>
          <p className="party-muted">{defaultLocalizer.t(locale, "games.singleGameRule")}</p>
          {liveError ? (
            <p className="party-banner party-banner--error" role="alert">
              {liveError}
            </p>
          ) : null}
        </section>

        {audioBar}

        <div className="party-grid">
          {cards.map((c) => (
            <section key={c.kind} className="party-card game-lobby-card">
              <img
                src={GAME_BACKGROUNDS[c.backdropId]}
                alt={defaultLocalizer.t(locale, c.titleKey)}
                className="game-lobby-card__art"
              />
              <div className="game-lobby-card__body">
                <h2 className="party-h2">{defaultLocalizer.t(locale, c.titleKey)}</h2>
                <p className="party-muted">{defaultLocalizer.t(locale, c.descKey)}</p>
                <div className="party-row">
                  <button
                    type="button"
                    className="party-btn party-btn--primary"
                    onClick={() => handleLaunchGame(c.kind)}
                  >
                    {defaultLocalizer.t(locale, "games.startGameBtn")}
                  </button>
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={`party-container ${cuePulse ? "party-wake-pulse" : ""}`}>
      <section className="party-card party-card--locked-bar">
        <div className="party-row" style={{ justifyContent: "space-between" }}>
          <div>
            <span className="party-badge party-badge--ok">
              {defaultLocalizer.t(locale, "games.lockedBadge")}
            </span>
            <h1 className="party-h1">
              {defaultLocalizer.t(
                locale,
                session.activeGame === "werewolf"
                  ? "games.werewolf"
                  : session.activeGame === "undercover"
                    ? "games.undercover"
                    : session.activeGame === "missions"
                      ? "games.missions"
                      : "games.trivia"
              )}
            </h1>
          </div>

          <div className="party-row">
            {session.activeGame === "werewolf" || session.activeGame === "undercover" ? (
              <>
                <button
                  type="button"
                  className={`party-chip ${autoAdvance ? "party-chip--active" : ""}`}
                  onClick={() => setAutoAdvance((a) => !a)}
                >
                  {autoAdvance
                    ? defaultLocalizer.t(locale, "games.autoStepOn")
                    : defaultLocalizer.t(locale, "games.autoStepOff")}
                </button>
                {canUseGodView ? (
                  <button
                    type="button"
                    className={`party-chip ${refereeGodView ? "party-chip--active" : ""}`}
                    onClick={() => setRefereeGodView((g) => !g)}
                  >
                    {refereeGodView
                      ? defaultLocalizer.t(locale, "games.godViewOn")
                      : defaultLocalizer.t(locale, "games.godViewOff")}
                  </button>
                ) : null}
              </>
            ) : null}

            <button
              type="button"
              className="party-btn party-btn--danger"
              onClick={() => setConfirmEndOpen(true)}
            >
              {defaultLocalizer.t(locale, "games.endGameBtn")}
            </button>
          </div>
        </div>
      </section>

      {audioBar}

      {session.activeGame === "werewolf" && wolfState ? (
        <div className="party-container">
          <section className="game-stage-hero">
            <img
              src={GAME_BACKGROUNDS[currentBackdropId]}
              alt={defaultLocalizer.t(locale, "games.werewolf")}
              className="game-stage-hero__bg"
            />
            <div className="game-stage-hero__scrim" aria-hidden="true" />
            <div className="game-stage-hero__content">
              <div className="party-row" style={{ justifyContent: "space-between" }}>
                <span className="party-badge party-mono">
                  R{wolfState.round} · {wolfState.phase.toUpperCase()}
                </span>
                {wolfState.winner ? (
                  <span className="party-badge party-badge--ok">
                    {wolfState.winner.toUpperCase()} WIN
                  </span>
                ) : null}
              </div>

              <h2 className="party-h2">
                {defaultLocalizer.t(locale, "games.narratorCue", {
                  message: defaultLocalizer.pick(wolfState.narratorLine, locale),
                })}
              </h2>

              <p className="game-stage-hero__banner">
                {defaultLocalizer.pick(wolfState.globalAnalysis, locale)}
              </p>

              {cueBanner ? (
                <p className="party-banner party-banner--success" role="status">
                  {defaultLocalizer.t(locale, "games.cueFeedback")}
                </p>
              ) : null}

              <div className="party-row">
                <button
                  type="button"
                  className="party-btn party-btn--primary"
                  disabled={wolfState.phase === "game_over"}
                  onClick={() => advanceActiveGame()}
                >
                  {defaultLocalizer.t(locale, "games.werewolfNext")}
                </button>
                <button
                  type="button"
                  className="party-btn party-btn--accent"
                  onClick={triggerPhoneWakeCue}
                >
                  {defaultLocalizer.t(locale, "games.testCue")}
                </button>
                <button
                  type="button"
                  className="party-btn"
                  onClick={() => void speakLine(defaultLocalizer.pick(wolfState.narratorLine, locale))}
                >
                  {defaultLocalizer.t(locale, "games.speakCue")}
                </button>
              </div>

              {(() => {
                const human = wolfState.players.find((p) => p.isHuman);
                if (!human) {
                  return null;
                }
                const roleMeta = WEREWOLF_ROLE_ASSETS[human.role];
                return (
                  <div
                    className={`game-role-card ${peeking ? "game-role-card--revealed" : ""}`}
                    onPointerDown={handleStartPeek}
                    onPointerUp={() => setPeeking(false)}
                    onPointerLeave={() => setPeeking(false)}
                    onKeyDown={(e) => {
                      if (e.key === " " || e.key === "Enter") {
                        handleStartPeek();
                      }
                    }}
                    onKeyUp={() => setPeeking(false)}
                    tabIndex={0}
                    role="button"
                    aria-label={defaultLocalizer.t(locale, "games.holdToPeek")}
                  >
                    <img
                      src={peeking ? roleMeta.imageUrl : GAME_CARD_BACK_URL}
                      alt={
                        peeking
                          ? defaultLocalizer.t(locale, roleMeta.labelKey)
                          : defaultLocalizer.t(locale, "games.peekHidden")
                      }
                      className="game-role-card__art"
                    />
                    {peeking ? (
                      <div className="game-role-card__meta">
                        <span className="party-badge">{human.name}</span>
                        <strong className="secret-word-text">
                          {defaultLocalizer.t(locale, roleMeta.labelKey)}
                        </strong>
                        <p className="party-muted">
                          {defaultLocalizer.t(locale, roleMeta.abilityKey)}
                        </p>
                      </div>
                    ) : (
                      <div className="game-role-card__meta">
                        <strong>{defaultLocalizer.t(locale, "games.peekHidden")}</strong>
                        <p className="party-muted">{defaultLocalizer.t(locale, "games.holdToPeek")}</p>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </section>

          <section className="party-card">
            <h2 className="party-h2">{defaultLocalizer.t(locale, "games.globalBoardTitle")}</h2>
            <div className="seat-grid">
              {wolfState.players.map((p) => {
                const showRole = refereeGodView || !p.alive || wolfState.phase === "game_over";
                const roleMeta = WEREWOLF_ROLE_ASSETS[p.role];
                return (
                  <div
                    key={p.userId}
                    className={`seat-pill ${!p.alive ? "seat-pill--dead" : ""}`}
                  >
                    <div className="seat-pill__identity">
                      <img
                        src={showRole ? roleMeta.imageUrl : GAME_CARD_BACK_URL}
                        alt={showRole ? defaultLocalizer.t(locale, roleMeta.labelKey) : p.name}
                        className={`seat-avatar ${!p.alive ? "seat-avatar--dead" : ""}`}
                      />
                      <div>
                        <span className="party-mono">#{p.seat}</span>{" "}
                        <strong>{p.name}</strong>
                        {p.isHuman ? <span className="party-badge">YOU</span> : null}
                      </div>
                    </div>
                    <div className="party-row">
                      {showRole ? (
                        <span className="party-badge">
                          {defaultLocalizer.t(locale, roleMeta.labelKey)}
                        </span>
                      ) : null}
                      {refereeGodView ? (
                        <span className="party-badge party-mono">?{p.suspicion}</span>
                      ) : null}
                      <span className={`party-badge ${p.alive ? "party-badge--ok" : "party-badge--warn"}`}>
                        {p.alive ? "ALIVE" : "OUT"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {wolfState.pendingHumanAction && wolfState.phase !== "game_over" ? (
              <div className="party-row">
                <label htmlFor="wolf-target-select" className="party-label">
                  {defaultLocalizer.t(locale, "games.chooseTargetLabel")}
                </label>
                <select
                  id="wolf-target-select"
                  className="party-select"
                  style={{ width: "auto" }}
                  value={selectedVoteId}
                  onChange={(e) => setSelectedVoteId(e.target.value)}
                >
                  <option value="">AI Auto</option>
                  {wolfState.players
                    .filter((p) => p.alive)
                    .map((p) => (
                      <option key={p.userId} value={p.userId}>
                        #{p.seat} {p.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="party-btn party-btn--primary"
                  onClick={() => advanceActiveGame(selectedVoteId || undefined)}
                >
                  {defaultLocalizer.t(locale, "games.submitActionBtn")}
                </button>
              </div>
            ) : null}

            <h3 className="party-label">{defaultLocalizer.t(locale, "games.timelineTitle")}</h3>
            {wolfState.phase === "game_over" ? (
              <div className="party-banner party-banner--success">
                <div className="party-row" style={{ justifyContent: "space-between" }}>
                  <strong>{defaultLocalizer.t(locale, "games.battleReportTitle")}</strong>
                  <button
                    type="button"
                    className="party-btn party-btn--primary"
                    onClick={() => void handleGenerateBattleReport()}
                  >
                    {defaultLocalizer.t(locale, "games.generateReportBtn")}
                  </button>
                </div>
                {battleReport ? <p style={{ margin: "8px 0 0" }}>{battleReport}</p> : null}
              </div>
            ) : null}
            <ul className="party-list">
              {wolfState.logs
                .filter((entry) => refereeGodView || entry.visibility === "public")
                .slice(-6)
                .reverse()
                .map((entry) => (
                  <li key={entry.id} className="party-list__item">
                    <span>{defaultLocalizer.pick(entry.text, locale)}</span>
                    <span className="party-badge">
                      R{entry.round} · {entry.visibility}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        </div>
      ) : null}

      {session.activeGame === "undercover" && ucState ? (
        <div className="party-container">
          <section className="game-stage-hero">
            <img
              src={GAME_BACKGROUNDS[currentBackdropId]}
              alt={defaultLocalizer.t(locale, "games.undercover")}
              className="game-stage-hero__bg"
            />
            <div className="game-stage-hero__scrim" aria-hidden="true" />
            <div className="game-stage-hero__content">
              <div className="party-row" style={{ justifyContent: "space-between" }}>
                <span className="party-badge party-mono">
                  R{ucState.round} · {ucState.phase.toUpperCase()}
                </span>
                {ucState.winner ? (
                  <span className="party-badge party-badge--ok">
                    {ucState.winner.toUpperCase()} WIN
                  </span>
                ) : null}
              </div>

              <h2 className="party-h2">
                {defaultLocalizer.t(locale, "games.narratorCue", {
                  message: defaultLocalizer.pick(ucState.narratorLine, locale),
                })}
              </h2>
              <p className="game-stage-hero__banner">
                {defaultLocalizer.pick(ucState.globalAnalysis, locale)}
              </p>

              {(() => {
                const human = ucState.players.find((p) => p.isHuman);
                if (!human) {
                  return null;
                }
                const roleMeta = UNDERCOVER_ROLE_ASSETS[human.role];
                const wordMap =
                  human.role === "undercover"
                    ? ucState.wordPair.undercover
                    : ucState.wordPair.civilian;
                return (
                  <div
                    className={`game-role-card ${peeking ? "game-role-card--revealed" : ""}`}
                    onPointerDown={handleStartPeek}
                    onPointerUp={() => setPeeking(false)}
                    onPointerLeave={() => setPeeking(false)}
                    onKeyDown={(e) => {
                      if (e.key === " " || e.key === "Enter") {
                        handleStartPeek();
                      }
                    }}
                    onKeyUp={() => setPeeking(false)}
                    tabIndex={0}
                    role="button"
                    aria-label={defaultLocalizer.t(locale, "games.holdToPeek")}
                  >
                    <img
                      src={peeking ? roleMeta.imageUrl : GAME_CARD_BACK_URL}
                      alt={
                        peeking
                          ? defaultLocalizer.t(locale, roleMeta.labelKey)
                          : defaultLocalizer.t(locale, "games.peekHidden")
                      }
                      className="game-role-card__art"
                    />
                    {peeking ? (
                      <div className="game-role-card__meta">
                        <div className="party-badge">
                          {defaultLocalizer.t(locale, "games.yourWord", { lang: locale })}
                        </div>
                        <strong className="secret-word-text">
                          {defaultLocalizer.pick(wordMap, locale)}
                        </strong>
                        <span className="party-muted">
                          {defaultLocalizer.t(locale, roleMeta.labelKey)}
                        </span>
                      </div>
                    ) : (
                      <div className="game-role-card__meta">
                        <strong>{defaultLocalizer.t(locale, "games.peekHidden")}</strong>
                        <p className="party-muted">{defaultLocalizer.t(locale, "games.holdToPeek")}</p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {ucState.phase === "peek" ? (
                <div className="party-row">
                  <input
                    type="text"
                    className="party-input"
                    style={{ flex: "1 1 220px" }}
                    placeholder={defaultLocalizer.t(locale, "games.cluePlaceholder")}
                    value={humanClue}
                    onChange={(e) => setHumanClue(e.target.value)}
                  />
                  <button
                    type="button"
                    className="party-btn party-btn--primary"
                    onClick={() => advanceActiveGame()}
                  >
                    {defaultLocalizer.t(locale, "games.submitClueBtn")}
                  </button>
                </div>
              ) : (
                <div className="party-row">
                  <button
                    type="button"
                    className="party-btn party-btn--primary"
                    disabled={ucState.phase === "game_over"}
                    onClick={() => advanceActiveGame()}
                  >
                    {defaultLocalizer.t(locale, "games.werewolfNext")}
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="party-card">
            <h2 className="party-h2">{defaultLocalizer.t(locale, "games.globalBoardTitle")}</h2>
            {ucState.phase === "game_over" ? (
              <div className="party-banner party-banner--success">
                <div className="party-row" style={{ justifyContent: "space-between" }}>
                  <strong>{defaultLocalizer.t(locale, "games.battleReportTitle")}</strong>
                  <button
                    type="button"
                    className="party-btn party-btn--primary"
                    onClick={() => void handleGenerateBattleReport()}
                  >
                    {defaultLocalizer.t(locale, "games.generateReportBtn")}
                  </button>
                </div>
                {battleReport ? <p style={{ margin: "8px 0 0" }}>{battleReport}</p> : null}
              </div>
            ) : null}
            <ul className="party-list">
              {ucState.players.map((p) => {
                const showRole = refereeGodView || !p.alive || ucState.phase === "game_over";
                const roleMeta = UNDERCOVER_ROLE_ASSETS[p.role];
                return (
                  <li key={p.userId} className="party-list__item">
                    <div className="seat-pill__identity">
                      <img
                        src={showRole ? roleMeta.imageUrl : GAME_CARD_BACK_URL}
                        alt={showRole ? defaultLocalizer.t(locale, roleMeta.labelKey) : p.name}
                        className={`seat-avatar ${!p.alive ? "seat-avatar--dead" : ""}`}
                      />
                      <div>
                        <strong>
                          #{p.seat} {p.name}
                        </strong>{" "}
                        {showRole ? (
                          <span className="party-badge">
                            {defaultLocalizer.t(locale, roleMeta.labelKey)}
                          </span>
                        ) : null}
                        {p.clues.length > 0 ? (
                          <p className="party-muted">{p.clues.join(" · ")}</p>
                        ) : null}
                      </div>
                    </div>
                    <span className={`party-badge ${p.alive ? "party-badge--ok" : "party-badge--warn"}`}>
                      {p.alive ? "ALIVE" : "OUT"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      ) : null}

      {session.activeGame === "missions" ? (
        <div className="party-container">
          <section className="game-stage-hero">
            <img
              src={GAME_BACKGROUNDS.missions_party}
              alt={defaultLocalizer.t(locale, "games.missions")}
              className="game-stage-hero__bg"
            />
            <div className="game-stage-hero__scrim" aria-hidden="true" />
            <div className="game-stage-hero__content">
              <h2 className="party-h2">{defaultLocalizer.t(locale, "games.missions")}</h2>
              <p className="party-muted">{defaultLocalizer.t(locale, "games.missionsDesc")}</p>
            </div>
          </section>
          <div className="party-grid">
            {missionsCatalog.map((mis) => {
              const done = Boolean(claimedMissions[mis.id]);
              return (
                <section key={mis.id} className="party-card">
                  <h2 className="party-h2">{defaultLocalizer.pick(mis.title, locale)}</h2>
                  <p className="party-muted">{defaultLocalizer.pick(mis.detail, locale)}</p>
                  <div className="party-row">
                    <button
                      type="button"
                      className={`party-btn ${done ? "party-btn--accent" : "party-btn--primary"}`}
                      onClick={() => {
                        if (isLiveMode && liveRoomCode) {
                          void apiFetch<ServerSanitizedGameData>(
                            `/api/rooms/${encodeURIComponent(liveRoomCode)}/game/missions/${encodeURIComponent(mis.id)}/toggle`,
                            { method: "POST" }
                          ).then((res) => {
                            if (res.ok) applyServerSnapshot(res.data);
                          });
                          return;
                        }
                        setClaimedMissions((prev) => ({ ...prev, [mis.id]: !prev[mis.id] }));
                      }}
                    >
                      {done
                        ? defaultLocalizer.t(locale, "games.missionDone")
                        : defaultLocalizer.t(locale, "games.missionClaim", { pts: mis.points })}
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : null}

      {session.activeGame === "trivia" ? (
        <div className="party-container">
          <section className="game-stage-hero">
            <img
              src={GAME_BACKGROUNDS.trivia_stage}
              alt={defaultLocalizer.t(locale, "games.trivia")}
              className="game-stage-hero__bg"
            />
            <div className="game-stage-hero__scrim" aria-hidden="true" />
            <div className="game-stage-hero__content">
              <h2 className="party-h2">{defaultLocalizer.t(locale, "games.trivia")}</h2>
              <p className="game-stage-hero__banner" role="status">
                <strong>{defaultLocalizer.t(locale, "games.triviaScore", { score: triviaScore })}</strong>
              </p>
            </div>
          </section>
          {triviaCatalog.map((q) => {
            const chosen = triviaAnswers[q.id];
            const options = q.options[locale] ?? q.options.en;
            return (
              <section key={q.id} className="party-card">
                <h2 className="party-h2">{defaultLocalizer.pick(q.question, locale)}</h2>
                <div className="party-grid">
                  {options.map((opt, idx) => (
                    <button
                      key={opt}
                      type="button"
                      className={`party-btn ${chosen === idx ? "party-btn--primary" : ""}`}
                      onClick={() => {
                        if (isLiveMode && liveRoomCode) {
                          void apiFetch<ServerSanitizedGameData>(
                            `/api/rooms/${encodeURIComponent(liveRoomCode)}/game/trivia/${encodeURIComponent(q.id)}/answer`,
                            {
                              method: "POST",
                              body: JSON.stringify({ optionIndex: idx }),
                            }
                          ).then((res) => {
                            if (res.ok) applyServerSnapshot(res.data);
                          });
                          return;
                        }
                        setTriviaAnswers((prev) => ({ ...prev, [q.id]: idx }));
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                {chosen !== undefined ? (
                  <p
                    className={`party-banner ${
                      chosen === q.correctIndex ? "party-banner--success" : "party-banner--error"
                    }`}
                  >
                    {chosen === q.correctIndex
                      ? defaultLocalizer.t(locale, "games.triviaCorrect")
                      : defaultLocalizer.t(locale, "games.triviaWrong")}{" "}
                    — {defaultLocalizer.pick(q.funFact, locale)}
                  </p>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : null}

      <ConfirmModal
        open={confirmEndOpen}
        title={defaultLocalizer.t(locale, "games.confirmEndTitle")}
        description={defaultLocalizer.t(locale, "games.confirmEndDesc")}
        confirmLabel={defaultLocalizer.t(locale, "games.endGameBtn")}
        cancelLabel={defaultLocalizer.t(locale, "hostInvite.cancelBtn")}
        tone="danger"
        onConfirm={handleConfirmEndGame}
        onCancel={() => setConfirmEndOpen(false)}
      />
    </div>
  );
}
