import { execSync } from "node:child_process";

export default function setup() {
  execSync("npx prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: "postgresql://cramly:cramly@localhost:5432/cramly_test" },
  });
}
