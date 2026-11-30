import { execFile } from "node:child_process";
import type { AppConfig } from "../../../framework/config.js";
import type { Logger } from "../../../framework/logger.js";
import type {
  GameProgressSnapshot,
  LocalAnalystPort,
  NarrationResult,
} from "../domain/ports.js";
import { renderFallbackNarration } from "./templateFallback.js";

export type CliRunner = (
  cmd: string,
  args: string[],
  timeoutMs: number
) => Promise<string>;

const defaultCliRunner: CliRunner = (cmd, args, timeoutMs) =>
  new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      {
        timeout: timeoutMs,
        maxBuffer: 256 * 1024,
        shell: false, // Never spawn a shell — prevent command injection
        windowsHide: true,
      },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(stdout.trim());
      }
    );
  });

export class ChatGptCliAdapter implements LocalAnalystPort {
  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly runner: CliRunner = defaultCliRunner
  ) {}

  async narrateProgress(snapshot: GameProgressSnapshot): Promise<NarrationResult> {
    const fallback = renderFallbackNarration(snapshot);
    if (!this.config.chatGptCliEnabled || !this.config.chatGptCliCommand) {
      return {
        text: fallback,
        source: "template-fallback",
        locale: snapshot.locale,
      };
    }

    const prompt = [
      `You are the lively AI party referee and friend at a birthday party.`,
      `Respond ONLY in locale "${snapshot.locale}" within 2 concise sentences.`,
      `State JSON: ${JSON.stringify(snapshot)}`,
    ].join("\n");

    try {
      const output = await this.runner(
        this.config.chatGptCliCommand,
        [...this.config.chatGptCliArgs, prompt],
        this.config.chatGptCliTimeoutMs
      );

      if (!output) {
        return {
          text: fallback,
          source: "template-fallback",
          locale: snapshot.locale,
        };
      }

      return {
        text: output.slice(0, 400),
        source: "chatgpt-cli",
        locale: snapshot.locale,
      };
    } catch (error) {
      this.logger.warn("ChatGPT CLI narration failed; falling back to template", {
        reason: error instanceof Error ? error.message : String(error),
      });
      return {
        text: fallback,
        source: "template-fallback",
        locale: snapshot.locale,
      };
    }
  }
}
