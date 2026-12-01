import { createApp } from "./app.js";
import { loadConfig, loadDotEnvIfPresent } from "./framework/config.js";
import { createLogger } from "./framework/logger.js";

async function main(): Promise<void> {
  loadDotEnvIfPresent();
  const logger = createLogger("owo-server");
  const config = loadConfig(undefined, logger);
  const built = createApp({ config, logger });

  const handleSignal = (signal: string) => {
    void built.lifecycle.shutdown(signal).finally(() => {
      process.exit(0);
    });
  };

  process.once("SIGINT", () => handleSignal("SIGINT"));
  process.once("SIGTERM", () => handleSignal("SIGTERM"));

  await built.fastify.listen({ port: config.port, host: config.host });
  logger.info("OwO-Birthday-Party server listening", {
    url: `http://${config.host}:${config.port}`,
    nodeEnv: config.nodeEnv,
  });
}

main().catch((error) => {
  process.stderr.write(
    `${JSON.stringify({
      ts: new Date().toISOString(),
      level: "error",
      msg: "Fatal startup error",
      reason: error instanceof Error ? error.message : String(error),
    })}\n`
  );
  process.exit(1);
});
