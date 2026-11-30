import type { Logger } from "./logger.js";

export interface ShutdownHook {
  name: string;
  close: () => Promise<void> | void;
}

export class LifecycleManager {
  private readonly hooks: ShutdownHook[] = [];
  private shuttingDown = false;

  constructor(private readonly logger: Logger) {}

  register(hook: ShutdownHook): void {
    this.hooks.push(hook);
  }

  async shutdown(signal = "MANUAL"): Promise<void> {
    if (this.shuttingDown) {
      return;
    }
    this.shuttingDown = true;
    this.logger.info("Shutting down resources in reverse order", { signal, count: this.hooks.length });
    for (let i = this.hooks.length - 1; i >= 0; i -= 1) {
      const hook = this.hooks[i];
      if (!hook) {
        continue;
      }
      try {
        await hook.close();
        this.logger.debug("Closed resource", { name: hook.name });
      } catch (error) {
        this.logger.error("Failed to close resource cleanly", {
          name: hook.name,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
}
