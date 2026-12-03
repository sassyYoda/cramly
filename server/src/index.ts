import { createServer } from "node:http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { attachQuizSockets } from "./sockets/quiz.js";

const httpServer = createServer(createApp());
attachQuizSockets(httpServer);

httpServer.listen(env.PORT, () => {
  console.log(`Cramly API listening on port ${env.PORT}`);
});

async function shutdown() {
  httpServer.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
