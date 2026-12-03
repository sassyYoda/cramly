import { z } from "zod";

export const createRoomSchema = z.object({
  deckId: z.string().min(1),
  timeLimitSeconds: z.number().int().min(5).max(60).default(20),
  cardCount: z.number().int().min(1).max(50).optional(),
});
