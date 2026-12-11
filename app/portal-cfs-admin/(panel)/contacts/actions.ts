"use server";

import { revalidatePath } from "next/cache";
import { isAdminRequest } from "@/lib/admin-guard";
import { recordAudit } from "@/lib/audit";
import type { ImapFlow } from "imapflow";
import { mailboxConfig, selfAddresses, type MailboxConfig } from "@/lib/mailbox/config";
import { buildConversations, conversationKey, isConversationKey, quoteFor, replySubject, type ThreadItem } from "@/lib/mailbox/conversations";
import { conversationHeaders, listHeaders, markInboxRead, readBodies, saveToDrafts, saveToSent, setSeen, trashInbox, withMailbox, type Folders } from "@/lib/mailbox/imap";
import { REPLY_MAX } from "@/lib/mailbox/prepared";
import { buildReply, sendReply, type OutgoingReply } from "@/lib/mailbox/send";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

const LIST = "/portal-cfs-admin/contacts";

export type ActionResult = { ok: true } | { ok: false; error: string };

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

/**
 * Every action names the conversation by its key and the address it belongs
 * to; the two must match, so a request cannot point a reply at an address
 * that is not the conversation's.
 */
function checkTarget(key: unknown, address: unknown): string | null {
  if (!isConversationKey(key) || typeof address !== "string") return null;
  const normalized = address.trim().toLowerCase();
  if (!EMAIL.test(normalized) || normalized.length > 254 || conversationKey(normalized) !== key) return null;
  return normalized;
}

function refresh(key: string) {
  revalidatePath(LIST);
  revalidatePath(`${LIST}/${key}`);
  revalidatePath("/portal-cfs-admin");
}

type Answer = { ok: true; to: string; body: string; config: MailboxConfig } | { ok: false; error: string };

/** The checks Send and Save to Drafts share: who is asking, to whom, and what. */
async function checkAnswer(key: string, address: string, text: string, notConnected: string): Promise<Answer> {
  if (!(await isAdminRequest())) return { ok: false, error: "Sign in to the admin again." };
  const to = checkTarget(key, address);
  if (!to) return { ok: false, error: "This conversation could not be found. Reload the page." };
  const body = typeof text === "string" ? text.replace(/\r\n?/g, "\n").trim() : "";
  if (!body) return { ok: false, error: "Write the answer first." };
  if (body.length > REPLY_MAX) return { ok: false, error: `The answer is too long (at most ${REPLY_MAX.toLocaleString("en")} characters).` };
  if (!rateLimit("contacts:reply", 30, 60 * 60 * 1000).success) return { ok: false, error: "Too many emails in the last hour. Wait a little." };
  const config = mailboxConfig();
  if (!config) return { ok: false, error: notConnected };
  return { ok: true, to, body, config };
}

/**
 * The answer as a reply to the latest thing they sent: a mail (threaded onto
 * it and quoted), or else their form message (quoted).
 */
async function composeAnswer(client: ImapFlow, folders: Folders, config: MailboxConfig, to: string, body: string): Promise<OutgoingReply> {
  const forms = await prisma.contactSubmission.findMany({
    where: { email: { equals: to, mode: "insensitive" } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, name: true, email: true, subject: true, message: true, read: true, createdAt: true },
  });
  const headers = await conversationHeaders(client, folders, to);
  const [conversation] = buildConversations({ mails: headers, forms, self: selfAddresses(config), archived: new Map() });
  const theirs = [...(conversation?.items ?? [])].reverse().find((i): i is Exclude<ThreadItem, { kind: "out" }> => i.kind !== "out");
  let quoted = "";
  let inReplyTo: string | null = null;
  let references: string[] = [];
  if (theirs?.kind === "in") {
    const [mailBody] = await readBodies(client, folders, [theirs.mail]);
    quoted = quoteFor(mailBody?.text ?? "", theirs.mail.from?.name || to, theirs.date);
    inReplyTo = theirs.mail.messageId;
    references = [...theirs.mail.references, ...(theirs.mail.messageId ? [theirs.mail.messageId] : [])];
  } else if (theirs?.kind === "form") {
    quoted = quoteFor(theirs.form.message, theirs.form.name, theirs.date);
  }
  return {
    to: { name: conversation?.name && conversation.name !== to ? conversation.name : "", address: to },
    subject: replySubject(theirs?.subject ?? ""),
    text: quoted ? `${body}\n\n${quoted}` : body,
    inReplyTo,
    references: [...new Set(references)].slice(-20),
  };
}

/** Sends the operator's answer from the office mailbox, as a reply to the latest message in the conversation. */
export async function sendReplyAction(key: string, address: string, text: string): Promise<ActionResult> {
  const answer = await checkAnswer(key, address, text, "The mailbox is not connected yet, so the answer cannot be sent from here. Use Reply in your mail program.");
  if (!answer.ok) return answer;
  const { to, body, config } = answer;

  try {
    await withMailbox(config, async (client, folders) => {
      const sent = await sendReply(config, await composeAnswer(client, folders, config, to, body));
      if (config.saveSent) {
        // The mail is already on its way; a failed copy to Sent must not report the send as failed.
        await saveToSent(client, folders, sent.raw).catch((error: unknown) => console.error("mailbox: could not file the reply in Sent", error));
      }
    });
  } catch (error) {
    console.error("mailbox: reply failed", error);
    return { ok: false, error: "The email could not be sent. Nothing went out; try again in a minute." };
  }
  // Answering a conversation brings it back from Done (and drops any prepared answer).
  await prisma.mailConversation.deleteMany({ where: { key } });
  await recordAudit("contact.reply", { ref: key });
  refresh(key);
  return { ok: true };
}

/**
 * Files the answer unsent in the mailbox's Drafts, threaded and quoted
 * exactly like a sent reply, so the operator can finish it in webmail or on
 * the phone and send it from there.
 */
export async function saveDraftAction(key: string, address: string, text: string): Promise<ActionResult> {
  const answer = await checkAnswer(key, address, text, "The mailbox is not connected yet, so the answer cannot be saved to Drafts from here.");
  if (!answer.ok) return answer;
  const { to, body, config } = answer;

  try {
    await withMailbox(config, async (client, folders) => {
      const draft = await buildReply(config, await composeAnswer(client, folders, config, to, body));
      await saveToDrafts(client, folders, draft.raw);
    });
  } catch (error) {
    console.error("mailbox: saving the draft failed", error);
    return { ok: false, error: "The answer could not be saved to Drafts. It is still here; try again in a minute." };
  }
  // The answer now lives in Drafts; a prepared copy here would only invite sending it twice.
  await prisma.mailConversation.updateMany({ where: { key }, data: { draft: null, draftAt: null } });
  await recordAudit("contact.draft", { ref: key });
  refresh(key);
  return { ok: true };
}

export type SaveAllResult = { ok: true; saved: number; failed: string[] } | { ok: false; error: string };

const SAVE_ALL_LIMIT = 50;

/**
 * Files every prepared answer in Drafts over one mailbox connection, each
 * threaded and quoted like Save to Drafts does it, and clears the ones that
 * made it. One that fails stays prepared and is named in the result.
 */
export async function saveAllPreparedAction(): Promise<SaveAllResult> {
  if (!(await isAdminRequest())) return { ok: false, error: "Sign in to the admin again." };
  if (!rateLimit("contacts:drafts-all", 5, 60 * 60 * 1000).success) return { ok: false, error: "Too many attempts in the last hour. Wait a little." };
  const config = mailboxConfig();
  if (!config) return { ok: false, error: "The mailbox is not connected yet, so nothing can be saved to Drafts from here." };

  const rows = await prisma.mailConversation.findMany({
    where: { draft: { not: null } },
    orderBy: { draftAt: "asc" },
    take: SAVE_ALL_LIMIT,
    select: { key: true, draft: true },
  });
  if (rows.length === 0) return { ok: true, saved: 0, failed: [] };

  const forms = await prisma.contactSubmission.findMany({ orderBy: { createdAt: "desc" }, take: 500, select: { email: true } });
  const addressOf = new Map<string, string>();
  for (const f of forms) addressOf.set(conversationKey(f.email), f.email.trim().toLowerCase());

  let saved = 0;
  const failed: string[] = [];
  try {
    await withMailbox(config, async (client, folders) => {
      if (rows.some((r) => !addressOf.has(r.key))) {
        // Conversations that started by email: whose they are is only in the mail.
        const recent = await listHeaders(client, folders);
        for (const c of buildConversations({ mails: recent, forms: [], self: selfAddresses(config), archived: new Map() })) {
          if (!addressOf.has(c.key)) addressOf.set(c.key, c.address);
        }
      }
      for (const row of rows) {
        const to = addressOf.get(row.key);
        if (!to || !row.draft) {
          failed.push(`a conversation that could not be found (${row.key.slice(0, 8)})`);
          continue;
        }
        try {
          const draft = await buildReply(config, await composeAnswer(client, folders, config, to, row.draft));
          await saveToDrafts(client, folders, draft.raw);
        } catch (error) {
          console.error("mailbox: saving a prepared answer to Drafts failed", error);
          failed.push(to);
          continue;
        }
        saved += 1;
        // Only the text that went to Drafts: a newer prepared answer written meanwhile stays.
        await prisma.mailConversation.updateMany({ where: { key: row.key, draft: row.draft }, data: { draft: null, draftAt: null } });
      }
    });
  } catch (error) {
    console.error("mailbox: saving prepared answers to Drafts stopped", error);
    if (saved === 0) return { ok: false, error: "The mailbox could not be reached, so nothing was saved. The answers are still here; try again in a minute." };
    failed.push("the rest (the mailbox connection dropped; they are still prepared)");
  }
  await recordAudit("contact.draft-all", { saved, failed: failed.length });
  revalidatePath(LIST);
  revalidatePath("/portal-cfs-admin");
  return { ok: true, saved, failed };
}

/**
 * Marks everything from them read: their mail in the mailbox (so the phone
 * shows it read too) and their form messages. The conversation page calls
 * it once it is on screen.
 */
export async function markConversationReadAction(key: string, address: string): Promise<void> {
  if (!(await isAdminRequest())) return;
  const to = checkTarget(key, address);
  if (!to) return;
  await prisma.contactSubmission.updateMany({ where: { email: { equals: to, mode: "insensitive" }, read: false }, data: { read: true } });
  const config = mailboxConfig();
  if (config) {
    try {
      await withMailbox(config, async (client, folders) => {
        const unseen = (await conversationHeaders(client, folders, to)).filter((h) => h.folder === "inbox" && !h.seen);
        await setSeen(client, folders, unseen.map((h) => h.uid), true);
      });
    } catch (error) {
      // The conversation stays marked New in the mailbox; the next visit tries again.
      console.error("mailbox: mark read failed", error);
    }
  }
  refresh(key);
}

export async function setDoneAction(key: string, done: boolean): Promise<void> {
  if (!isConversationKey(key) || !(await isAdminRequest())) return;
  const archivedAt = done ? new Date() : null;
  await prisma.mailConversation.upsert({ where: { key }, create: { key, archivedAt }, update: { archivedAt } });
  await recordAudit(done ? "contact.archive" : "contact.unarchive", { ref: key });
  refresh(key);
}

/** Marks the latest message from them unread again, in the mailbox or in the database. */
export async function markUnreadAction(key: string, address: string): Promise<ActionResult> {
  if (!(await isAdminRequest())) return { ok: false, error: "Sign in to the admin again." };
  const to = checkTarget(key, address);
  if (!to) return { ok: false, error: "This conversation could not be found. Reload the page." };
  const config = mailboxConfig();
  const latestForm = await prisma.contactSubmission.findFirst({
    where: { email: { equals: to, mode: "insensitive" } },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  });
  let latestMail: { uid: number; date: Date } | null = null;
  if (config) {
    try {
      await withMailbox(config, async (client, folders) => {
        const inbound = (await conversationHeaders(client, folders, to)).filter((h) => h.folder === "inbox").sort((a, b) => b.date.getTime() - a.date.getTime());
        if (inbound[0] && (!latestForm || inbound[0].date > latestForm.createdAt)) {
          latestMail = { uid: inbound[0].uid, date: inbound[0].date };
          await setSeen(client, folders, [inbound[0].uid], false);
        }
      });
    } catch (error) {
      console.error("mailbox: mark unread failed", error);
      return { ok: false, error: "The mailbox could not be reached. Try again in a minute." };
    }
  }
  if (!latestMail && latestForm) await prisma.contactSubmission.update({ where: { id: latestForm.id }, data: { read: false } });
  // Only the list: re-rendering the open conversation here would mark it read again.
  revalidatePath(LIST);
  revalidatePath("/portal-cfs-admin");
  return { ok: true };
}

/**
 * Deletes a conversation: their mails go to Trash in the mailbox (still
 * restorable from any mail program) and their form messages are deleted.
 * Our own sent replies stay in Sent.
 */
export async function deleteConversationAction(key: string, address: string): Promise<ActionResult> {
  if (!(await isAdminRequest())) return { ok: false, error: "Sign in to the admin again." };
  const to = checkTarget(key, address);
  if (!to) return { ok: false, error: "This conversation could not be found. Reload the page." };
  const config = mailboxConfig();
  if (config) {
    try {
      await withMailbox(config, async (client, folders) => {
        const inbound = (await conversationHeaders(client, folders, to)).filter((h) => h.folder === "inbox");
        await trashInbox(client, folders, inbound.map((h) => h.uid));
      });
    } catch (error) {
      console.error("mailbox: delete failed", error);
      return { ok: false, error: "The mails could not be moved to Trash, so nothing was deleted. Try again in a minute." };
    }
  }
  const { count } = await prisma.contactSubmission.deleteMany({ where: { email: { equals: to, mode: "insensitive" } } });
  await prisma.mailConversation.deleteMany({ where: { key } });
  await recordAudit("contact.delete", { ref: key, count });
  revalidatePath(LIST);
  revalidatePath("/portal-cfs-admin");
  return { ok: true };
}

/** Clears every "New" mark: the form messages and, when connected, the whole mailbox inbox. */
export async function markAllReadAction(): Promise<void> {
  if (!(await isAdminRequest())) return;
  const { count } = await prisma.contactSubmission.updateMany({ where: { read: false }, data: { read: true } });
  let mails = 0;
  const config = mailboxConfig();
  if (config) {
    try {
      mails = await withMailbox(config, markInboxRead);
    } catch (error) {
      console.error("mailbox: mark all read failed", error);
    }
  }
  await recordAudit("contact.read-all", { count, mails });
  revalidatePath(LIST);
  revalidatePath("/portal-cfs-admin");
}
