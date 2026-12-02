import { describe, expect, it } from "vitest";
import { openLobby } from "../../../server/features/party-games/domain/session.js";
import { SqliteGameStore } from "../../../server/features/party-games/infrastructure/sqliteGameStore.js";
import { openDatabase } from "../../../server/framework/database.js";
import type { GameKind } from "../../../src/domain/gameViews.js";

describe("stored matches", () => {
  it("ignores a match of a game that no longer exists", () => {
    const db = openDatabase(":memory:");
    // No room or user rows are needed to read matches back.
    db.exec("PRAGMA foreign_keys = OFF");
    const store = new SqliteGameStore(db);
    store.saveSession("room", openLobby("kept", "trivia"));
    // What an older release left behind.
    store.saveSession("room", { ...openLobby("gone", "trivia"), kind: "missions" as GameKind });

    expect(store.listSessions("room").map((s) => s.gameId)).toEqual(["kept"]);
    expect(store.getSessionById("room", "gone")).toBeNull();
    db.close();
  });
});
