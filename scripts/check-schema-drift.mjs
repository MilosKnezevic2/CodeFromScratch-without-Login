/**
 * Compares the live database with prisma/schema.prisma and fails when the
 * code needs something the database does not have: a missing table, column,
 * enum value or changed column type. Production schema changes are applied by
 * hand with additive SQL (no Prisma migrations), so a model change can ship
 * while its column never reaches the database; inserts then fail at runtime
 * while types and the mocked tests stay green (AdminAuditLog lost every write
 * from April to December 2026 this way, and admin logout stopped revoking
 * sessions).
 *
 *   npm run db:drift
 *
 * Read-only: Prisma introspects the database and prints the difference.
 * Columns the database has and the model does not (leftovers of older
 * schemas) are listed as harmless unless they are required with no default.
 */
import "dotenv/config";
import { spawnSync } from "node:child_process";
import pg from "pg";

/**
 * Differences that are known and safe, each with the check that keeps it safe.
 * NewsletterCampaign.status is a Postgres enum in the database and a String in
 * the model (L-043): fine as long as the enum holds every value the code writes.
 */
const KNOWN = [
  {
    match: /^NewsletterCampaign: \[\*\] Column `status` would be dropped and recreated/,
    enumName: "CampaignStatus",
    mustHold: ["SENDING", "SENT", "PARTIAL", "FAILED"],
  },
];

// A fixed command line, no outside input: one string so Windows can resolve npx.cmd through the shell.
const run = spawnSync("npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma", { encoding: "utf8", shell: true });
if (run.status !== 0) {
  console.error(run.stderr || run.stdout);
  console.error("db:drift: could not compare the database (is it awake and is DATABASE_URL set?)");
  process.exit(1);
}

let table = "";
const missing = [];
let leftovers = 0;
for (const line of run.stdout.split(/\r?\n/)) {
  const header = /^\[[*+-]\] (?:Changed|Added|Removed) the `([^`]+)` (?:table|enum)/.exec(line);
  if (header) table = header[1];
  // "[+] Added ..." at the top level is a whole missing table or enum.
  if (/^\[\+\]/.test(line)) missing.push(line.trim());
  else if (/^\s+\[\+\]/.test(line)) missing.push(`${table}: ${line.trim()}`);
  else if (/^\s+\[\*\]/.test(line)) missing.push(`${table}: ${line.trim()}`);
  else if (/^\s+\[-\]/.test(line)) leftovers += 1;
}

const known = missing.filter((m) => KNOWN.some((k) => k.match.test(m)));
if (known.length) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    for (const k of KNOWN.filter((k) => known.some((m) => k.match.test(m)))) {
      const { rows } = await client.query(`SELECT unnest(enum_range(NULL::"${k.enumName}"))::text AS v`);
      const have = new Set(rows.map((r) => r.v));
      const lacking = k.mustHold.filter((v) => !have.has(v));
      if (lacking.length) missing.push(`enum ${k.enumName} lacks ${lacking.join(", ")} (the code writes these)`);
    }
  } finally {
    await client.end();
  }
}
for (const m of known) missing.splice(missing.indexOf(m), 1);

if (missing.length) {
  console.error("db:drift: the database lacks what the code needs:");
  for (const m of missing) console.error(`  ${m}`);
  console.error("Apply additive SQL (ADD COLUMN IF NOT EXISTS, ADD VALUE IF NOT EXISTS) before deploying.");
  process.exit(1);
}
console.log(`db:drift: ok. The database has everything the model needs (${leftovers} leftover columns, indexes or keys from older schemas ignored).`);
