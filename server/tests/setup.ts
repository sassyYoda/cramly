import { afterAll, vi } from "vitest";

const parse = vi.fn();

vi.mock("../src/lib/anthropic.js", () => ({
  getAnthropic: () => ({ beta: { messages: { parse } } }),
}));

vi.stubGlobal("__anthropicParse", parse);

afterAll(async () => {
  const { prisma } = await import("../src/lib/prisma.js");
  await prisma.$disconnect();
});
