import "dotenv/config";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { prisma } from "./db/prisma.js";

const env = loadEnv();
const app = createApp({
  clientUrl: env.CLIENT_URL,
  jwtSecret: env.JWT_SECRET,
  cookieSecure: env.COOKIE_SECURE,
});

const server = app.listen(env.PORT, () => {
  console.log(`BlockLog server listening on http://localhost:${env.PORT}`);
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down...`);

  server.close(async (err) => {
    try {
      await prisma.$disconnect();
    } catch (disconnectErr) {
      console.error("Error disconnecting Prisma client:", disconnectErr);
    }
    if (err) {
      console.error("Error closing HTTP server:", err);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
