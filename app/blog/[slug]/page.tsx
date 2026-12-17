import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { getPostBySlug, getAllPostSlugs, getKeepReadingCandidates } from "@/lib/sanity/queries";
import { pickKeepReading } from "@/lib/blog/keep-reading";
import { urlFor } from "@/lib/sanity/image";
import PortableTextRenderer from "@/components/blog/PortableTextRenderer";
import { extractHeadings } from "@/lib/portable-text-utils";
import { highlightCodeBlocks } from "@/lib/shiki";
import { calculateReadingTime } from "@/lib/reading-time";
import TableOfContents from "@/components/blog/TableOfContents";
import KeepReading from "@/components/blog/KeepReading";
import UpNextCard from "@/components/blog/UpNextCard";
import ReadingProgress from "@/components/blog/ReadingProgress";
import { shareImageUrl } from "@/lib/share-image";
import ShareButtons from "@/components/blog/ShareButtons";
import SavePostButton from "@/components/blog/SavePostButton";
import ReadingTracker from "@/components/blog/ReadingTracker";
import BackToTop from "@/components/blog/BackToTop";
import AuthorCard from "@/components/blog/AuthorCard";
import Breadcrumbs from "@/components/blog/Breadcrumbs";
import ArticleJsonLd from "@/components/blog/ArticleJsonLd";
import JsonLd from "@/components/seo/JsonLd";
import { breadcrumbJsonLd } from "@/lib/seo";
import FontSizeToggle from "@/components/blog/FontSizeToggle";
import TextSelectionShare from "@/components/blog/TextSelectionShare";
import KeyboardNav from "@/components/blog/KeyboardNav";
import MobileTocDrawer from "@/components/blog/MobileTocDrawer";

import NewsletterCTA from "@/components/newsletter/NewsletterCTA";
import Comments from "@/components/blog/Comments";
import { getSettings } from "@/lib/settings/store";

// User-account features (saves, reactions, reading tracker, view counter,
// comments, premium gate, floating save rail) are hidden during the
// content-first launch phase — their backend depends on Prisma + Supabase
// which we are rebuilding. The imports stay removed from this page so the
// public post render does not touch those code paths. Re-add when the
// backend is ready.

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://codefromscratch.org";

type PageProps = {
  params: Promise<{ slug: string }>;
};

/** The text column of the article (the same 72 characters the body uses); header and footer line up with it. */
const READ_COLUMN = "mx-auto w-full max-w-[72ch]";

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

// Rebuilt once a day at most; a publish refreshes it at once through
// /api/revalidate (Sanity webhook). Every-minute timers kept Vercel functions
// busy around the clock and got the Hobby plan paused on 2026-11-23.
export const revalidate = 86400;

export async function generateStaticParams() {
  try {
    const slugs = await getAllPostSlugs();
    return slugs.map((s) => ({ slug: s.slug.current }));
  } catch {
    // Sanity unreachable at build time must not fail the whole deploy —
    // with no prebuilt params every post renders on first request instead
    // (dynamicParams), and ISR fills the cache once Sanity is back.
    return [];
  }
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  // A metadata-phase throw bypasses error.tsx and serves a bare-text 500;
  // swallow it here so the page render (same cached read) throws instead
  // and readers get the branded error boundary.
  let post: Awaited<ReturnType<typeof getPostBySlug>>;
  try {
    post = await getPostBySlug(slug);
  } catch {
    return { title: "Article temporarily unavailable" };
  }

  if (!post) return { title: "Post not found" };

  const ogImage = shareImageUrl(post.title, post.categories?.[0]?.title);

  return {
    title: post.seoTitle || post.title,
    description: post.seoDescription || post.excerpt,
    openGraph: {
      title: post.seoTitle || post.title,
      description: post.seoDescription || post.excerpt,
      url: `${SITE_URL}/blog/${slug}`,
      siteName: "CodeFromScratch",
      locale: "en_US",
      type: "article",
      publishedTime: post.publishedAt,
      modifiedTime: post.contentUpdatedAt || post.publishedAt,
      authors: post.author ? [post.author.name] : undefined,
      images: [{ url: ogImage, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: post.seoTitle || post.title,
      description: post.seoDescription || post.excerpt,
      images: [ogImage],
    },
    alternates: {
      // Articles are the primary SEO surface and get cross-posted (dev.to
      // etc.) — the canonical is what keeps this domain the original.
      canonical: `${SITE_URL}/blog/${slug}`,
      types: {
        "application/rss+xml": "/blog/rss.xml",
      },
    },
  };
}

export default async function PostPage({ params }: PageProps) {
  const { features } = await getSettings();
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) notFound();

  // Syntax-highlight code blocks here, on the server — the client renderer
  // receives ready-made HTML and Shiki's WASM engine never ships to readers.
  if (post.content) {
    post.content = await highlightCodeBlocks(post.content);
  }

  const headings = post.content ? extractHeadings(post.content) : [];
  const readingMinutes =
    typeof post.readingTime === "number" && post.readingTime > 0
      ? post.readingTime
      : calculateReadingTime(post.content ?? null);

  const candidates = await getKeepReadingCandidates(post._id);
  // Deterministic, so the prerendered page keeps its picks between refreshes.
  const picks = pickKeepReading(post, candidates);

  // Premium gating is disabled while user accounts are hidden — every post
  // renders in full. The isPremium flag in Sanity still works for editorial
  // sorting, just doesn't lock the content.

  const featuredImageUrl = post.featuredImage?.asset
    ? urlFor(post.featuredImage).width(1200).url()
    : undefined;

  return (
    <>
      <ReadingProgress />
      {features.registrationOpen && <ReadingTracker slug={slug} />}
      <BackToTop />
      <TextSelectionShare slug={slug} />
      <KeyboardNav headings={headings} />

      <ArticleJsonLd
        title={post.title}
        slug={slug}
        excerpt={post.excerpt}
        publishedAt={post.publishedAt}
        updatedAt={post.contentUpdatedAt}
        authorName={post.author?.name}
        imageUrl={featuredImageUrl}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", url: SITE_URL },
          { name: "Journal", url: `${SITE_URL}/blog` },
          ...(post.categories?.[0]
            ? [
                {
                  name: post.categories[0].title,
                  // Must match the visible category link below — the path
                  // URL is the canonical home of a category listing.
                  url: `${SITE_URL}/blog/category/${post.categories[0].slug.current}`,
                },
              ]
            : []),
          { name: post.title, url: `${SITE_URL}/blog/${slug}` },
        ])}
      />

      {/* ══ MAIN LAYOUT ══ */}
      <div className="article-ambient mx-auto max-w-[1600px] px-0 pb-24 sm:px-6 sm:pt-8 lg:px-8">
        {/* Contents button on phones, tablets and small laptops; from 1280 px the list stands beside the article. */}
        <div className="sticky top-[64px] z-30 mb-4 flex gap-2 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-md sm:static sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none xl:hidden">
          <MobileTocDrawer headings={headings} comments={features.commentsEnabled && features.registrationOpen} />
        </div>

        <div className="relative flex justify-center gap-8 2xl:gap-12">
          {/* ── Left sidebar — TOC, from laptop width up ── */}
          <aside className="hidden w-56 shrink-0 xl:block 2xl:w-64">
            {/* Never taller than the screen: a long contents list scrolls inside, the font control stays in reach. */}
            <div className="sticky top-24 flex max-h-[calc(100dvh-9rem)] flex-col">
              <TableOfContents headings={headings} comments={features.commentsEnabled && features.registrationOpen} />
              <div className="mt-4 shrink-0 border-t border-border/30 pt-4">
                <FontSizeToggle />
              </div>
            </div>
          </aside>

          {/* ── Center — Article ── */}
          <article className="min-w-0 max-w-[1000px] flex-1">
            {/* The title opens the page, in the same column as the text, so the first sentence is on the first screen. */}
            <header className={`${READ_COLUMN} px-4 sm:px-0`}>
              <Breadcrumbs category={post.categories?.[0]} />
              <h1
                className="text-[2rem] font-extrabold leading-[1.1] tracking-[-0.03em] text-foreground sm:text-[2.5rem] lg:text-[2.75rem]"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                {post.title}
              </h1>
              {post.excerpt && <p className="mt-4 text-lg leading-relaxed text-muted">{post.excerpt}</p>}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-border pb-6">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  {post.author && (
                    <>
                      {post.author.image?.asset ? (
                        <Image
                          src={urlFor(post.author.image).width(56).height(56).url()}
                          alt=""
                          width={28}
                          height={28}
                          className="rounded-full object-cover"
                        />
                      ) : (
                        <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-xs font-bold text-foreground">
                          {post.author.name.charAt(0)}
                        </span>
                      )}
                      <span className="font-medium text-foreground">{post.author.name}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
                  {post.contentUpdatedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Updated <time dateTime={post.contentUpdatedAt}>{formatDate(post.contentUpdatedAt)}</time>
                      </span>
                    </>
                  )}
                  {readingMinutes > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{readingMinutes} min read</span>
                    </>
                  )}
                </div>
                {features.registrationOpen && <SavePostButton postSlug={slug} showSignedOut />}
              </div>
            </header>

            {/* The cover shows only when it teaches something on its own (a diagram); the usual cover repeats the title. */}
            {post.showCoverInArticle && post.featuredImage?.asset && (
              <div className={`${READ_COLUMN} mt-8 px-4 sm:px-0`}>
                <div className="read-bleed relative aspect-[1200/630] overflow-hidden rounded-2xl border border-border">
                  <Image
                    src={urlFor(post.featuredImage).width(1400).quality(85).url()}
                    alt={post.featuredImage.alt || post.title}
                    fill
                    sizes="(max-width: 1024px) 100vw, 880px"
                    className="object-cover"
                    priority
                  />
                </div>
              </div>
            )}

            {/* ── Article body ── */}
            <div id="article-content" className="prose-editorial mt-8 px-4 sm:px-0">
              {post.content && <PortableTextRenderer content={post.content} />}
            </div>

            {/* ── End-of-read footer, in the reading column ── */}
            <footer className={`${READ_COLUMN} mt-14 px-4 sm:px-0`}>
              {/* Tags and sharing on one line */}
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t border-border pt-6">
                {post.tags && post.tags.length > 0 ? (
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                    <span className="editorial-meta">Tagged</span>
                    {post.tags.map((tag, i) => (
                      <span key={tag.slug.current} className="text-sm">
                        <Link href={`/blog/tag/${tag.slug.current}`} className="text-foreground transition-colors hover:text-accent">
                          {tag.title}
                        </Link>
                        {i < (post.tags?.length ?? 0) - 1 && (
                          <span aria-hidden className="ml-3 text-muted-foreground">
                            ·
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span />
                )}
                <div className="flex flex-wrap items-center gap-4">
                  {features.registrationOpen && <SavePostButton postSlug={slug} />}
                  <ShareButtons title={post.title} slug={slug} />
                </div>
              </div>

              {/* Author bio card */}
              {post.author && (
                <div className="mt-8">
                  <AuthorCard
                    name={post.author.name}
                    bio={post.author.bio}
                    image={post.author.image}
                    twitter={post.author.twitter}
                    github={post.author.github}
                    website={post.author.website}
                    linkedin={post.author.linkedin}
                    meta={
                      post.publishedAt
                        ? new Date(post.publishedAt).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
                        : undefined
                    }
                  />
                </div>
              )}
              {/* Comments come straight after the article they discuss; they need reader accounts too (Settings > Features). */}
              {features.commentsEnabled && features.registrationOpen && (
                <div className="mt-10">
                  <Comments slug={slug} />
                </div>
              )}
              <KeepReading picks={picks} />

              {/* Newsletter CTA: switched in the portal (Settings, Features). */}
              {features.articleNewsletterCard && (
                <div className="mt-12">
                  <NewsletterCTA />
                </div>
              )}
            </footer>
          </article>

          {/* ── Right column, very wide screens only: one "Up next" entry, shown once the reader is 60% through.
              Below 1700 px it would squeeze the article under the width code blocks need (see .read-bleed). ── */}
          {picks[0] && (
            <aside className="hidden w-72 shrink-0 min-[1700px]:block">
              <div className="sticky top-24">
                <UpNextCard post={picks[0]} />
              </div>
            </aside>
          )}
        </div>
      </div>
    </>
  );
}
