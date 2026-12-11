"use client";

import { useState, useTransition } from "react";
import { saveAllPreparedAction } from "./actions";

/** One click files every prepared answer in the office@ Drafts folder, to be finished and sent from webmail or the phone. */
export default function SaveAllDrafts({ count }: { count: number }) {
  const [status, setStatus] = useState<{ tone: "ok" | "error"; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = () => {
    if (pending) return;
    setStatus(null);
    startTransition(async () => {
      const result = await saveAllPreparedAction();
      if (!result.ok) {
        setStatus({ tone: "error", message: result.error });
        return;
      }
      const done = `Saved ${result.saved} ${result.saved === 1 ? "answer" : "answers"} to Drafts in office@. Open Drafts in webmail or on your phone to check and send them.`;
      setStatus(
        result.failed.length
          ? { tone: "error", message: `${done} Not saved, still prepared here: ${result.failed.join(", ")}.` }
          : { tone: "ok", message: done },
      );
    });
  };

  return (
    <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-foreground">
          <span className="font-semibold">{count} prepared {count === 1 ? "answer is" : "answers are"} waiting.</span>{" "}
          <span className="text-muted">Nothing is sent: they go to Drafts for you to check.</span>
        </p>
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 text-sm font-bold text-accent-foreground transition hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Saving to Drafts…" : `Save all ${count} to Drafts`}
        </button>
      </div>
      <p role={status?.tone === "error" ? "alert" : "status"} className={`mt-2 text-sm font-semibold empty:hidden ${status?.tone === "error" ? "text-red-500" : "text-accent"}`}>
        {status?.message}
      </p>
    </div>
  );
}
