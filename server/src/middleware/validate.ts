import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { badRequest } from "../lib/errors.js";

export function validateBody(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));
      const first = details[0];
      const message = first ? `${first.field ? `${first.field}: ` : ""}${first.message}` : "Invalid request";
      throw badRequest(message, details);
    }
    req.body = result.data;
    next();
  };
}
