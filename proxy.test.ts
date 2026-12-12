import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { sessionActive } = vi.hoisted(() => ({ sessionActive: vi.fn() }));

vi.mock("@/lib/admin-session-store", () => ({ isAdminSessionActive: sessionActive }));

import { proxy } from "./proxy";

const ORIGIN = "https://codefromscratch.org";
const LOGIN = `${ORIGIN}/portal-cfs-admin/login`;

function visit(path: string, cookie?: string): NextRequest {
  return new NextRequest(`${ORIGIN}${path}`, cookie ? { headers: { cookie: `cfs-admin-token=${cookie}` } } : undefined);
}

describe("proxy: the admin portal", () => {
  beforeEach(() => {
    sessionActive.mockReset();
  });

  it.each(["/portal-cfs-admin", "/portal-cfs-admin/contacts", "/portal-cfs-admin/settings", "/portal-cfs-admin/users/abc"])(
    "sends a visitor without a session from %s to the login page",
    async (path) => {
      sessionActive.mockResolvedValue(false);
      const res = await proxy(visit(path));
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe(LOGIN);
    },
  );

  it("sends a forged or revoked cookie to the login page", async () => {
    sessionActive.mockResolvedValue(false);
    const res = await proxy(visit("/portal-cfs-admin/contacts", "forged.token"));
    expect(sessionActive).toHaveBeenCalledWith("forged.token");
    expect(res.headers.get("location")).toBe(LOGIN);
  });

  it("lets a signed-in admin reach a panel page", async () => {
    sessionActive.mockResolvedValue(true);
    const res = await proxy(visit("/portal-cfs-admin/contacts", "good.token"));
    expect(res.headers.get("location")).toBeNull();
  });

  it("shows the login page to a visitor without a session", async () => {
    sessionActive.mockResolvedValue(false);
    const res = await proxy(visit("/portal-cfs-admin/login"));
    expect(res.headers.get("location")).toBeNull();
  });

  // A signed-in admin who opened the login page saw the form again, typed a
  // wrong password, and was still let into every page: it looked like the
  // login had been bypassed.
  it("takes an admin who is already signed in from the login page to the panel", async () => {
    sessionActive.mockResolvedValue(true);
    const res = await proxy(visit("/portal-cfs-admin/login", "good.token"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/portal-cfs-admin`);
  });
});
