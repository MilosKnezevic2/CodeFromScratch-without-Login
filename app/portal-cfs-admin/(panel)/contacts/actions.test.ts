import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  contactSubmission: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
  mailConversation: { upsert: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
}));
const admin = vi.hoisted(() => vi.fn());
const audit = vi.hoisted(() => vi.fn());
const imap = vi.hoisted(() => ({
  withMailbox: vi.fn(),
  conversationHeaders: vi.fn(),
  readBodies: vi.fn(),
  saveToSent: vi.fn(),
  saveToDrafts: vi.fn(),
  listHeaders: vi.fn(),
  setSeen: vi.fn(),
  trashInbox: vi.fn(),
  markInboxRead: vi.fn(),
}));
const send = vi.hoisted(() => vi.fn());
const build = vi.hoisted(() => vi.fn());
const config = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/admin-guard", () => ({ isAdminRequest: admin }));
vi.mock("@/lib/audit", () => ({ recordAudit: audit }));
vi.mock("@/lib/mailbox/imap", () => imap);
vi.mock("@/lib/mailbox/send", () => ({ sendReply: send, buildReply: build }));
vi.mock("@/lib/mailbox/config", async (original) => ({ ...(await original<object>()), mailboxConfig: config }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { conversationKey } from "@/lib/mailbox/conversations";
import { deleteConversationAction, markConversationReadAction, markUnreadAction, saveAllPreparedAction, saveDraftAction, sendReplyAction, setDoneAction } from "./actions";

const ADDRESS = "olivia@example.com";
const KEY = conversationKey(ADDRESS);
const CONFIG = { user: "office@codefromscratch.org", password: "x", imap: {}, smtp: {}, fromName: "CodeFromScratch", saveSent: true };
const theirMail = {
  folder: "inbox",
  uid: 7,
  messageId: "<their@example.com>",
  references: ["<first@cfs>"],
  from: { name: "Olivia Bennett", address: ADDRESS },
  to: [{ name: "", address: "office@codefromscratch.org" }],
  replyTo: [],
  subject: "Re: Typo",
  date: new Date("2026-11-20T10:00:00Z"),
  seen: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  admin.mockResolvedValue(true);
  config.mockReturnValue(CONFIG);
  db.contactSubmission.findMany.mockResolvedValue([]);
  db.contactSubmission.deleteMany.mockResolvedValue({ count: 1 });
  imap.withMailbox.mockImplementation(async (_c: unknown, run: (client: object, folders: object) => unknown) => run({}, { inbox: "INBOX", sent: "Sent", trash: "Trash", drafts: "Drafts" }));
  imap.conversationHeaders.mockResolvedValue([theirMail]);
  imap.readBodies.mockResolvedValue([{ folder: "inbox", uid: 7, text: "Thanks!", attachments: [] }]);
  send.mockResolvedValue({ messageId: "<new@cfs>", raw: Buffer.from("raw") });
  imap.saveToSent.mockResolvedValue(undefined);
  build.mockResolvedValue({ messageId: "<draft@cfs>", raw: Buffer.from("draft") });
  imap.saveToDrafts.mockResolvedValue(undefined);
});

describe("sendReplyAction", () => {
  it("does nothing without an admin session", async () => {
    admin.mockResolvedValue(false);
    expect(await sendReplyAction(KEY, ADDRESS, "Hi")).toMatchObject({ ok: false });
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses an address that is not the conversation's, so a reply cannot be pointed elsewhere", async () => {
    expect(await sendReplyAction(KEY, "someone@else.example", "Hi")).toMatchObject({ ok: false });
    expect(await sendReplyAction(KEY, `${ADDRESS}\r\nBcc: x@evil.example`, "Hi")).toMatchObject({ ok: false });
    expect(send).not.toHaveBeenCalled();
  });

  it("answers the latest mail: threaded onto it, quoted under the text, filed in Sent", async () => {
    expect(await sendReplyAction(KEY, "Olivia@Example.com", "  Glad it works.  ")).toEqual({ ok: true });
    const reply = send.mock.calls[0][1];
    expect(reply).toMatchObject({
      to: { name: "Olivia Bennett", address: ADDRESS },
      subject: "Re: Typo",
      inReplyTo: "<their@example.com>",
      references: ["<first@cfs>", "<their@example.com>"],
    });
    expect(reply.text).toMatch(/^Glad it works\.\n\nOn .+, Olivia Bennett wrote:\n> Thanks!$/);
    expect(imap.saveToSent).toHaveBeenCalled();
    expect(db.mailConversation.deleteMany).toHaveBeenCalledWith({ where: { key: KEY } });
    expect(audit).toHaveBeenCalledWith("contact.reply", { ref: KEY });
  });

  it("says plainly when the mailbox is not connected", async () => {
    config.mockReturnValue(null);
    expect(await sendReplyAction(KEY, ADDRESS, "Hi")).toMatchObject({ ok: false, error: expect.stringMatching(/not connected/) });
  });

  it("reports a failed send and records nothing", async () => {
    send.mockRejectedValue(new Error("535 auth"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendReplyAction(KEY, ADDRESS, "Hi")).toMatchObject({ ok: false });
    expect(audit).not.toHaveBeenCalled();
  });

  it("refuses an empty answer", async () => {
    expect(await sendReplyAction(KEY, ADDRESS, "   ")).toMatchObject({ ok: false });
  });
});

describe("saveDraftAction", () => {
  it("files the answer in Drafts, threaded and quoted like a sent reply, and sends nothing", async () => {
    expect(await saveDraftAction(KEY, ADDRESS, "Draft text")).toEqual({ ok: true });
    expect(send).not.toHaveBeenCalled();
    const reply = build.mock.calls[0][1];
    expect(reply).toMatchObject({ to: { name: "Olivia Bennett", address: ADDRESS }, subject: "Re: Typo", inReplyTo: "<their@example.com>" });
    expect(reply.text).toMatch(/^Draft text\n\nOn .+, Olivia Bennett wrote:\n> Thanks!$/);
    expect(imap.saveToDrafts).toHaveBeenCalledWith({}, expect.objectContaining({ drafts: "Drafts" }), Buffer.from("draft"));
    expect(imap.saveToSent).not.toHaveBeenCalled();
  });

  it("drops the prepared answer once it is in Drafts, but keeps the conversation's Done state", async () => {
    await saveDraftAction(KEY, ADDRESS, "Draft text");
    expect(db.mailConversation.updateMany).toHaveBeenCalledWith({ where: { key: KEY }, data: { draft: null, draftAt: null } });
    expect(db.mailConversation.deleteMany).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith("contact.draft", { ref: KEY });
  });

  it("quotes the form message when they only wrote through the site", async () => {
    imap.conversationHeaders.mockResolvedValue([]);
    db.contactSubmission.findMany.mockResolvedValue([
      { id: "f1", name: "Olivia Bennett", email: ADDRESS, subject: "Write for us: Grid", message: "My pitch", read: true, createdAt: new Date("2026-11-28T10:00:00Z") },
    ]);
    await saveDraftAction(KEY, ADDRESS, "Thanks for the pitch.");
    const reply = build.mock.calls[0][1];
    expect(reply).toMatchObject({ subject: "Re: Write for us: Grid", inReplyTo: null });
    expect(reply.text).toMatch(/^Thanks for the pitch\.\n\nOn .+, Olivia Bennett wrote:\n> My pitch$/);
  });

  it("has the same guards as Send", async () => {
    admin.mockResolvedValue(false);
    expect(await saveDraftAction(KEY, ADDRESS, "Hi")).toMatchObject({ ok: false });
    admin.mockResolvedValue(true);
    expect(await saveDraftAction(KEY, "someone@else.example", "Hi")).toMatchObject({ ok: false });
    expect(await saveDraftAction(KEY, ADDRESS, "  ")).toMatchObject({ ok: false });
    expect(imap.saveToDrafts).not.toHaveBeenCalled();
  });

  it("keeps the prepared answer and records nothing when the mailbox refuses the draft", async () => {
    imap.saveToDrafts.mockRejectedValue(new Error("no Drafts"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await saveDraftAction(KEY, ADDRESS, "Hi")).toMatchObject({ ok: false, error: expect.stringMatching(/Drafts/) });
    expect(db.mailConversation.updateMany).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("saveAllPreparedAction", () => {
  const OTHER = "noah@example.com";
  const form = (email: string, name: string) => ({ id: email, name, email, subject: "Write for us: Topic", message: "Pitch", read: true, createdAt: new Date("2026-12-01T10:00:00Z") });

  beforeEach(() => {
    db.mailConversation.findMany.mockResolvedValue([
      { key: KEY, draft: "Answer for Olivia" },
      { key: conversationKey(OTHER), draft: "Answer for Noah" },
    ]);
    db.contactSubmission.findMany.mockResolvedValue([form(ADDRESS, "Olivia Bennett"), form(OTHER, "Noah Price")]);
    imap.conversationHeaders.mockResolvedValue([]);
  });

  it("files every prepared answer in Drafts over one connection and clears exactly what was saved", async () => {
    expect(await saveAllPreparedAction()).toEqual({ ok: true, saved: 2, failed: [] });
    expect(imap.withMailbox).toHaveBeenCalledTimes(1);
    expect(imap.saveToDrafts).toHaveBeenCalledTimes(2);
    expect(send).not.toHaveBeenCalled();
    expect(build.mock.calls.map((c) => c[1].to.address)).toEqual([ADDRESS, OTHER]);
    expect(build.mock.calls[0][1].text).toMatch(/^Answer for Olivia\n\nOn .+, Olivia Bennett wrote:\n> Pitch$/);
    expect(db.mailConversation.updateMany).toHaveBeenCalledWith({ where: { key: KEY, draft: "Answer for Olivia" }, data: { draft: null, draftAt: null } });
    expect(audit).toHaveBeenCalledWith("contact.draft-all", { saved: 2, failed: 0 });
  });

  it("keeps an answer prepared and names it when its draft is refused, and carries on with the rest", async () => {
    imap.saveToDrafts.mockRejectedValueOnce(new Error("quota"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await saveAllPreparedAction()).toEqual({ ok: true, saved: 1, failed: [ADDRESS] });
    expect(db.mailConversation.updateMany).toHaveBeenCalledTimes(1);
    expect(db.mailConversation.updateMany).toHaveBeenCalledWith({ where: { key: conversationKey(OTHER), draft: "Answer for Noah" }, data: { draft: null, draftAt: null } });
  });

  it("finds the address of a conversation that started by email in the recent mail", async () => {
    db.contactSubmission.findMany.mockResolvedValue([form(OTHER, "Noah Price")]);
    imap.listHeaders.mockResolvedValue([theirMail]);
    expect(await saveAllPreparedAction()).toMatchObject({ ok: true, saved: 2 });
    expect(build.mock.calls.map((c) => c[1].to.address)).toContain(ADDRESS);
  });

  it("saves nothing and says so when the mailbox cannot be reached", async () => {
    imap.withMailbox.mockRejectedValue(new Error("timeout"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await saveAllPreparedAction()).toMatchObject({ ok: false });
    expect(db.mailConversation.updateMany).not.toHaveBeenCalled();
  });

  it("does nothing without an admin session or a connected mailbox", async () => {
    admin.mockResolvedValue(false);
    expect(await saveAllPreparedAction()).toMatchObject({ ok: false });
    admin.mockResolvedValue(true);
    config.mockReturnValue(null);
    expect(await saveAllPreparedAction()).toMatchObject({ ok: false, error: expect.stringMatching(/not connected/) });
    expect(imap.saveToDrafts).not.toHaveBeenCalled();
  });
});

describe("deleteConversationAction", () => {
  it("moves their mails to Trash before deleting the form messages", async () => {
    expect(await deleteConversationAction(KEY, ADDRESS)).toEqual({ ok: true });
    expect(imap.trashInbox).toHaveBeenCalledWith({}, expect.anything(), [7]);
    expect(db.contactSubmission.deleteMany).toHaveBeenCalledWith({ where: { email: { equals: ADDRESS, mode: "insensitive" } } });
  });

  it("deletes nothing when the mailbox cannot be reached", async () => {
    imap.withMailbox.mockRejectedValue(new Error("timeout"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await deleteConversationAction(KEY, ADDRESS)).toMatchObject({ ok: false });
    expect(db.contactSubmission.deleteMany).not.toHaveBeenCalled();
  });
});

describe("setDoneAction", () => {
  it("files and unfiles a conversation by its key", async () => {
    await setDoneAction(KEY, true);
    expect(db.mailConversation.upsert).toHaveBeenCalledWith({ where: { key: KEY }, create: { key: KEY, archivedAt: expect.any(Date) }, update: { archivedAt: expect.any(Date) } });
    await setDoneAction("not-a-key", true);
    expect(db.mailConversation.upsert).toHaveBeenCalledTimes(1);
  });
});

describe("reading and unreading", () => {
  it("marks their unseen mail read in the mailbox and their form messages read", async () => {
    imap.conversationHeaders.mockResolvedValue([{ ...theirMail, seen: false }, { ...theirMail, uid: 8, seen: true }]);
    await markConversationReadAction(KEY, ADDRESS);
    expect(imap.setSeen).toHaveBeenCalledWith({}, expect.anything(), [7], true);
    expect(db.contactSubmission.updateMany).toHaveBeenCalledWith({ where: { email: { equals: ADDRESS, mode: "insensitive" }, read: false }, data: { read: true } });
  });

  it("marks the latest mail from them unread when it is newer than their form message", async () => {
    db.contactSubmission.findFirst.mockResolvedValue({ id: "f1", createdAt: new Date("2026-01-01") });
    expect(await markUnreadAction(KEY, ADDRESS)).toEqual({ ok: true });
    expect(imap.setSeen).toHaveBeenCalledWith({}, expect.anything(), [7], false);
    expect(db.contactSubmission.update).not.toHaveBeenCalled();
  });

  it("marks the form message unread when nothing came by mail", async () => {
    imap.conversationHeaders.mockResolvedValue([]);
    db.contactSubmission.findFirst.mockResolvedValue({ id: "f1", createdAt: new Date("2026-01-01") });
    await markUnreadAction(KEY, ADDRESS);
    expect(db.contactSubmission.update).toHaveBeenCalledWith({ where: { id: "f1" }, data: { read: false } });
  });
});
