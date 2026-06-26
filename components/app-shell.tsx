import type { ReactNode } from "react";

type AppShellProps = {
  mode: "demo" | "production" | "setup";
  userEmail: string;
  children: ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="app-shell">
      <main className="app-main">
        <div className="app-main-inner">{children}</div>
      </main>
    </div>
  );
}
