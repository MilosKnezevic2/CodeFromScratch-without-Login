import { conversationKey } from "./conversations";

/** The longest answer the inbox sends or saves. */
export const REPLY_MAX = 20_000;

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

export type PreparedInput = { ok: true; key: string; address: string; text: string } | { ok: false; error: string };

/**
 * Checks an answer prepared outside the admin (scripts/prepare-reply.mts)
 * before it is stored for a conversation. Only the text is kept: the
 * recipient, subject, quote and threading are worked out when the operator
 * sends it or saves it to Drafts, exactly as for an answer typed in the box.
 */
export function parsePreparedAnswer(address: unknown, text: unknown): PreparedInput {
  const normalized = typeof address === "string" ? address.trim().toLowerCase() : "";
  if (!EMAIL.test(normalized) || normalized.length > 254) return { ok: false, error: "Give the person's email address, e.g. --to olivia@example.com." };
  const body = typeof text === "string" ? text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").trim() : "";
  if (!body) return { ok: false, error: "The answer file is empty." };
  if (body.length > REPLY_MAX) return { ok: false, error: `The answer is too long (at most ${REPLY_MAX.toLocaleString("en")} characters).` };
  return { ok: true, key: conversationKey(normalized), address: normalized, text: body };
}
