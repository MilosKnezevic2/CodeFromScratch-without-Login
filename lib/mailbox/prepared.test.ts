import { describe, expect, it } from "vitest";
import { conversationKey } from "./conversations";
import { REPLY_MAX, parsePreparedAnswer } from "./prepared";

describe("parsePreparedAnswer", () => {
  it("keys the answer to the person's conversation, whatever the case of the address", () => {
    const result = parsePreparedAnswer("  Olivia@Example.com ", "﻿Hi Olivia,\r\n\r\nThanks.\r\n");
    expect(result).toEqual({ ok: true, key: conversationKey("olivia@example.com"), address: "olivia@example.com", text: "Hi Olivia,\n\nThanks." });
  });

  it("refuses an address that could smuggle a header", () => {
    expect(parsePreparedAnswer("olivia@example.com\r\nBcc: x@evil.example", "Hi")).toMatchObject({ ok: false });
    expect(parsePreparedAnswer("not-an-address", "Hi")).toMatchObject({ ok: false });
  });

  it("refuses an empty or oversized answer", () => {
    expect(parsePreparedAnswer("olivia@example.com", "  \n ")).toMatchObject({ ok: false });
    expect(parsePreparedAnswer("olivia@example.com", "x".repeat(REPLY_MAX + 1))).toMatchObject({ ok: false });
  });
});
