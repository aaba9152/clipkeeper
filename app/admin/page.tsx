import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { InviteForm } from "@/components/invite-form";
import { StatusPill } from "@/components/status-pill";
import { getCurrentUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/app-service";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    redirect("/");
  }

  const dashboard = await getDashboardData(user);

  return (
    <AppShell mode={dashboard.mode} userEmail={user.email}>
      <section className="hero-grid">
        <InviteForm />

        <div className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">最近邀请码</p>
              <h2>邀请制管理</h2>
            </div>
          </div>

          <div className="list-stack">
            {dashboard.invites.map((invite) => (
              <article key={invite.id} className="list-row">
                <div>
                  <strong>{invite.code}</strong>
                  <p>{invite.email ?? "未绑定邮箱"}</p>
                </div>
                <StatusPill tone="neutral">
                  {invite.usesCount}/{invite.maxUses}
                </StatusPill>
              </article>
            ))}
          </div>
        </div>
      </section>
    </AppShell>
  );
}
