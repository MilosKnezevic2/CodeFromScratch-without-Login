import Image from "next/image";
import Link from "next/link";
import SavePostButton from "@/components/blog/SavePostButton";
import { urlFor } from "@/lib/sanity/image";
import type { FrontPostCard } from "@/lib/sanity/queries";

const dateLabel = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

export function metaLine(post: FrontPostCard): string {
  return [dateLabel(post.publishedAt), post.readingTime ? `${post.readingTime} min` : null].filter(Boolean).join(" · ");
}

/*
 * The journal lists articles as text. The usual cover carries the title in
 * type, so beside the real title it said the same thing twice on every entry.
 * A cover appears only on the lead story, and only when it is one that
 * teaches something on its own (showCoverInArticle: a diagram, a screenshot).
 */

function Eyebrow({ post, prefix }: { post: FrontPostCard; prefix?: string }) {
  if (!post.category && !prefix) return null;
  return (
    <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">
      {[prefix, post.category?.title].filter(Boolean).join(" · ")}
    </p>
  );
}

/** The last line of an entry: date and reading time on the left, Save on the right. */
function EntryFooter({ post, byline = false }: { post: FrontPostCard; byline?: boolean }) {
  return (
    <div className="mt-auto flex items-center justify-between gap-3 pt-1">
      <p className="text-xs text-muted-foreground">{byline ? `Milos Knezevic · ${metaLine(post)}` : metaLine(post)}</p>
      {/* Above the entry's stretched link, so a tap saves instead of opening the article. */}
      <div className="relative z-10 -my-1 -mr-2">
        <SavePostButton postSlug={post.slug} iconOnly />
      </div>
    </div>
  );
}

/** The lead story: the newest article in large type, the whole block one link. */
export function LeadStory({ post }: { post: FrontPostCard }) {
  return (
    <article className="group relative flex h-full flex-col gap-4">
      {post.showCoverInArticle && post.featuredImage?.asset && (
        <div className="relative aspect-[1200/630] overflow-hidden rounded-2xl border border-border bg-surface-2">
          <Image
            src={urlFor(post.featuredImage).width(1200).quality(80).url()}
            alt=""
            fill
            sizes="(min-width: 1024px) 700px, 100vw"
            priority
            className="object-cover"
          />
        </div>
      )}
      <Eyebrow post={post} prefix="New" />
      <h2 className="text-3xl font-extrabold leading-[1.1] tracking-tight text-foreground sm:text-5xl sm:leading-[1.05]">
        <Link href={`/blog/${post.slug}`} className="after:absolute after:inset-0 group-hover:text-accent">
          {post.title}
        </Link>
      </h2>
      {post.excerpt && <p className="max-w-2xl text-lg leading-relaxed text-muted line-clamp-3">{post.excerpt}</p>}
      <EntryFooter post={post} byline />
    </article>
  );
}

/** One article in a list or a section: category, title, a line or two of what it covers, date. */
export function FrontEntry({ post, showExcerpt = true }: { post: FrontPostCard; showExcerpt?: boolean }) {
  return (
    <article className="group relative flex h-full flex-col gap-2 py-5">
      <Eyebrow post={post} />
      <h3 className="text-lg font-bold leading-snug text-foreground">
        <Link href={`/blog/${post.slug}`} className="after:absolute after:inset-0 group-hover:text-accent">
          {post.title}
        </Link>
      </h3>
      {showExcerpt && post.excerpt && <p className="text-sm leading-relaxed text-muted line-clamp-2">{post.excerpt}</p>}
      <EntryFooter post={post} />
    </article>
  );
}
