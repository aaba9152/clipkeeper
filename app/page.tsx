import { AppShell } from "@/components/app-shell";
import { JobSubmitForm } from "@/components/job-submit-form";
import { requireUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/app-service";
import { LibraryPanel } from "@/components/library-panel";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await requireUser();
  const data = await getDashboardData(user);

  return (
    <AppShell mode={data.mode} userEmail={user.email}>
      <section className="workspace-stack">
        <section className="extract-stage">
          <JobSubmitForm mode={data.mode} />
        </section>

        <LibraryPanel assets={data.library} />
      </section>
    </AppShell>
  );
}
