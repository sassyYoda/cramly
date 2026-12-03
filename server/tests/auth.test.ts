import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, resetDb, signupAgent } from "./helpers.js";

beforeEach(resetDb);

describe("auth", () => {
  it("signs up, sets an httpOnly cookie, and returns the user without a password", async () => {
    const response = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Ada", email: "Ada@Example.com", password: "password123" });
    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({ name: "Ada", email: "ada@example.com" });
    expect(response.body.user.passwordHash).toBeUndefined();
    const cookie = String(response.headers["set-cookie"]);
    expect(cookie).toContain("cramly_token=");
    expect(cookie).toContain("HttpOnly");
  });

  it("rejects duplicate emails and weak input", async () => {
    const { email } = await signupAgent();
    const duplicate = await request(app).post("/api/auth/signup").send({ name: "B", email, password: "password123" });
    expect(duplicate.status).toBe(409);
    const weak = await request(app).post("/api/auth/signup").send({ name: "B", email: "b@example.com", password: "short" });
    expect(weak.status).toBe(400);
    expect(weak.body.error).toContain("8 characters");
    const badEmail = await request(app).post("/api/auth/signup").send({ name: "B", email: "nope", password: "password123" });
    expect(badEmail.status).toBe(400);
  });

  it("logs in with correct credentials only", async () => {
    const { email } = await signupAgent();
    const wrong = await request(app).post("/api/auth/login").send({ email, password: "wrong-password" });
    expect(wrong.status).toBe(401);
    const unknown = await request(app).post("/api/auth/login").send({ email: "x@example.com", password: "password123" });
    expect(unknown.status).toBe(401);
    const agent = request.agent(app);
    const ok = await agent.post("/api/auth/login").send({ email, password: "password123" });
    expect(ok.status).toBe(200);
    const me = await agent.get("/api/auth/me");
    expect(me.body.user.email).toBe(email);
  });

  it("protects private routes and clears the session on logout", async () => {
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/decks")).status).toBe(401);
    expect((await request(app).get("/api/stats")).status).toBe(401);
    const forged = await request(app).get("/api/decks").set("Cookie", "cramly_token=not-a-real-token");
    expect(forged.status).toBe(401);

    const { agent } = await signupAgent();
    expect((await agent.get("/api/decks")).status).toBe(200);
    expect((await agent.post("/api/auth/logout")).status).toBe(204);
    expect((await agent.get("/api/decks")).status).toBe(401);
  });

  it("does not accept a socket token as a session cookie", async () => {
    const { agent } = await signupAgent();
    const { body } = await agent.get("/api/auth/socket-token");
    expect(typeof body.token).toBe("string");
    const response = await request(app).get("/api/decks").set("Cookie", `cramly_token=${body.token}`);
    expect(response.status).toBe(401);
  });
});
