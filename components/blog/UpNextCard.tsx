"use client";

import { useEffect, useState } from "react";
import ReadingCard from "./ReadingCard";
import type { ReadingPick } from "@/lib/blog/keep-reading";

/**
 * One entry beside the article on very wide screens. It stays out of the way until
 * the reader is 60% through the text, then fades in and stays.
 */
export default function UpNextCard({ post }: { post: ReadingPick }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const article = document.getElementById("article-content");
    if (!article) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const r = article.getBoundingClientRect();
        if (r.height > 0 && (window.innerHeight - r.top) / r.height >= 0.6) {
          setShown(true);
          window.removeEventListener("scroll", onScroll);
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div
      className={`transition duration-500 ease-out ${
        shown ? "visible translate-y-0 opacity-100" : "invisible translate-y-2 opacity-0"
      }`}
    >
      <p className="border-b border-border pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Up next</p>
      <ReadingCard post={post} />
    </div>
  );
}
