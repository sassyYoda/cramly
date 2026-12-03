import type { Request, Response } from "express";
import { badRequest, HttpError } from "../lib/errors.js";
import { generateCards } from "../services/flashcardAi.js";

const MAX_NOTES_LENGTH = 60000;
const MIN_NOTES_LENGTH = 30;
const TEXT_EXTENSIONS = [".txt", ".md", ".markdown"];

function fileKind(file: Express.Multer.File): "pdf" | "text" | null {
  const name = file.originalname.toLowerCase();
  if (file.mimetype === "application/pdf" || name.endsWith(".pdf")) {
    return "pdf";
  }
  if (TEXT_EXTENSIONS.some((extension) => name.endsWith(extension)) || file.mimetype.startsWith("text/")) {
    return "text";
  }
  return null;
}

export async function generate(req: Request, res: Response) {
  const body = req.body as { notes: string; count?: number };
  let notes = body.notes.trim();
  let pdfBase64: string | undefined;

  if (req.file) {
    const kind = fileKind(req.file);
    if (!kind) {
      throw badRequest("Upload a .txt, .md, or .pdf file");
    }
    if (kind === "pdf") {
      pdfBase64 = req.file.buffer.toString("base64");
    } else {
      notes = [notes, req.file.buffer.toString("utf8").trim()].filter(Boolean).join("\n\n");
    }
  }

  if (!pdfBase64 && notes.length < MIN_NOTES_LENGTH) {
    throw badRequest("Paste or upload at least a few sentences of notes");
  }
  if (notes.length > MAX_NOTES_LENGTH) {
    throw new HttpError(
      413,
      `Those notes are too long (${notes.length.toLocaleString("en-US")} characters). Split them into sections of ${MAX_NOTES_LENGTH.toLocaleString("en-US")} or fewer.`,
    );
  }

  const result = await generateCards({ notes, pdfBase64, count: body.count });
  res.json(result);
}
