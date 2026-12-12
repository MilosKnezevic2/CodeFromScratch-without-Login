import { beforeEach, describe, expect, it, vi } from "vitest";

const { sessionActive, cookieValue, redirect } = vi.hoisted(() => ({
  sessionActive: vi.fn(),
  cookieValue: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT ${to}`);
  }),
}));

vi.mock("@/lib/admin-session-store", () => ({ isAdminSessionActive: sessionActive }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "cfs-admin-token" && cookieValue() ? { value: cookieValue() } : undefined) }),
}));
vi.mock("next/navigation", () => ({ redirect }));

import { requireAdminPage } from "./admin-guard";

describe("requireAdminPage", () => {
  beforeEach(() => {
    sessionActive.mockReset();
    cookieValue.mockReset();
    redirect.mockClear();
  });

  it("sends a visitor without a session to the login page before anything renders", async () => {
    sessionActive.mockResolvedValue(false);
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT /portal-cfs-admin/login");
    expect(sessionActive).toHaveBeenCalledWith(undefined);
  });

  it("lets a signed-in admin through", async () => {
    cookieValue.mockReturnValue("good.token");
    sessionActive.mockResolvedValue(true);
    await expect(requireAdminPage()).resolves.toBeUndefined();
    expect(sessionActive).toHaveBeenCalledWith("good.token");
    expect(redirect).not.toHaveBeenCalled();
  });
});
