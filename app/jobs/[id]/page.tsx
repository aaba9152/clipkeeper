import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { JobDetailLive } from "@/components/job-detail-live";
import { requireUser } from "@/lib/auth";
import { getDashboardData, getJobDetailForUser } from "@/lib/app-service";

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const [dashboard, detail] = await Promise.all([
    getDashboardData(user),
    getJobDetailForUser(user, id),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <AppShell mode={dashboard.mode} userEmail={user.email}>
      <section className="panel">
        <JobDetailLive initialJob={detail.job} initialEvents={detail.events} />
      </section>
    </AppShell>
  );
}
