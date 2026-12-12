/** First path segments under /blog that are listings, not articles. */
const BLOG_LISTINGS = new Set(["area", "category", "tag", "page", "search"]);

/**
 * True when the page's own content already ends in a newsletter form, so the
 * footer must not show a second one right below it. `articleCard` is the
 * portal setting "Newsletter card at the end of every article".
 */
export function pageHasOwnNewsletterForm(pathname: string, articleCard: boolean): boolean {
  if (pathname === "/" || pathname === "/newsletter" || pathname === "/blog") return true;
  const article = /^\/blog\/([^/]+)\/?$/.exec(pathname);
  return articleCard && article !== null && !BLOG_LISTINGS.has(article[1]);
}
