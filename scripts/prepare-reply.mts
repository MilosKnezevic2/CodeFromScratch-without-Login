/**
 * Leaves a prepared answer on a conversation in the admin inbox. The
 * operator finds it in the answer box (the list marks it "Answer ready"),
 * edits it, and sends it or saves it to the office@ Drafts folder. This
 * script never sends anything and never touches the mailbox.
 *
 *   npx tsx scripts/prepare-reply.mts --to olivia@example.com --file answer.txt
 *     (dry run: shows whose conversation it is and the text, stores nothing)
 *   ... --apply       (stores it, replacing an earlier prepared answer)
 *   ... --clear --to olivia@example.com --apply   (removes the prepared answer)
 *
 * The file holds only the answer text, from the greeting to the signature.
 * Subject, quote and threading are added when it is sent or saved to Drafts.
 */
import { readFileSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line);
    if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, "");
  }
}

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const APPLY = args.includes("--apply");
const CLEAR = args.includes("--clear");

const [{ parsePreparedAnswer }, { conversationKey }, { prisma }] = await Promise.all([
  import("@/lib/mailbox/prepared"),
  import("@/lib/mailbox/conversations"),
  import("@/lib/prisma"),
]);

function fail(message: string): never {
  console.error(`prepare-reply: ${message}`);
  process.exit(1);
}

try {
  const to = flag("--to")?.trim().toLowerCase() ?? "";
  if (CLEAR) {
    if (!to.includes("@")) fail("Give the person's email address with --to.");
    const key = conversationKey(to);
    if (!APPLY) {
      console.log(`Dry run: would remove the prepared answer for ${to} (${key}). Add --apply.`);
    } else {
      const { count } = await prisma.mailConversation.updateMany({ where: { key }, data: { draft: null, draftAt: null } });
      console.log(count ? `Removed the prepared answer for ${to}.` : `There was no prepared answer for ${to}.`);
    }
  } else {
    const file = flag("--file");
    if (!file) fail("Give the answer file with --file.");
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      fail(`Cannot read ${file}.`);
    }
    const input = parsePreparedAnswer(to, text);
    if (!input.ok) fail(input.error);

    const forms = await prisma.contactSubmission.findMany({
      where: { email: { equals: input.address, mode: "insensitive" } },
      orderBy: { createdAt: "desc" },
      take: 1,
      select: { name: true, subject: true, createdAt: true },
    });
    const existing = await prisma.mailConversation.findUnique({ where: { key: input.key }, select: { draft: true } });
    console.log(`To:   ${input.address} (conversation ${input.key})`);
    console.log(
      forms[0]
        ? `Last form message: ${forms[0].name}, "${forms[0].subject ?? ""}", ${forms[0].createdAt.toISOString()}`
        : "No form message from this address: the conversation must exist by email, or the answer will wait unseen.",
    );
    if (existing?.draft) console.log("An earlier prepared answer exists and will be replaced.");
    console.log(`\n${input.text}\n`);
    if (!APPLY) {
      console.log("Dry run: nothing stored. Add --apply.");
    } else {
      const now = new Date();
      await prisma.mailConversation.upsert({
        where: { key: input.key },
        create: { key: input.key, draft: input.text, draftAt: now },
        update: { draft: input.text, draftAt: now },
      });
      console.log(`Stored. It is waiting in the admin inbox at /portal-cfs-admin/contacts/${input.key}`);
    }
  }
} finally {
  await prisma.$disconnect();
}
