import Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import { ensureDeckDistractors } from "../src/services/flashcardAi.js";
import { anthropicParse, app, createDeck, resetDb, signupAgent } from "./helpers.js";

const notes =
  "The mitochondria is the powerhouse of the cell and produces ATP through cellular respiration. DNA stores genetic information.";

const reply = (parsed_output: unknown, stop_reason = "end_turn") => ({ stop_reason, parsed_output });

beforeEach(resetDb);

describe("AI generation", () => {
  it("requires a session", async () => {
    expect((await request(app).post("/api/generate").send({ notes })).status).toBe(401);
  });

  it("returns cleaned draft cards without saving them", async () => {
    const { agent } = await signupAgent();
    anthropicParse.mockResolvedValue(
      reply({
        title: "  Cell Biology  ",
        cards: [
          { question: " Q: What  produces ATP? ", answer: " Answer: Mitochondria. " },
          { question: "what produces atp?", answer: "Duplicate" },
          { question: "", answer: "No question" },
          { question: "What stores genetic information?", answer: "DNA" },
        ],
      }),
    );
    const response = await agent.post("/api/generate").send({ notes, count: 5 });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      title: "Cell Biology",
      cards: [
        { question: "What produces ATP?", answer: "Mitochondria" },
        { question: "What stores genetic information?", answer: "DNA" },
      ],
    });
    expect(await prisma.card.count()).toBe(0);

    const call = anthropicParse.mock.calls[0]![0];
    expect(call.model).toBe("claude-haiku-5-5");
    expect(call.output_config.format.type).toBe("json_schema");
    expect(JSON.stringify(call.messages)).toContain("powerhouse of the cell");
    expect(JSON.stringify(call.messages)).toContain("exactly 5 cards");
  });

  it("accepts uploaded text and PDF files", async () => {
    const { agent } = await signupAgent();
    anthropicParse.mockResolvedValue(reply({ title: "T", cards: [{ question: "Q?", answer: "A" }] }));

    const text = await agent.post("/api/generate").attach("file", Buffer.from(notes), "lecture.md");
    expect(text.status).toBe(200);
    expect(JSON.stringify(anthropicParse.mock.calls[0]![0].messages)).toContain("powerhouse of the cell");

    const pdf = await agent
      .post("/api/generate")
      .attach("file", Buffer.from("%PDF-1.4 fake"), { filename: "notes.pdf", contentType: "application/pdf" });
    expect(pdf.status).toBe(200);
    const blocks = anthropicParse.mock.calls[1]![0].messages[0].content;
    expect(blocks[0]).toMatchObject({ type: "document", source: { media_type: "application/pdf" } });

    const image = await agent
      .post("/api/generate")
      .attach("file", Buffer.from("x"), { filename: "photo.png", contentType: "image/png" });
    expect(image.status).toBe(400);
  });

  it("rejects notes that are too short or too long without calling the model", async () => {
    const { agent } = await signupAgent();
    expect((await agent.post("/api/generate").send({ notes: "too short" })).status).toBe(400);
    expect((await agent.post("/api/generate").send({ notes: "a".repeat(60001) })).status).toBe(413);
    expect(anthropicParse).not.toHaveBeenCalled();
  });

  it("maps model failures to clear errors", async () => {
    const { agent } = await signupAgent();

    anthropicParse.mockResolvedValue(reply({ title: "T", cards: [] }));
    expect((await agent.post("/api/generate").send({ notes })).status).toBe(422);

    anthropicParse.mockResolvedValue(reply(null, "refusal"));
    expect((await agent.post("/api/generate").send({ notes })).status).toBe(422);

    anthropicParse.mockResolvedValue(reply({ title: "T", cards: "nope" }));
    expect((await agent.post("/api/generate").send({ notes })).status).toBe(502);

    anthropicParse.mockRejectedValue(new Anthropic.RateLimitError(429, undefined, "slow down", new Headers()));
    expect((await agent.post("/api/generate").send({ notes })).status).toBe(429);

    anthropicParse.mockRejectedValue(new Anthropic.AuthenticationError(401, undefined, "bad key", new Headers()));
    const unconfigured = await agent.post("/api/generate").send({ notes });
    expect(unconfigured.status).toBe(503);
    expect(unconfigured.body.error).toContain("not configured");
  });

  it("stores three validated distractors per card and skips bad sets", async () => {
    const { agent } = await signupAgent();
    const { deck } = await createDeck(agent);
    await new Promise((resolve) => setTimeout(resolve, 50));
    anthropicParse.mockReset();
    anthropicParse.mockResolvedValue(
      reply({
        items: [
          { index: 0, distractors: ["Ribosome", "Nucleus", "Golgi apparatus"] },
          { index: 1, distractors: ["RNA", "dna", "RNA"] },
          { index: 2, distractors: ["Respiration", "Fermentation", "Transpiration", "Extra"] },
          { index: 9, distractors: ["A", "B", "C"] },
        ],
      }),
    );
    await ensureDeckDistractors(deck.id);
    const cards = await prisma.card.findMany({ where: { deckId: deck.id }, orderBy: { position: "asc" } });
    expect(cards.map((card) => card.distractors)).toEqual([
      ["Ribosome", "Nucleus", "Golgi apparatus"],
      [],
      ["Respiration", "Fermentation", "Transpiration"],
      [],
    ]);

    anthropicParse.mockClear();
    anthropicParse.mockRejectedValue(new Error("down"));
    await expect(ensureDeckDistractors(deck.id)).resolves.toBeUndefined();
    const payload = JSON.parse(anthropicParse.mock.calls[0]![0].messages[0].content[0].text);
    expect(payload).toHaveLength(2);
  });
});
