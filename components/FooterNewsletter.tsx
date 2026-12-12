"use client";

import { usePathname } from "next/navigation";
import { pageHasOwnNewsletterForm } from "@/lib/newsletter-placement";
import SubscribeForm from "./newsletter/SubscribeForm";

/**
 * The footer's newsletter column. It steps aside on pages that already end in
 * a newsletter form of their own: two forms in one screen read as nagging.
 */
export default function FooterNewsletter({ articleCard }: { articleCard: boolean }) {
  const pathname = usePathname();
  if (pageHasOwnNewsletterForm(pathname, articleCard)) return null;

  return (
    <div className="lg:col-span-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-foreground">Stay Updated</p>
      <p className="mt-4 text-sm text-muted">
        Built it with AI? Get <span className="font-semibold text-foreground">The Production Checklist</span> free: 24 checks to run before you put it
        online. Then one short email per new article.
      </p>
      <div className="mt-4">
        <SubscribeForm />
      </div>
    </div>
  );
}
