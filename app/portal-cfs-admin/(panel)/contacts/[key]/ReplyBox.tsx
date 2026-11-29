"use client";

import { useId, useState, useSyncExternalStore, useTransition } from "react";
import { saveDraftAction, sendReplyAction } from "../actions";

const noSubscription = () => () => {};

const draftKey = (key: string) => `cfs-reply-draft:${key}`;

function readDraft(key: string): string {
  try {
    return localStorage.getItem(draftKey(key)) ?? "";
  } catch {
    // Storage blocked (private window): the draft simply is not kept.
    return "";
  }
}

function writeDraft(key: string, value: string) {
  try {
    if (value) localStorage.setItem(draftKey(key), value);
    else localStorage.removeItem(draftKey(key));
  } catch {
    // Storage blocked: typing still works, only the safety copy is lost.
  }
}

const preparedWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });

type Props = {
  conversationKey: string;
  address: string;
  name: string;
  subject: string;
  /** An answer prepared ahead (scripts/prepare-reply.mts), until it is sent or saved to Drafts. */
  prepared: { text: string; at: string } | null;
};

/**
 * The answer box under a conversation. What is typed is kept in this browser
 * until it is sent or saved to Drafts; a prepared answer fills the box when
 * nothing was typed here before.
 */
export default function ReplyBox({ conversationKey, address, name, subject, prepared }: Props) {
  const id = useId();
  const saved = useSyncExternalStore(noSubscription, () => readDraft(conversationKey), () => "");
  // Until the first keystroke the box shows the draft kept from an earlier visit, or else the prepared answer.
  const [typed, setText] = useState<string | null>(null);
  const text = typed ?? (saved || prepared?.text || "");
  const [status, setStatus] = useState<{ tone: "ok" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState<"send" | "draft" | null>(null);
  const [pending, startTransition] = useTransition();
  const showsPrepared = prepared !== null && text === prepared.text;
  const preparedWaiting = prepared !== null && !showsPrepared;

  const change = (value: string) => {
    setText(value);
    writeDraft(conversationKey, value);
  };

  const run = (kind: "send" | "draft") => {
    if (!text.trim() || pending) return;
    setStatus(null);
    setBusy(kind);
    startTransition(async () => {
      const result = kind === "send" ? await sendReplyAction(conversationKey, address, text) : await saveDraftAction(conversationKey, address, text);
      setBusy(null);
      if (result.ok) {
        change("");
        setStatus({
          tone: "ok",
          message:
            kind === "send"
              ? `Sent to ${name === address ? address : `${name} <${address}>`}.`
              : "Saved to Drafts in office@. Open Drafts in webmail or on your phone to finish it and send it from there.",
        });
      } else {
        setStatus({ tone: "error", message: result.error });
      }
    });
  };

  return (
    <form
      className="rounded-xl border border-border bg-surface p-4 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        run("send");
      }}
    >
      <label htmlFor={id} className="block text-sm font-semibold text-foreground">
        Answer
      </label>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Goes from office@ to {address} as &ldquo;{subject}&rdquo;, with their last message quoted below.
      </p>
      {showsPrepared && (
        <p className="mt-3 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-foreground">
          Prepared answer from {preparedWhen(prepared.at)}. Change what you like, then send it or save it to Drafts.
        </p>
      )}
      {preparedWaiting && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-foreground">
          <span>A prepared answer from {preparedWhen(prepared.at)} is waiting. Using it replaces the text below.</span>
          <button type="button" onClick={() => change(prepared.text)} className="min-h-9 font-semibold text-accent underline underline-offset-2">
            Use the prepared answer
          </button>
        </p>
      )}
      <textarea
        id={id}
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            run("send");
          }
        }}
        rows={showsPrepared ? 16 : 8}
        maxLength={20000}
        placeholder={`Hi ${name.split(/\s+/)[0] && name !== address ? name.split(/\s+/)[0] : "there"},`}
        className="mt-3 w-full resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm leading-relaxed text-foreground focus:border-accent focus:outline-none"
        aria-describedby={status ? `${id}-status` : undefined}
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || !text.trim()}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 text-sm font-bold text-accent-foreground transition hover:opacity-90 disabled:opacity-50"
        >
          {busy === "send" ? "Sending…" : "Send"}
        </button>
        <button
          type="button"
          onClick={() => run("draft")}
          disabled={pending || !text.trim()}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-transparent px-5 text-sm font-semibold text-foreground transition hover:border-accent/50 disabled:opacity-50"
        >
          {busy === "draft" ? "Saving…" : "Save to Drafts"}
        </button>
        <span className="text-xs text-muted-foreground">Ctrl+Enter sends. Save to Drafts lets you finish it in your mail program.</span>
      </div>
      <p id={`${id}-status`} role={status?.tone === "error" ? "alert" : "status"} className={`mt-3 text-sm font-semibold ${status?.tone === "error" ? "text-red-500" : "text-accent"}`}>
        {status?.message}
      </p>
    </form>
  );
}
