import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

type TokenPurpose = "session" | "socket" | "guest";

interface TokenPayload {
  sub: string;
  purpose: TokenPurpose;
  name: string;
  code: string;
}

export interface GuestIdentity {
  guestId: string;
  name: string;
  code: string;
}

export const GUEST_PREFIX = "guest_";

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

export function signGuestToken(guest: GuestIdentity): string {
  return jwt.sign({ purpose: "guest", name: guest.name, code: guest.code }, env.JWT_SECRET, {
    subject: guest.guestId,
    expiresIn: "3h",
  });
}

export function verifyGuestToken(token: string): GuestIdentity | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as Partial<TokenPayload>;
    if (
      payload.purpose !== "guest" ||
      typeof payload.sub !== "string" ||
      !payload.sub.startsWith(GUEST_PREFIX) ||
      typeof payload.name !== "string" ||
      typeof payload.code !== "string"
    ) {
      return null;
    }
    return { guestId: payload.sub, name: payload.name, code: payload.code };
  } catch {
    return null;
  }
}
