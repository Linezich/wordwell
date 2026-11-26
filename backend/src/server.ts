import "dotenv/config";

import { createServer } from "node:http";
import app from "./app.js";
import { db } from "./prisma/db.js";
import { beginShutdown } from "./shutdown-state.js";
import { logger } from "./utils/logger.js";

const PORT = Number(process.env.PORT ?? 4000);
const SHUTDOWN_TIMEOUT_MS = 25_000;
const server = createServer(app);
let shutdownPromise: Promise<void> | undefined;

const onSigterm = () => { void shutdown("SIGTERM"); };
const onSigint = () => { void shutdown("SIGINT"); };

function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shutdownPromise) return shutdownPromise;

  beginShutdown();
  logger.info({ signal }, "Graceful shutdown started");

  const forceExitTimer = setTimeout(() => {
    logger.error({ timeoutMs: SHUTDOWN_TIMEOUT_MS }, "Graceful shutdown timed out");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  shutdownPromise = (async () => {
    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });

        // Call after close() so no new idle connection can slip into the gap.
        server.closeIdleConnections();
      });
      logger.info("HTTP server drained");
    } catch (error) {
      logger.error({ err: error, signal }, "HTTP server drain failed");
      process.exitCode = 1;
    }

    try {
      await db.close();
      logger.info("Database connection closed");
    } catch (error) {
      logger.error({ err: error, signal }, "Database shutdown failed");
      process.exitCode = 1;
    }

    clearTimeout(forceExitTimer);
    process.off("SIGTERM", onSigterm);
    process.off("SIGINT", onSigint);
  })();

  return shutdownPromise;
}

server.listen(PORT, () => {
  logger.info({ port: PORT }, "Server listening");
  process.on("SIGTERM", onSigterm);
  process.on("SIGINT", onSigint);
});
