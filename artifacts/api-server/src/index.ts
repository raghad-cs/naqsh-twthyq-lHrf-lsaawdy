import app from "./app";
import { logger } from "./lib/logger";
import { seedNaqshCatalog } from "./lib/seed-naqsh-catalog";
import { AudioPreparationError } from "./lib/naqsh-audio";
import { verifyNaqshAudioRuntime } from "./lib/naqsh-audio-selftest";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function start() {
  await seedNaqshCatalog();

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "Server listening");
    if (process.env.NODE_ENV === "production" && process.env.NAQSH_TRANSCRIPTION_ENABLED === "true") {
      // Non-blocking: a failed audio check must not take writing or browsing offline.
      void verifyNaqshAudioRuntime().then((result) => {
        logger.info({ stage: "audio_runtime_selftest", ...result }, "Naqsh audio runtime self-test passed");
      }).catch((error: unknown) => {
        logger.warn({
          stage: "audio_runtime_selftest",
          preparationCode: error instanceof AudioPreparationError ? error.code : "UNKNOWN",
          ...(error instanceof AudioPreparationError ? error.diagnostics : {}),
          providerCalled: false,
        }, "Naqsh audio runtime self-test failed");
      });
    }
  });
}

void start().catch((error: unknown) => {
  logger.error({ err: error }, "Unable to prepare Naqsh data");
  process.exit(1);
});
