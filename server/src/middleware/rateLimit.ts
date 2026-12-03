import rateLimit from "express-rate-limit";
import { isTest } from "../config/env.js";

function limiter(windowMs: number, limit: number, message: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: () => isTest,
    message: { error: message },
  });
}

export const authLimiter = limiter(15 * 60 * 1000, 50, "Too many attempts, try again in a few minutes");
export const generateLimiter = limiter(60 * 60 * 1000, 30, "Generation limit reached, try again later");
