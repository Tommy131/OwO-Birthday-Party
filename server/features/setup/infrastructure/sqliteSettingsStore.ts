import type { DatabaseSync } from "node:sqlite";
import type { ScreenState } from "../../../../src/domain/screen.js";
import type {
  GameControlPolicy,
  RoomCreationPolicy,
  SystemSettings,
  UpdateSetupInput,
} from "../domain/settings.js";

interface SettingsRow {
  id: number;
  setup_completed: number;
  first_user_only_admin: number;
  room_creation_policy: RoomCreationPolicy;
  game_control_policy: GameControlPolicy;
  updated_at: string;
}

function mapSettings(row: SettingsRow): SystemSettings {
  return {
    setupCompleted: row.setup_completed === 1,
    firstUserOnlyAdmin: row.first_user_only_admin === 1,
    roomCreationPolicy: row.room_creation_policy,
    gameControlPolicy: row.game_control_policy,
    updatedAt: row.updated_at,
  };
}

export class SqliteSettingsStore {
  constructor(private readonly db: DatabaseSync) {}

  getSettings(): SystemSettings {
    const row = this.db
      .prepare("SELECT * FROM system_settings WHERE id = 1")
      .get() as unknown as SettingsRow | undefined;
    if (!row) {
      return {
        setupCompleted: false,
        firstUserOnlyAdmin: true,
        roomCreationPolicy: "admin_only",
        gameControlPolicy: "admin_only",
        updatedAt: new Date().toISOString(),
      };
    }
    return mapSettings(row);
  }

  /** When the cake is cut; one moment for the whole party. */
  getCakeTime(): string | null {
    const row = this.db.prepare("SELECT cake_time_utc FROM system_settings WHERE id = 1").get() as
      | { cake_time_utc: string | null }
      | undefined;
    return row?.cake_time_utc ?? null;
  }

  setCakeTime(cakeTimeUtc: string | null): void {
    this.db
      .prepare("UPDATE system_settings SET cake_time_utc = ? WHERE id = 1")
      .run(cakeTimeUtc);
  }

  /** Whether guests may send their feedback on the party. */
  getFeedbackOpen(): boolean {
    const row = this.db.prepare("SELECT feedback_open FROM system_settings WHERE id = 1").get() as
      | { feedback_open: number | null }
      | undefined;
    return row?.feedback_open === 1;
  }

  setFeedbackOpen(open: boolean): void {
    this.db
      .prepare("UPDATE system_settings SET feedback_open = ? WHERE id = 1")
      .run(open ? 1 : 0);
  }

  /** Guests (besides the hosts) who may use the shared living-room screen. */
  getTvUserIds(): string[] {
    const row = this.db.prepare("SELECT tv_user_ids FROM system_settings WHERE id = 1").get() as
      | { tv_user_ids: string | null }
      | undefined;
    try {
      const parsed: unknown = row?.tv_user_ids ? JSON.parse(row.tv_user_ids) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
    } catch {
      return [];
    }
  }

  setTvUserIds(userIds: string[]): void {
    this.db
      .prepare("UPDATE system_settings SET tv_user_ids = ? WHERE id = 1")
      .run(JSON.stringify(userIds));
  }

  getScreenUserId(): string | null {
    const row = this.db.prepare("SELECT screen_user_id FROM system_settings WHERE id = 1").get() as
      | { screen_user_id: string | null }
      | undefined;
    return row?.screen_user_id ?? null;
  }

  setScreenUserId(userId: string | null): void {
    this.db.prepare("UPDATE system_settings SET screen_user_id = ? WHERE id = 1").run(userId);
  }

  getScreenState(): Partial<ScreenState> {
    const row = this.db.prepare("SELECT screen_state FROM system_settings WHERE id = 1").get() as
      | { screen_state: string | null }
      | undefined;
    try {
      const parsed: unknown = row?.screen_state ? JSON.parse(row.screen_state) : null;
      return parsed && typeof parsed === "object" ? (parsed as Partial<ScreenState>) : {};
    } catch {
      return {};
    }
  }

  setScreenState(state: ScreenState): void {
    this.db
      .prepare("UPDATE system_settings SET screen_state = ? WHERE id = 1")
      .run(JSON.stringify(state));
  }

  saveSetup(input: UpdateSetupInput, markCompleted = true): SystemSettings {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE system_settings
         SET setup_completed = CASE WHEN ? = 1 THEN 1 ELSE setup_completed END,
             first_user_only_admin = ?,
             room_creation_policy = ?,
             game_control_policy = COALESCE(?, game_control_policy),
             updated_at = ?
         WHERE id = 1`
      )
      .run(
        markCompleted ? 1 : 0,
        input.firstUserOnlyAdmin ? 1 : 0,
        input.roomCreationPolicy,
        input.gameControlPolicy ?? null,
        now
      );
    return this.getSettings();
  }
}
