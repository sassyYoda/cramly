import type { NextFunction, Request, Response } from "express";
import { unauthorized } from "../lib/errors.js";
import { AUTH_COOKIE, verifyToken } from "../lib/jwt.js";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[AUTH_COOKIE];
  const userId = typeof token === "string" ? verifyToken(token, "session") : null;
  if (!userId) {
    throw unauthorized();
  }
  req.userId = userId;
  next();
}

export function currentUserId(req: Request): string {
  if (!req.userId) {
    throw unauthorized();
  }
  return req.userId;
}
