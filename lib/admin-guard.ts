import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE } from "@/lib/admin-session";
import { isAdminSessionActive } from "@/lib/admin-session-store";

/**
 * True when the request carries the portal's signed admin cookie
 * (cfs-admin-token), which only the portal login issues, after the password
 * and, when switched on, the two-step code, and that session has not been
 * revoked since (logout, password or two-step change).
 *
 * A reader account with role ADMIN used to count as well. With reader
 * sign-in open that was a second door into every admin route that skipped
 * the portal's lockout and 2FA, so it is gone: reader accounts never reach
 * the admin.
 */
export async function isAdminRequest(): Promise<boolean> {
  const store = await cookies();
  return isAdminSessionActive(store.get(ADMIN_COOKIE)?.value);
}

const ADMIN_LOGIN_PATH = "/portal-cfs-admin/login";

/**
 * For the panel's layout: nothing of the panel (sidebar, menu, page) renders
 * for a visitor without an admin session. The proxy already turns such
 * requests away; this is the second lock, so a route the proxy's matcher ever
 * misses still shows the login page and not the panel.
 */
export async function requireAdminPage(): Promise<void> {
  if (!(await isAdminRequest())) redirect(ADMIN_LOGIN_PATH);
}
