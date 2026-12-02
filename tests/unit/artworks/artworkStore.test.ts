import { describe, expect, it } from "vitest";
import { applyCanvasOp, renderStrokesToSvg } from "../../../src/domain/drawing.js";
import { openDatabase } from "../../../server/framework/database.js";
import { SqliteArtworkStore } from "../../../server/features/artworks/infrastructure/sqliteArtworkStore.js";

describe("Drawing primitives and SqliteArtworkStore", () => {
  it("sanitizes colors, coordinates, and produces XSS-safe SVG output", () => {
    const strokes = applyCanvasOp([], {
      op: "upsert_stroke",
      stroke: {
        id: "stroke-1",
        color: "javascript:alert(1)" as string,
        width: 5,
        points: [
          { x: -0.5, y: 0.25 },
          { x: 1.5, y: 0.75 },
        ],
      },
    });
    expect(strokes).toHaveLength(1);
    expect(strokes[0]?.color).toBe("#1F2937");
    expect(strokes[0]?.points[0]).toEqual({ x: 0, y: 0.25 });
    expect(strokes[0]?.points[1]).toEqual({ x: 1, y: 0.75 });

    const svg = renderStrokesToSvg(strokes);
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain("<polyline ");
    expect(svg).not.toContain("javascript:");
  });

  it("stores artworks idempotently per (room_id, game_id, round_number, step_index)", () => {
    const db = openDatabase(":memory:");
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, sso_sub, username, display_name, email, role, preferred_locale, created_at, updated_at)
       VALUES ('u1', 'sub1', 'host', 'Host', NULL, 'host', 'en', ?, ?)`
    ).run(now, now);
    db.prepare(
      `INSERT INTO rooms (id, code, name, host_user_id, status, schema_version, created_at)
       VALUES ('r1', 'ROOM11', 'Party', 'u1', 'open', 1, ?)`
    ).run(now);

    const store = new SqliteArtworkStore(db);
    const first = store.saveArtwork({
      id: "art-1",
      roomId: "r1",
      roomCode: "ROOM11",
      gameId: "g1",
      gameKind: "draw_guess",
      roundNumber: 1,
      stepIndex: 1,
      artistUserId: "u1",
      artistName: "Host",
      prompt: { en: "Cake", "zh-CN": "蛋糕", de: "Torte", id: "Kue" },
      guessText: "Cake",
      guessedByName: "Alice",
      solved: true,
      strokes: [{ id: "s1", color: "#C2185B", width: 0.01, points: [{ x: 0.2, y: 0.3 }] }],
      width: 800,
      height: 600,
      fileRelPath: "r1/art-1.svg",
      createdAt: now,
    });
    const duplicate = store.saveArtwork({
      id: "art-2",
      roomId: "r1",
      roomCode: "ROOM11",
      gameId: "g1",
      gameKind: "draw_guess",
      roundNumber: 1,
      stepIndex: 1,
      artistUserId: "u1",
      artistName: "Host",
      prompt: { en: "Cake", "zh-CN": "蛋糕", de: "Torte", id: "Kue" },
      guessText: "Cake",
      guessedByName: "Alice",
      solved: true,
      strokes: [],
      width: 800,
      height: 600,
      fileRelPath: "r1/art-2.svg",
      createdAt: now,
    });

    expect(first).toBe(true);
    expect(duplicate).toBe(false);

    const list = store.listByRoom("r1");
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe("art-1");
    expect(store.getById("r1", "art-1")?.artistName).toBe("Host");
    db.close();
  });
});
