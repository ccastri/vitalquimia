import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Administración",
  robots: { index: false, follow: false },
};

// Admin pages read the session cookie on every request.
export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-10">{children}</div>;
}
