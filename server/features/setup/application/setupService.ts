import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import type { SqliteAuthStore } from "../../auth/infrastructure/sqliteAuthStore.js";
import type { PublicSetupStatus, SystemSettings, UpdateSetupInput } from "../domain/settings.js";
import type { SqliteSettingsStore } from "../infrastructure/sqliteSettingsStore.js";

export class SetupService {
  constructor(
    private readonly settingsStore: SqliteSettingsStore,
    private readonly authStore: SqliteAuthStore
  ) {}

  getPublicStatus(): PublicSetupStatus {
    const settings = this.settingsStore.getSettings();
    const hasAnyUser = this.authStore.countUsers() > 0;
    return {
      ...settings,
      hasAnyUser,
    };
  }

  completeInitialSetup(
    callerUser: AuthUser | null,
    input: UpdateSetupInput
  ): Result<PublicSetupStatus> {
    const current = this.settingsStore.getSettings();
    const hasAnyUser = this.authStore.countUsers() > 0;

    // Allow anonymous one-time setup ONLY when setup is incomplete and no users have registered yet.
    const canAnonymousInitialSetup = !current.setupCompleted && !hasAnyUser;
    if (!canAnonymousInitialSetup && callerUser?.role !== "host") {
      return err(
        appError(
          "FORBIDDEN",
          "setup.locked",
          "Initial setup is already completed or requires host permission",
          403
        )
      );
    }

    const updated = this.settingsStore.saveSetup(input, true);
    return ok({
      ...updated,
      hasAnyUser,
    });
  }

  updateSettings(hostUser: AuthUser, input: UpdateSetupInput): Result<PublicSetupStatus> {
    if (hostUser.role !== "host") {
      return err(
        appError("FORBIDDEN", "auth.hostRequired", "Host permission required", 403)
      );
    }
    const updated = this.settingsStore.saveSetup(input, true);
    const hasAnyUser = this.authStore.countUsers() > 0;
    return ok({
      ...updated,
      hasAnyUser,
    });
  }

  getSettings(): SystemSettings {
    return this.settingsStore.getSettings();
  }
}
