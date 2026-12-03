import { z } from "zod";

export const guestJoinSchema = z.object({
  name: z
    .string()
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, "Enter a name").max(20, "Keep your name to 20 characters or fewer")),
});

export const createRoomSchema = z.object({
  deckId: z.string().min(1),
  timeLimitSeconds: z.number().int().min(5).max(60).default(20),
  cardCount: z.number().int().min(1).max(50).optional(),
});
