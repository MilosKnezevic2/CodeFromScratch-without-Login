import Link from "next/link";
import type { ReadingPick } from "@/lib/blog/keep-reading";

/**
 * One article to read next, as a text entry: the reason it is here, title,
 * excerpt, reading time. No picture: the cover only repeats the title.
 */
export default function ReadingCard({ post }: { post: ReadingPick }) {
  const minutes = typeof post.readingTime === "number" && post.readingTime > 0 ? post.readingTime : null;
  return (
    <Link href={`/blog/${post.slug.current}`} className="group block py-4">
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">{post.reason}</p>
      <h3 className="mt-1.5 text-base font-bold leading-snug text-foreground transition-colors group-hover:text-accent">{post.title}</h3>
      {post.excerpt && <p className="mt-1.5 text-sm leading-relaxed text-muted line-clamp-2">{post.excerpt}</p>}
      {minutes && <p className="mt-2 text-xs text-muted-foreground">{minutes} min read</p>}
    </Link>
  );
}
