import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import InlineNewsletterCard from "@/components/blog/InlineNewsletterCard";
import { withPageUrl } from "@/lib/seo";

const METADATA: Metadata = {
  title: "The CodeFromScratch Letter",
  description:
    "One short email when a new article is published. Free, no spam, unsubscribe in one click.",
};

export async function generateMetadata(_props: unknown, parent: ResolvingMetadata): Promise<Metadata> {
  return withPageUrl("/newsletter", METADATA, parent);
}

export default function NewsletterPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-20 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold text-foreground sm:text-4xl">
        The CodeFromScratch Letter
      </h1>
      <p className="post-standfirst mt-5 max-w-2xl">
        One short email whenever a new article goes live. No schedule I have to
        hit, no filler, nothing you could not skim in a minute.
      </p>

      <ul className="mt-8 max-w-2xl list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
        <li>The new article, with one line on who it is for.</li>
        <li>
          <span className="font-semibold text-foreground">The Production Checklist</span>, free:
          built it with AI? 24 checks to run before you put it online, each linked
          to the article that explains it. You get the link as soon as you confirm.
        </li>
        <li>
          Your address is used for this letter only. Every email has a one-click
          unsubscribe link, and entering your address below again sends you a
          link to leave.
        </li>
      </ul>

      <div className="mt-12">
        <InlineNewsletterCard />
      </div>

      <p className="mt-8 text-xs text-muted-foreground">
        We use double opt-in: you get one email with a confirmation link, and
        nothing else until you click it. Details are in the{" "}
        <Link href="/privacy" className="text-accent underline underline-offset-2">
          privacy policy
        </Link>
        .
      </p>
    </div>
  );
}
