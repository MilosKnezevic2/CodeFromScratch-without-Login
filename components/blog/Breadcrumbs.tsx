import Link from "next/link";

interface BreadcrumbsProps {
  category?: { title: string; slug: { current: string } };
}

/** Where the article sits in the journal. The trail stops at the category: the article's title is the heading right below. */
export default function Breadcrumbs({ category }: BreadcrumbsProps) {
  return (
    <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <Link href="/" className="shrink-0 transition hover:text-accent">Home</Link>
      <span>/</span>
      <Link href="/blog" className="shrink-0 transition hover:text-accent">Blog</Link>
      {category && (
        <>
          <span>/</span>
          <Link
            href={`/blog/category/${category.slug.current}`}
            className="shrink-0 transition hover:text-accent"
          >
            {category.title}
          </Link>
        </>
      )}
    </nav>
  );
}
