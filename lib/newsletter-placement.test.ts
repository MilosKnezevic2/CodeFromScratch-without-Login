import { describe, expect, it } from "vitest";
import { pageHasOwnNewsletterForm } from "./newsletter-placement";

describe("pageHasOwnNewsletterForm", () => {
  it.each(["/", "/newsletter", "/blog"])("is true for %s, which ends in its own form", (path) => {
    expect(pageHasOwnNewsletterForm(path, true)).toBe(true);
    expect(pageHasOwnNewsletterForm(path, false)).toBe(true);
  });

  it("is true for an article while the article card is switched on", () => {
    expect(pageHasOwnNewsletterForm("/blog/how-to-limit-ai-api-costs", true)).toBe(true);
    expect(pageHasOwnNewsletterForm("/blog/how-to-limit-ai-api-costs/", true)).toBe(true);
  });

  it("is false for an article when the article card is switched off, so the footer form stays", () => {
    expect(pageHasOwnNewsletterForm("/blog/how-to-limit-ai-api-costs", false)).toBe(false);
  });

  it.each(["/blog/area/frontend", "/blog/category/security", "/blog/tag/react", "/blog/page/2", "/blog/search", "/contact", "/privacy"])(
    "is false for %s, which has no form of its own",
    (path) => {
      expect(pageHasOwnNewsletterForm(path, true)).toBe(false);
    },
  );
});
