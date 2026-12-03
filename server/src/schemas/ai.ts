import { z } from "zod";

export const generatedDeckSchema = z.object({
  title: z.string(),
  cards: z.array(z.object({ question: z.string(), answer: z.string() })),
});

export const distractorSetSchema = z.object({
  items: z.array(z.object({ index: z.number(), distractors: z.array(z.string()) })),
});

export const generateRequestSchema = z.object({
  notes: z.string().default(""),
  count: z.coerce.number().int().min(3).max(40).optional(),
});
