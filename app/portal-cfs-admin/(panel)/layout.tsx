import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminMobileNav from "@/components/admin/AdminMobileNav";
import { requireAdminPage } from "@/lib/admin-guard";

// Admin pages read live operational data per request; they must never be
// prerendered at build time (the build environment has no database).
export const dynamic = "force-dynamic";

/**
 * The panel shell: sidebar, mobile menu and the page. Only signed-in admin
 * pages live in this route group; the login page sits beside it
 * (../login), so it never shows the menu.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdminPage();

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AdminSidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <AdminMobileNav />
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
