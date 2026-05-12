import type { ReactNode } from "react";

export default function AdminSignInLayout({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen flex-col items-center justify-center px-4">{children}</div>;
}
