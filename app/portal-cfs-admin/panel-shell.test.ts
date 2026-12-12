import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const at = (...parts: string[]) => path.join(here, ...parts);

/**
 * The panel shell (sidebar, mobile menu) is the (panel) route group's layout.
 * The login page once lived inside that group, so everyone who opened it saw
 * the whole admin menu before signing in.
 */
describe("the admin panel shell", () => {
  it("does not wrap the login page", () => {
    expect(existsSync(at("(panel)", "login"))).toBe(false);
    expect(existsSync(at("login", "page.tsx"))).toBe(true);
  });

  it("checks the admin session itself before it renders", () => {
    const layout = readFileSync(at("(panel)", "layout.tsx"), "utf8");
    expect(layout).toMatch(/await requireAdminPage\(\)/);
  });
});
