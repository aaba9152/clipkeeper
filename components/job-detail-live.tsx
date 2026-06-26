"use client";

import { useEffect, useState } from "react";
import { JobEventsList } from "@/components/job-events-list";
import { JobStatusPill, PlatformSupportPill } from "@/components/status-pill";
import type { DownloadJobRecord, JobEventRecord, JobStatus } from "@/lib/types";

const ACTIVE_STATUSES = new Set([
  "queued",
  "probing",
  "downloading",
  "uploading",
] as const);

function isActiveJobStatus(status: JobStatus) {
  return ACTIVE_STATUSES.has(
    status as "queued" | "probing" | "downloading" | "uploading",
  );
}

export function JobDetailLive({
  initialJob,
  initialEvents = [],
}: {
  initialJob: DownloadJobRecord;
  initialEvents?: JobEventRecord[];
}) {
  const [job, setJob] = useState(initialJob);
  const [events, setEvents] = useState(initialEvents);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch(`/api/jobs/${job.id}`, {
          cache: "no-store",
        });

        if (!response.ok) {
          return;
        }

        const payload = (await response.json()) as {
          job?: DownloadJobRecord;
          events?: JobEventRecord[];
        };
        if (!cancelled && payload.job) {
          setJob(payload.job);
        }
        if (!cancelled && payload.events) {
          setEvents(payload.events);
        }
      } catch {
        // Ignore transient polling failures.
      }
    };

    poll();
    if (!isActiveJobStatus(job.status)) {
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setInterval(poll, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [job.id, job.status]);

  const failureDetail = job.failureMessage ?? job.failureReasonCode ?? "无";

  return (
    <>
      <div className="panel-heading">
        <div>
          <p className="eyebrow">任务详情</p>
          <h1>{job.platform} 提取任务</h1>
        </div>
        <JobStatusPill status={job.status} />
      </div>

      <div className="detail-grid">
        <div className="detail-card">
          <span>链接</span>
          <strong>{job.normalizedUrl}</strong>
        </div>
        <div className="detail-card">
          <span>平台支持等级</span>
          <PlatformSupportPill status={job.platformSupport} />
        </div>
        <div className="detail-card">
          <span>进度</span>
          <strong>{job.progressPercent}%</strong>
        </div>
        <div className="detail-card">
          <span>失败详情</span>
          <p className="detail-copy">{failureDetail}</p>
        </div>
      </div>

      <JobEventsList events={events} />
    </>
  );
}
