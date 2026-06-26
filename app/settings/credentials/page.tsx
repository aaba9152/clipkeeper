import { AppShell } from "@/components/app-shell";
import { CredentialForm } from "@/components/credential-form";
import { StatusPill } from "@/components/status-pill";
import { requireUser } from "@/lib/auth";
import {
  getDashboardData,
  listCredentialProfilesForUser,
} from "@/lib/app-service";

export default async function CredentialsPage() {
  const user = await requireUser();
  const [dashboard, credentials] = await Promise.all([
    getDashboardData(user),
    listCredentialProfilesForUser(user),
  ]);

  return (
    <AppShell mode={dashboard.mode} userEmail={user.email}>
      <section className="hero-grid">
        <CredentialForm />

        <div className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">现有凭据</p>
              <h2>已加密存储</h2>
            </div>
          </div>

          <div className="list-stack">
            {credentials.map((profile) => (
              <article key={profile.id} className="list-row">
                <div>
                  <strong>{profile.label}</strong>
                  <p>{profile.platform}</p>
                </div>
                <StatusPill tone="warning">
                  {profile.expiresAt ? `到期 ${profile.expiresAt}` : "无到期时间"}
                </StatusPill>
              </article>
            ))}
          </div>
        </div>
      </section>
    </AppShell>
  );
}
