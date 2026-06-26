import type { JobEventRecord } from "@/lib/types";

const EVENT_TYPE_LABELS: Record<JobEventRecord["type"], string> = {
  created: "已创建",
  status_changed: "状态更新",
  error: "错误",
  asset_reused: "复用缓存",
};

function formatEventTime(createdAt: string) {
  return new Date(createdAt).toLocaleString("zh-CN", {
    hour12: false,
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function JobEventsList({ events }: { events: JobEventRecord[] }) {
  return (
    <section className="job-events-panel" aria-label="事件记录">
      <p className="eyebrow">事件记录</p>
      <h2>运行记录</h2>

      {events.length === 0 ? (
        <p className="job-events-empty">暂无事件，任务开始后会在这里更新。</p>
      ) : (
        <ol className="job-events-list">
          {events.map((event) => (
            <li className="job-events-item" key={event.id}>
              <strong>{event.message}</strong>
              <span className="job-events-meta">
                {EVENT_TYPE_LABELS[event.type]} · {formatEventTime(event.createdAt)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
