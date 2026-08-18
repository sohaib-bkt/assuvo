import { RequireAuth } from "@/components/auth/require-auth";
import { Sidebar } from "@/components/dashboard/sidebar";

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RequireAuth>
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </RequireAuth>
  );
}