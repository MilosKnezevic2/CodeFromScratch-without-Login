import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ADMIN_COOKIE } from "@/lib/admin-session";
import { isAdminSessionActive } from "@/lib/admin-session-store";
import { isTrustedOrigin } from "@/lib/csrf";
import { legacyBlogRedirect, listingHref, queryFromParams } from "@/lib/blog-url";

// Next 16 name for the request hook (the `middleware` file convention is
// deprecated). Proxy runs on the Node.js runtime in Next 16, so the admin
// check can ask the database whether a session was revoked.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // CSRF protection: verify Origin on mutating requests to API routes.
  // Trusts the deployment's own origin (previews included) plus the
  // configured public site URL; requests without an Origin header pass —
  // they are not browser form/fetch submissions.
  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/stripe/webhooks")
  ) {
    const origin = request.headers.get("origin");
    if (!isTrustedOrigin(origin, request.url, process.env.NEXT_PUBLIC_SITE_URL)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  // The journal index is static now; its old query-string addresses
  // (?page=2, ?category=x, ?q=...) live on other routes.
  if (pathname === "/blog") {
    const target = legacyBlogRedirect(request.nextUrl.searchParams);
    if (target) return NextResponse.redirect(new URL(target, request.nextUrl.origin), 308);
    return NextResponse.next();
  }
  // A search-route state that has a page of its own (plain journal, lone
  // category or tag) is sent there with a real 308; the page's own redirect
  // would only run after the listing skeleton has streamed a 200.
  if (pathname === "/blog/search") {
    const home = listingHref(queryFromParams(request.nextUrl.searchParams));
    if (!home.startsWith("/blog/search")) return NextResponse.redirect(new URL(home, request.nextUrl.origin), 308);
    return NextResponse.next();
  }

  // Check for NextAuth session token
  const token =
    request.cookies.get("authjs.session-token")?.value ||
    request.cookies.get("__Secure-authjs.session-token")?.value;
  const isLoggedIn = !!token;

  // Allow Sanity Studio through — it has its own auth
  if (pathname.startsWith("/portal-cfs-admin/studio")) {
    return NextResponse.next();
  }

  // The admin login page is open to everyone, except an admin who is already
  // signed in: they go straight to the panel. Showing them the form again
  // made a wrong password look like it had opened the panel.
  if (pathname === "/portal-cfs-admin/login") {
    if (await isAdminSessionActive(request.cookies.get(ADMIN_COOKIE)?.value)) {
      return NextResponse.redirect(new URL("/portal-cfs-admin", request.nextUrl.origin));
    }
    return NextResponse.next();
  }

  // Protect portal-cfs-admin pages with the signed session token, checked
  // against revocations too: the pages read the database directly, so a
  // signed-out or replaced cookie must not open them.
  if (pathname.startsWith("/portal-cfs-admin")) {
    if (!(await isAdminSessionActive(request.cookies.get(ADMIN_COOKIE)?.value))) {
      return NextResponse.redirect(
        new URL("/portal-cfs-admin/login", request.nextUrl.origin)
      );
    }
  }

  // Protect dashboard routes
  if (pathname.startsWith("/dashboard")) {
    if (!isLoggedIn) {
      const loginUrl = new URL("/login", request.nextUrl.origin);
      loginUrl.searchParams.set("callbackUrl", pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // Redirect logged-in users away from auth pages
  if (isLoggedIn && pathname === "/login") {
    return NextResponse.redirect(new URL("/dashboard", request.nextUrl.origin));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/blog",
    "/blog/search",
    "/portal-cfs-admin/:path*",
    "/dashboard/:path*",
    "/login",
    "/api/:path*",
  ],
};
