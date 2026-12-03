import { z } from "zod";

export const studyResultsSchema = z.object({
  results: z
    .array(z.object({ cardId: z.string().min(1), known: z.boolean() }))
    .min(1)
    .max(500),
});
