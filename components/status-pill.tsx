import type { ReactNode } from "react";
import type { JobStatus, PlatformSupportStatus } from "@/lib/types";

export function StatusPill({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "neutral" | "success" | "warning" | "danger";
}) {
  return <span className={`status-pill status-pill--${tone}`}>{children}</span>;
}

export function JobStatusPill({ status }: { status: JobStatus }) {
  const tone =
    status === "completed"
      ? "success"
      : status === "needs_auth" || status === "rate_limited"
        ? "warning"
        : status === "failed"
          ? "danger"
          : "neutral";

  return <StatusPill tone={tone}>{status}</StatusPill>;
}

export function PlatformSupportPill({
  status,
}: {
  status: PlatformSupportStatus;
}) {
  const tone =
    status === "supported_public"
      ? "success"
      : status === "supported_auth_optional"
        ? "warning"
        : status === "supported_fragile"
          ? "danger"
          : "neutral";

  return <StatusPill tone={tone}>{status}</StatusPill>;
}
