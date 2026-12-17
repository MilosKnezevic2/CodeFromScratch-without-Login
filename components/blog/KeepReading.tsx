import ReadingCard from "./ReadingCard";
import type { ReadingPick } from "@/lib/blog/keep-reading";

/**
 * Three articles to read next, after the article, each with the reason it is
 * there: a short list in the reading column. Every reader reaches this; the
 * side column shows only on very wide screens.
 */
export default function KeepReading({ picks }: { picks: ReadingPick[] }) {
  if (picks.length === 0) return null;
  return (
    <section aria-labelledby="keep-reading-heading" className="mt-12 border-t border-border pt-8">
      <h2 id="keep-reading-heading" className="text-xl font-bold tracking-tight text-foreground">
        Keep reading
      </h2>
      <ul className="mt-2 divide-y divide-border">
        {picks.map((post) => (
          <li key={post._id}>
            <ReadingCard post={post} />
          </li>
        ))}
      </ul>
    </section>
  );
}
