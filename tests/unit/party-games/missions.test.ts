import { describe, expect, it } from "vitest";
import type { GameAction, GameSeat } from "@domain/gameViews";
import type { MissionCardItem } from "@domain/types";
import {
  COUNTDOWN_MS,
  advanceMissions,
  applyMissionsAction,
  createMissions,
  missionsLeaderboard,
  photoCoverage,
  reconcileMissions,
  type MissionEvidence,
  type MissionsState,
} from "../../../server/features/party-games/domain/casual.js";
import { projectMissions } from "../../../server/features/party-games/domain/views.js";
import { loadGameContent } from "../../../server/features/party-games/infrastructure/gameContentLoader.js";

const content = loadGameContent();
const NOW = 2_000_000;

const seats = (count: number): GameSeat[] =>
  Array.from({ length: count }, (_, i) => ({ userId: `u${i + 1}`, name: `P${i + 1}`, seat: i + 1 }));

const byKind = (kind: string): MissionCardItem => {
  const found = content.missions.find((m) => m.kind === kind);
  if (!found) throw new Error(`no ${kind} goal in data/games/missions.json`);
  return found;
};

const fresh = (players: number): MissionsState => createMissions(seats(players), content.missions);

function act(state: MissionsState, actor: string, action: GameAction, now = NOW): MissionsState {
  const result = applyMissionsAction(state, actor, action, now);
  if (!result.ok) throw new Error(`${actor} ${action.type}: ${result.reason}`);
  return result.state;
}

const reject = (state: MissionsState, actor: string, action: GameAction) => {
  const result = applyMissionsAction(state, actor, action, NOW);
  return result.ok ? "accepted" : result.reason;
};

const photos = (...entries: Array<[string, string[]]>): MissionEvidence => ({
  photos: entries.map(([authorId, participantIds]) => ({ authorId, participantIds })),
});

describe("Mission catalog", () => {
  it("gives every goal a kind the engine can verify", () => {
    expect(content.missions.map((m) => m.kind).sort()).toEqual(
      ["photo_cover", "photo_trio", "ready_countdown", "text_wish", "text_word"].sort()
    );
  });
});

describe("Goals cannot be completed by self-report", () => {
  it("rejects the old tap-to-join action for every verified goal", () => {
    const state = fresh(2);
    for (const mission of content.missions) {
      expect(reject(state, "u1", { type: "mission_submit", missionId: mission.id })).toBe(
        "invalidAction"
      );
    }
  });

  it("rejects the removed mission_toggle action", () => {
    const state = fresh(1);
    expect(
      reject(state, "u1", { type: "mission_toggle", missionId: content.missions[0]!.id } as never)
    ).toBe("invalidAction");
  });

  it("ignores spectators and wrong goal kinds", () => {
    const state = fresh(2);
    const word = byKind("text_word");
    const photo = byKind("photo_cover");
    expect(reject(state, "outsider", { type: "mission_text", missionId: word.id, text: "cake" })).toBe(
      "notPlayer"
    );
    expect(reject(state, "u1", { type: "mission_text", missionId: photo.id, text: "cake" })).toBe(
      "invalidAction"
    );
    expect(reject(state, "u1", { type: "mission_ready", missionId: word.id, ready: true })).toBe(
      "invalidAction"
    );
  });
});

describe("Photo goals", () => {
  it("counts the uploader and the tagged players, only when evidence arrives", () => {
    const evidence = photos(["u1", ["u2"]]);
    expect(photoCoverage("photo_cover", seats(3), evidence).sort()).toEqual(["u1", "u2"]);
    const cover = byKind("photo_cover");
    const state = reconcileMissions(fresh(3), evidence, NOW);
    expect(state.coverage[cover.id]).toEqual(["u1", "u2"]);
    expect(state.completed).toEqual([]);
  });

  it("completes when every seated player is on a photo and awards them", () => {
    const cover = byKind("photo_cover");
    const state = reconcileMissions(fresh(3), photos(["u1", ["u2"]], ["u3", []]), NOW);
    expect(state.completed).toContain(cover.id);
    expect(state.awardedTo[cover.id]).toEqual(["u1", "u2", "u3"]);
    expect(missionsLeaderboard(state).every((e) => e.score === cover.points)).toBe(true);
  });

  it("ignores tags of people who are not seated", () => {
    const state = reconcileMissions(fresh(2), photos(["u1", ["ghost"]]), NOW);
    expect(state.coverage[byKind("photo_cover").id]).toEqual(["u1"]);
  });

  it("needs three people in one photo for the trio goal", () => {
    const trio = byKind("photo_trio");
    const pairsOnly = reconcileMissions(fresh(4), photos(["u1", ["u2"]], ["u3", ["u4"]]), NOW);
    expect(pairsOnly.coverage[trio.id] ?? []).toEqual([]);
    const withTrio = reconcileMissions(fresh(4), photos(["u1", ["u2", "u3"]], ["u4", ["u1", "u2"]]), NOW);
    expect(withTrio.completed).toContain(trio.id);
  });

  it("returns the same state when nothing changed", () => {
    const state = reconcileMissions(fresh(3), photos(["u1", []]), NOW);
    expect(reconcileMissions(state, photos(["u1", []]), NOW)).toBe(state);
  });
});

describe("Text goals", () => {
  const word = () => byKind("text_word");
  const wish = () => byKind("text_wish");

  it("accepts one English word per player and completes when all sent one", () => {
    let state = fresh(2);
    state = act(state, "u1", { type: "mission_text", missionId: word().id, text: " Happy " });
    expect(state.completed).toEqual([]);
    state = act(state, "u2", { type: "mission_text", missionId: word().id, text: "birthday" });
    expect(state.completed).toContain(word().id);
    const view = projectMissions(state, { userId: null, godView: false });
    expect(view.goals[word().id]!.texts.map((t) => t.text)).toEqual(["Happy", "birthday"]);
  });

  it.each(["two words", "", "x", "123", "Kuchen!", "a".repeat(21)])(
    "refuses %j as a word",
    (text) => {
      expect(reject(fresh(2), "u1", { type: "mission_text", missionId: word().id, text })).toBe(
        "invalidText"
      );
    }
  );

  it("sends each player only once and rejects a duplicate of another player", () => {
    const state = act(fresh(3), "u1", { type: "mission_text", missionId: word().id, text: "cake" });
    expect(reject(state, "u1", { type: "mission_text", missionId: word().id, text: "party" })).toBe(
      "alreadyDone"
    );
    expect(reject(state, "u2", { type: "mission_text", missionId: word().id, text: "CAKE" })).toBe(
      "duplicateText"
    );
  });

  it("validates wishes: length, letters and control characters", () => {
    const missionId = wish().id;
    expect(reject(fresh(2), "u1", { type: "mission_text", missionId, text: "Have a lovely day" })).toBe(
      "accepted"
    );
    for (const text of ["hi", "12345 !!!", "x".repeat(141), "bad\u0007text here"]) {
      expect(reject(fresh(2), "u1", { type: "mission_text", missionId, text })).toBe("invalidText");
    }
  });
});

describe("Countdown goal", () => {
  const goal = () => byKind("ready_countdown");
  const ready = (state: MissionsState, actor: string, value = true, now = NOW) =>
    act(state, actor, { type: "mission_ready", missionId: goal().id, ready: value }, now);

  it("starts a server-side countdown only when everybody is ready", () => {
    let state = ready(fresh(2), "u1");
    expect(state.countdownEndsAt[goal().id]).toBeUndefined();
    state = ready(state, "u2");
    expect(state.countdownEndsAt[goal().id]).toBe(NOW + COUNTDOWN_MS);
    expect(state.autoAdvanceAt).toBe(NOW + COUNTDOWN_MS);
    expect(state.completed).toEqual([]);
  });

  it("cancels the countdown when somebody steps back", () => {
    let state = ready(ready(fresh(2), "u1"), "u2");
    state = ready(state, "u2", false);
    expect(state.countdownEndsAt[goal().id]).toBeUndefined();
    expect(state.autoAdvanceAt).toBeNull();
  });

  it("completes by itself when the countdown is over, not before", () => {
    const state = ready(ready(fresh(2), "u1"), "u2");
    const early = advanceMissions(state, { rng: Math.random, now: NOW + COUNTDOWN_MS - 1 });
    expect(early.phase).toBe("game_over"); // a manual host advance ends the round instead
    const done = advanceMissions(state, { rng: Math.random, now: NOW + COUNTDOWN_MS });
    expect(done.completed).toContain(goal().id);
    expect(done.autoAdvanceAt).toBeNull();
  });
});

describe("Robustness", () => {
  it("lets a goal complete after a player who never contributed leaves", () => {
    const word = byKind("text_word");
    let state = fresh(3);
    state = act(state, "u1", { type: "mission_text", missionId: word.id, text: "happy" });
    state = act(state, "u2", { type: "mission_text", missionId: word.id, text: "birthday" });
    expect(state.completed).toEqual([]);
    const withoutU3 = { ...state, players: state.players.filter((p) => p.userId !== "u3") };
    expect(reconcileMissions(withoutU3, null, NOW).completed).toContain(word.id);
  });

  it("does not pay latecomers for goals that were already done", () => {
    const cover = byKind("photo_cover");
    const done = reconcileMissions(fresh(2), photos(["u1", ["u2"]]), NOW);
    const late = { ...done, players: [...done.players, { userId: "u9", name: "Late", seat: 3 }] };
    const board = missionsLeaderboard(late);
    expect(board.find((e) => e.userId === "u9")!.score).toBe(0);
    expect(board.find((e) => e.userId === "u1")!.score).toBe(cover.points);
  });

  it("reads snapshots written before the evidence fields existed", () => {
    const old = {
      kind: "missions",
      step: 1,
      phase: "active",
      players: seats(1),
      missions: [{ id: "legacy", title: content.missions[0]!.title, detail: content.missions[0]!.detail, points: 5 }],
      submissions: {},
      completed: [],
      claimed: {},
      autoAdvanceAt: null,
      timerEndsAt: null,
    } as unknown as MissionsState;
    const state = act(old, "u1", { type: "mission_submit", missionId: "legacy" });
    expect(state.completed).toEqual(["legacy"]);
    expect(missionsLeaderboard(state)[0]!.score).toBe(5);
  });
});
