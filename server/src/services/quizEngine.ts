import { shuffle, type Rng } from "../lib/random.js";

export type QuizPhase = "lobby" | "question" | "reveal" | "finished";

export interface QuizCard {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
}

export interface SourceCard {
  id: string;
  question: string;
  answer: string;
  distractors: string[];
}

export interface QuizPlayerState {
  userId: string;
  name: string;
  score: number;
  correctCount: number;
  connected: boolean;
  lastPoints: number;
  order: number;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  score: number;
  correctCount: number;
  connected: boolean;
  lastPoints: number;
  rank: number;
}

export interface RoomState {
  code: string;
  deckTitle: string;
  phase: QuizPhase;
  hostId: string;
  index: number;
  total: number;
  timeLimitMs: number;
  serverNow: number;
  endsAt: number | null;
  question: { text: string; options: string[] } | null;
  answeredIds: string[];
  reveal: { correctIndex: number; choices: Record<string, number> } | null;
  players: LeaderboardEntry[];
}

export type ActionResult = { ok: true } | { ok: false; error: string };

export interface RoomOptions {
  code: string;
  sessionId: string;
  deckTitle: string;
  hostId: string;
  cards: QuizCard[];
  timeLimitMs: number;
  revealMs?: number;
  emptyGraceMs?: number;
  onChange?: (room: QuizRoom) => void;
  onStart?: (room: QuizRoom) => void;
  onFinish?: (room: QuizRoom) => void;
  onAbandon?: (room: QuizRoom) => void;
}

export const MAX_PLAYERS = 50;
export const BASE_POINTS = 500;
export const SPEED_POINTS = 500;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function buildQuizCards(cards: readonly SourceCard[], rng: Rng = Math.random): QuizCard[] {
  return cards.map((card) => {
    const wrong: string[] = [];
    const add = (candidate: string) => {
      if (wrong.length < 3 && !same(candidate, card.answer) && !wrong.some((item) => same(item, candidate))) {
        wrong.push(candidate);
      }
    };
    card.distractors.forEach(add);
    if (wrong.length < 3) {
      shuffle(
        cards.filter((other) => other.id !== card.id).map((other) => other.answer),
        rng,
      ).forEach(add);
    }
    const options = shuffle([card.answer, ...wrong], rng);
    return { id: card.id, question: card.question, options, correctIndex: options.indexOf(card.answer) };
  });
}

export function scoreAnswer(elapsedMs: number, timeLimitMs: number): number {
  const remaining = Math.min(1, Math.max(0, 1 - elapsedMs / timeLimitMs));
  return Math.round(BASE_POINTS + SPEED_POINTS * remaining);
}

export class QuizRoom {
  readonly code: string;
  readonly sessionId: string;
  readonly deckTitle: string;
  readonly cards: QuizCard[];
  readonly timeLimitMs: number;
  readonly revealMs: number;
  readonly emptyGraceMs: number;
  hostId: string;
  phase: QuizPhase = "lobby";
  index = -1;

  private players = new Map<string, QuizPlayerState>();
  private answers = new Map<string, { choice: number; at: number }>();
  private questionStartedAt = 0;
  private endsAt: number | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private joinCounter = 0;
  private banned = new Set<string>();
  private readonly ownerId: string;
  private callbacks: Pick<RoomOptions, "onChange" | "onStart" | "onFinish" | "onAbandon">;

  constructor(options: RoomOptions) {
    this.code = options.code;
    this.sessionId = options.sessionId;
    this.deckTitle = options.deckTitle;
    this.hostId = options.hostId;
    this.ownerId = options.hostId;
    this.cards = options.cards;
    this.timeLimitMs = options.timeLimitMs;
    this.revealMs = options.revealMs ?? 5000;
    this.emptyGraceMs = options.emptyGraceMs ?? 60000;
    this.callbacks = options;
    this.graceTimer = setTimeout(() => this.abandon(), this.emptyGraceMs);
  }

  connect(userId: string, name: string): ActionResult {
    if (this.banned.has(userId)) {
      return { ok: false, error: "The host removed you from this room" };
    }
    let player = this.players.get(userId);
    if (!player) {
      if (this.phase === "finished") {
        return { ok: false, error: "This quiz has already ended" };
      }
      if (this.players.size >= MAX_PLAYERS) {
        return { ok: false, error: "This room is full" };
      }
      player = {
        userId,
        name: this.uniqueName(name),
        score: 0,
        correctCount: 0,
        connected: true,
        lastPoints: 0,
        order: this.joinCounter,
      };
      this.joinCounter += 1;
      this.players.set(userId, player);
    }
    player.connected = true;
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
    this.ensureHost();
    this.changed();
    return { ok: true };
  }

  disconnect(userId: string): void {
    const player = this.players.get(userId);
    if (!player || !player.connected) {
      return;
    }
    player.connected = false;
    this.ensureHost();
    if (this.connectedPlayers().length === 0) {
      if (this.phase !== "finished" && !this.graceTimer) {
        this.graceTimer = setTimeout(() => this.abandon(), this.emptyGraceMs);
      }
    } else if (this.phase === "question" && this.everyoneAnswered()) {
      this.closeQuestion();
      return;
    }
    this.changed();
  }

  start(userId: string): ActionResult {
    if (userId !== this.hostId) {
      return { ok: false, error: "Only the host can start the quiz" };
    }
    if (this.phase !== "lobby") {
      return { ok: false, error: "The quiz has already started" };
    }
    this.callbacks.onStart?.(this);
    this.openQuestion();
    return { ok: true };
  }

  answer(userId: string, index: number, choice: number): ActionResult {
    const card = this.cards[this.index];
    if (this.phase !== "question" || !card || index !== this.index) {
      return { ok: false, error: "That question is closed" };
    }
    if (!this.players.has(userId)) {
      return { ok: false, error: "You are not in this room" };
    }
    if (this.answers.has(userId)) {
      return { ok: false, error: "You already answered" };
    }
    if (!Number.isInteger(choice) || choice < 0 || choice >= card.options.length) {
      return { ok: false, error: "Invalid answer" };
    }
    const now = Date.now();
    if (this.endsAt !== null && now > this.endsAt) {
      return { ok: false, error: "Time is up" };
    }
    this.answers.set(userId, { choice, at: now });
    if (this.everyoneAnswered()) {
      this.closeQuestion();
    } else {
      this.changed();
    }
    return { ok: true };
  }

  kick(userId: string, targetId: string): ActionResult {
    if (userId !== this.hostId) {
      return { ok: false, error: "Only the host can remove players" };
    }
    if (targetId === userId) {
      return { ok: false, error: "You cannot remove yourself" };
    }
    if (this.phase === "finished") {
      return { ok: false, error: "The quiz has already ended" };
    }
    if (!this.players.delete(targetId)) {
      return { ok: false, error: "That player is not in the room" };
    }
    this.answers.delete(targetId);
    this.banned.add(targetId);
    if (this.phase === "question" && this.everyoneAnswered()) {
      this.closeQuestion();
    } else {
      this.changed();
    }
    return { ok: true };
  }

  skip(userId: string): ActionResult {
    if (userId !== this.hostId) {
      return { ok: false, error: "Only the host can move on" };
    }
    if (this.phase !== "reveal") {
      return { ok: false, error: "Nothing to skip right now" };
    }
    this.advance();
    return { ok: true };
  }

  end(userId: string): ActionResult {
    if (userId !== this.hostId) {
      return { ok: false, error: "Only the host can end the quiz" };
    }
    if (this.phase !== "question" && this.phase !== "reveal") {
      return { ok: false, error: "There is no quiz running to end" };
    }
    if (this.phase === "question") {
      this.closeQuestion();
    }
    this.finish();
    return { ok: true };
  }

  choiceFor(userId: string): number | null {
    return this.answers.get(userId)?.choice ?? null;
  }

  hasPlayer(userId: string): boolean {
    return this.players.has(userId);
  }

  leaderboard(): LeaderboardEntry[] {
    const sorted = [...this.players.values()].sort(
      (a, b) => b.score - a.score || b.correctCount - a.correctCount || a.order - b.order,
    );
    let rank = 0;
    let previous: number | null = null;
    return sorted.map((player, position) => {
      if (previous === null || player.score !== previous) {
        rank = position + 1;
        previous = player.score;
      }
      return {
        userId: player.userId,
        name: player.name,
        score: player.score,
        correctCount: player.correctCount,
        connected: player.connected,
        lastPoints: player.lastPoints,
        rank,
      };
    });
  }

  state(): RoomState {
    const card = this.cards[this.index];
    const showCard = card && (this.phase === "question" || this.phase === "reveal");
    const choices: Record<string, number> = {};
    this.answers.forEach((value, userId) => {
      choices[userId] = value.choice;
    });
    return {
      code: this.code,
      deckTitle: this.deckTitle,
      phase: this.phase,
      hostId: this.hostId,
      index: this.index,
      total: this.cards.length,
      timeLimitMs: this.timeLimitMs,
      serverNow: Date.now(),
      endsAt: this.endsAt,
      question: showCard ? { text: card.question, options: card.options } : null,
      answeredIds: [...this.answers.keys()],
      reveal: card && this.phase === "reveal" ? { correctIndex: card.correctIndex, choices } : null,
      players: this.leaderboard(),
    };
  }

  destroy(): void {
    this.clearPhaseTimer();
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
  }

  private uniqueName(name: string): string {
    const taken = new Set([...this.players.values()].map((player) => player.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) {
      return name;
    }
    let suffix = 2;
    while (taken.has(`${name} ${suffix}`.toLowerCase())) {
      suffix += 1;
    }
    return `${name} ${suffix}`;
  }

  private connectedPlayers(): QuizPlayerState[] {
    return [...this.players.values()].filter((player) => player.connected);
  }

  private everyoneAnswered(): boolean {
    const connected = this.connectedPlayers();
    return connected.length > 0 && connected.every((player) => this.answers.has(player.userId));
  }

  private ensureHost(): void {
    if (this.players.get(this.ownerId)?.connected) {
      this.hostId = this.ownerId;
      return;
    }
    if (this.players.get(this.hostId)?.connected) {
      return;
    }
    const next = this.connectedPlayers().sort((a, b) => a.order - b.order)[0];
    if (next) {
      this.hostId = next.userId;
    }
  }

  private openQuestion(): void {
    this.clearPhaseTimer();
    this.index += 1;
    this.phase = "question";
    this.answers.clear();
    this.players.forEach((player) => {
      player.lastPoints = 0;
    });
    this.questionStartedAt = Date.now();
    this.endsAt = this.questionStartedAt + this.timeLimitMs;
    this.phaseTimer = setTimeout(() => this.closeQuestion(), this.timeLimitMs);
    this.changed();
  }

  private closeQuestion(): void {
    const card = this.cards[this.index];
    if (this.phase !== "question" || !card) {
      return;
    }
    this.clearPhaseTimer();
    this.answers.forEach((value, userId) => {
      const player = this.players.get(userId);
      if (player && value.choice === card.correctIndex) {
        const points = scoreAnswer(value.at - this.questionStartedAt, this.timeLimitMs);
        player.score += points;
        player.lastPoints = points;
        player.correctCount += 1;
      }
    });
    this.phase = "reveal";
    this.endsAt = Date.now() + this.revealMs;
    this.phaseTimer = setTimeout(() => this.advance(), this.revealMs);
    this.changed();
  }

  private advance(): void {
    if (this.phase !== "reveal") {
      return;
    }
    if (this.index + 1 < this.cards.length) {
      this.openQuestion();
    } else {
      this.finish();
    }
  }

  private finish(): void {
    this.clearPhaseTimer();
    this.phase = "finished";
    this.endsAt = null;
    this.changed();
    this.callbacks.onFinish?.(this);
  }

  private abandon(): void {
    this.graceTimer = null;
    if (this.connectedPlayers().length > 0 || this.phase === "finished") {
      return;
    }
    this.destroy();
    this.callbacks.onAbandon?.(this);
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private changed(): void {
    this.callbacks.onChange?.(this);
  }
}
