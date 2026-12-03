import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

type TokenPurpose = "session" | "socket";

interface TokenPayload {
  sub: string;
  purpose: TokenPurpose;
}

export const AUTH_COOKIE = "cramly_token";
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function signSessionToken(userId: string): string {
  return jwt.sign({ purpose: "session" }, env.JWT_SECRET, { subject: userId, expiresIn: "7d" });
}

export function signSocketToken(userId: string): string {
  return jwt.sign({ purpose: "socket" }, env.JWT_SECRET, { subject: userId, expiresIn: "2m" });
}

export function verifyToken(token: string, purpose: TokenPurpose): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as Partial<TokenPayload>;
    if (payload.purpose !== purpose || typeof payload.sub !== "string") {
      return null;
    }
    return payload.sub;
  } catch {
    return null;
  }
}
