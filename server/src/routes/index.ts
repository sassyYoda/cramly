import { Router } from "express";
import multer from "multer";
import * as auth from "../controllers/authController.js";
import * as decks from "../controllers/deckController.js";
import { generate } from "../controllers/generateController.js";
import * as quiz from "../controllers/quizController.js";
import { getStats } from "../controllers/statsController.js";
import * as study from "../controllers/studyController.js";
import { requireAuth } from "../middleware/auth.js";
import { authLimiter, generateLimiter, guestLimiter } from "../middleware/rateLimit.js";
import { validateBody } from "../middleware/validate.js";
import { generateRequestSchema } from "../schemas/ai.js";
import { loginSchema, signupSchema } from "../schemas/auth.js";
import {
  bulkCardsSchema,
  cardInputSchema,
  createDeckSchema,
  updateCardSchema,
  updateDeckSchema,
} from "../schemas/decks.js";
import { createRoomSchema, guestJoinSchema } from "../schemas/quiz.js";
import { studyResultsSchema } from "../schemas/study.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

const authRouter = Router();
authRouter.post("/signup", authLimiter, validateBody(signupSchema), auth.signup);
authRouter.post("/login", authLimiter, validateBody(loginSchema), auth.login);
authRouter.post("/logout", auth.logout);
authRouter.get("/me", requireAuth, auth.me);
authRouter.get("/socket-token", requireAuth, auth.socketToken);

const deckRouter = Router();
deckRouter.use(requireAuth);
deckRouter.get("/", decks.listDecks);
deckRouter.post("/", validateBody(createDeckSchema), decks.createDeck);
deckRouter.get("/:deckId", decks.getDeck);
deckRouter.patch("/:deckId", validateBody(updateDeckSchema), decks.updateDeck);
deckRouter.delete("/:deckId", decks.deleteDeck);
deckRouter.post("/:deckId/cards", validateBody(cardInputSchema), decks.addCard);
deckRouter.post("/:deckId/cards/bulk", validateBody(bulkCardsSchema), decks.addCards);
deckRouter.get("/:deckId/study", study.getStudyQueue);

const cardRouter = Router();
cardRouter.use(requireAuth);
cardRouter.patch("/:cardId", validateBody(updateCardSchema), decks.updateCard);
cardRouter.delete("/:cardId", decks.deleteCard);

const sharedRouter = Router();
sharedRouter.get("/:shareId", decks.getSharedDeck);
sharedRouter.post("/:shareId/copy", requireAuth, decks.copySharedDeck);

const quizRouter = Router();
quizRouter.get("/rooms/:code", quiz.getQuizRoom);
quizRouter.post("/rooms/:code/guest", guestLimiter, validateBody(guestJoinSchema), quiz.joinAsGuest);
quizRouter.post("/rooms", requireAuth, validateBody(createRoomSchema), quiz.createQuizRoom);
quizRouter.get("/history", requireAuth, quiz.getQuizHistory);

export const apiRouter = Router();
apiRouter.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});
apiRouter.use("/auth", authRouter);
apiRouter.use("/decks", deckRouter);
apiRouter.use("/cards", cardRouter);
apiRouter.use("/shared", sharedRouter);
apiRouter.use("/quiz", quizRouter);
apiRouter.post(
  "/generate",
  requireAuth,
  generateLimiter,
  upload.single("file"),
  validateBody(generateRequestSchema),
  generate,
);
apiRouter.post("/study/results", requireAuth, validateBody(studyResultsSchema), study.recordResults);
apiRouter.get("/stats", requireAuth, getStats);
