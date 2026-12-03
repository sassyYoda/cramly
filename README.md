# Cramly

Cramly turns a student's class notes into flashcard decks and lets friends quiz each other on them live.

- **Generate a deck from notes.** Paste notes or upload a `.txt`, `.md`, or `.pdf` file. Cramly returns question and answer cards you can edit or delete before saving.
- **Manage decks by hand.** Create, rename, and delete decks. Add, edit, and remove cards. Keep a deck private or share it by link.
- **Study solo.** Flip through a deck and mark each card known or missed. Missed cards come back later in the session and more often in later sessions.
- **Host a live quiz room.** Share a six-character code or the QR code on the lobby screen. Players join with just a name, no account needed; hosting requires an account. Everyone answers the same multiple-choice card against a timer, scores update after each card, and a final leaderboard closes the round.
- **See progress.** The dashboard shows decks studied, accuracy per deck, and past quiz results.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, React Router, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL with Prisma ORM |
| Auth | JWT in an httpOnly cookie, bcrypt password hashing |
| Real time | Socket.io |
| AI | Anthropic TypeScript SDK (`claude-haiku-5-5`) |

## Project layout

```
client/   React app
server/   Express API, Socket.io quiz engine, Prisma schema and migrations
  src/routes        URL to controller wiring
  src/controllers   request handlers
  src/middleware    auth, validation, rate limiting, error handling
  src/services      AI generation, study queue, quiz engine, room manager
  src/sockets       Socket.io events for quiz rooms
  tests             Vitest suites
```

## Running locally

You need Node.js 20 or newer and Docker.

```bash
docker compose up -d

cd server
cp .env.example .env
npm install
npx prisma migrate dev
npm run dev
```

In a second terminal:

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` and `/socket.io` to the API on port 4000.

### Environment variables (`server/.env`)

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Secret used to sign session tokens, at least 16 characters |
| `CLIENT_URL` | Allowed frontend origin for CORS and Socket.io. Separate several with commas |
| `ANTHROPIC_API_KEY` | Anthropic API key used for flashcard generation |
| `ANTHROPIC_MODEL` | Model ID, defaults to `claude-haiku-5-5` |
| `PORT` | Port for the API, defaults to 4000 |

Without `ANTHROPIC_API_KEY` everything except note generation works. Live quizzes fall back to using other answers from the same deck as the wrong choices.

## How the AI generation works

The user never sees a conversation. The server makes two kinds of request, both in `server/src/services/flashcardAi.ts`:

1. **Notes to cards.** A system prompt with numbered formatting rules and worked examples, plus the notes wrapped in `<notes>` tags. The response is constrained to a JSON schema, then validated again with Zod, cleaned (labels and stray whitespace stripped, duplicates dropped, lengths capped), and returned as drafts. Nothing is saved until the user reviews them.
2. **Cards to wrong answers.** A second prompt writes three plausible wrong answers per card so quiz rooms can run as multiple choice. Sets that are not exactly three distinct, non-matching answers are discarded.

The model is a small, inexpensive one on purpose, so consistent output depends on the prompt and the validation around it.

## How live quizzes work

The server owns the state of every room (`server/src/services/quizEngine.ts`). It releases one card at a time, runs the timer, accepts one answer per player, and scores a correct answer as 500 points plus up to 500 more for speed. It closes a card when time runs out or everyone connected has answered, reveals the answer with the leaderboard, and moves on. Players who join late start at the current card with zero points. A player who disconnects keeps their score and is restored on reconnect. If the host leaves, the next connected player becomes host. The host can remove a player from the lobby, and a removed player cannot rejoin that room. Guests get a short-lived pass tied to one room, and their names are saved with the results. Results are saved when the round ends.

## Tests

```bash
cd server
npm test
```

The suite runs against a separate `cramly_test` database in the same Docker Postgres and covers auth, deck and card CRUD, ownership rules, AI output handling (with the model mocked), study weighting, stats, the quiz engine, and a full two-player round over real sockets.

## Deployment

**Database (Neon).** Create a project and copy its connection string.

**Backend (Render).** Create a Blueprint from this repository; `render.yaml` defines the web service. Set `DATABASE_URL` to the Neon string, `ANTHROPIC_API_KEY` to your key, and `CLIENT_URL` to the Vercel URL of the frontend. Migrations run on every start.

**Frontend (Vercel).** Import the repository with `client` as the root directory. In `client/vercel.json`, replace `YOUR-RENDER-SERVICE.onrender.com` with the Render hostname so `/api` requests are proxied and the session cookie stays first-party. Set the `VITE_SOCKET_URL` environment variable to the full Render URL, because Socket.io connects to the backend directly.

CORS and Socket.io only accept the origins listed in `CLIENT_URL`, and both hosts serve over HTTPS.
