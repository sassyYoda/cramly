export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Deck {
  id: string;
  title: string;
  description: string;
  isPublic: boolean;
  shareId: string;
  cardCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Card {
  id: string;
  question: string;
  answer: string;
  position: number;
}

export interface DraftCard {
  question: string;
  answer: string;
}

export interface StudyCard {
  id: string;
  question: string;
  answer: string;
  seen: boolean;
  missedRecently: boolean;
}

export interface DeckStats {
  id: string;
  title: string;
  cardCount: number;
  cardsStudied: number;
  reviews: number;
  accuracy: number | null;
  lastStudiedAt: string | null;
}

export interface QuizHistoryEntry {
  id: string;
  code: string;
  deckId: string | null;
  deckTitle: string;
  endedAt: string | null;
  score: number;
  correctCount: number;
  totalCards: number;
  rank: number;
  playerCount: number;
  wasHost: boolean;
}

export interface Stats {
  totals: {
    decks: number;
    cards: number;
    decksStudied: number;
    reviews: number;
    accuracy: number | null;
    quizzesPlayed: number;
  };
  decks: DeckStats[];
  quizzes: QuizHistoryEntry[];
}

export interface SharedDeck {
  title: string;
  description: string;
  ownerName: string;
  cardCount: number;
  shareId: string;
}

export type QuizPhase = "lobby" | "question" | "reveal" | "finished";

export interface RoomPlayer {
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
  players: RoomPlayer[];
}

export type ActionResult = { ok: true } | { ok: false; error: string };

export interface JoinResponse {
  ok: boolean;
  error?: string;
  state?: RoomState;
  you?: { userId: string; choice: number | null };
}
