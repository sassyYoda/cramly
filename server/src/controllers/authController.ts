import type { CookieOptions, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { isProduction } from "../config/env.js";
import { conflict, unauthorized } from "../lib/errors.js";
import { AUTH_COOKIE, SESSION_MAX_AGE_MS, signSessionToken, signSocketToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";
import { currentUserId } from "../middleware/auth.js";

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  path: "/",
};

const publicUser = (user: { id: string; name: string; email: string }) => ({
  id: user.id,
  name: user.name,
  email: user.email,
});

function startSession(res: Response, userId: string) {
  res.cookie(AUTH_COOKIE, signSessionToken(userId), { ...cookieOptions, maxAge: SESSION_MAX_AGE_MS });
}

export async function signup(req: Request, res: Response) {
  const { name, email, password } = req.body as { name: string; email: string; password: string };
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw conflict("An account with that email already exists");
  }
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({ data: { name, email, passwordHash } });
  startSession(res, user.id);
  res.status(201).json({ user: publicUser(user) });
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.body as { email: string; password: string };
  const user = await prisma.user.findUnique({ where: { email } });
  const matches = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !matches) {
    throw unauthorized("Incorrect email or password");
  }
  startSession(res, user.id);
  res.json({ user: publicUser(user) });
}

export function logout(_req: Request, res: Response) {
  res.clearCookie(AUTH_COOKIE, cookieOptions);
  res.status(204).end();
}

export async function me(req: Request, res: Response) {
  const user = await prisma.user.findUnique({ where: { id: currentUserId(req) } });
  if (!user) {
    res.clearCookie(AUTH_COOKIE, cookieOptions);
    throw unauthorized();
  }
  res.json({ user: publicUser(user) });
}

export function socketToken(req: Request, res: Response) {
  res.json({ token: signSocketToken(currentUserId(req)) });
}
