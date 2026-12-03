import { z } from "zod";

const question = z.string().trim().min(1, "Question is required").max(500);
const answer = z.string().trim().min(1, "Answer is required").max(500);

export const cardInputSchema = z.object({ question, answer });

export const createDeckSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(100),
  description: z.string().trim().max(500).default(""),
  isPublic: z.boolean().default(false),
  cards: z.array(cardInputSchema).max(200).default([]),
});

export const updateDeckSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(100),
    description: z.string().trim().max(500),
    isPublic: z.boolean(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Nothing to update");

export const bulkCardsSchema = z.object({
  cards: z.array(cardInputSchema).min(1, "Add at least one card").max(200),
});

export const updateCardSchema = z
  .object({ question, answer })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Nothing to update");
