"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type JobSubmitFormProps = {
  mode?: "demo" | "production" | "setup";
  initialResult?: ExtractionPayload | null;
};

type ExtractionPayload = {
  downloadUrl: string;
  fileName: string;
  fileSizeBytes: number;
  normalizedUrl: string;
  platform: string;
  relativePath: string;
  transcript: {
    status: "completed" | "skipped" | "failed";
    text: string;
    reason?: string;
  };
  title: string;
};

type WhisperSetupPayload = {
  status: "idle" | "installing" | "ready" | "failed";
  progress: number;
  stage: string;
  message: string;
  logs: string[];
  updatedAt: string;
};

const progressStages = [
  { label: "解析链接", value: 12 },
  { label: "尝试直提", value: 32 },
  { label: "浏览器兜底", value: 58 },
  { label: "下载视频", value: 78 },
  { label: "生成文稿", value: 92 },
] as const;

function formatFileSize(fileSizeBytes: number) {
  if (fileSizeBytes < 1024 * 1024) {
    return `${(fileSizeBytes / 1024).toFixed(1)} KB`;
  }

  return `${(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function JobSubmitForm({
  mode = "production",
  initialResult = null,
}: JobSubmitFormProps) {
  const router = useRouter();
  const [sourceUrl, setSourceUrl] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractionPayload | null>(initialResult);
  const [isExtracting, setIsExtracting] = useState(false);
  const [progressIndex, setProgressIndex] = useState(0);
  const [hasRequestedWhisperSetup, setHasRequestedWhisperSetup] = useState(false);
  const [whisperSetup, setWhisperSetup] = useState<WhisperSetupPayload>({
    status: "idle",
    progress: 0,
    stage: "未安装",
    message: "正在检查字幕依赖...",
    logs: [],
    updatedAt: "",
  });
  const [isStartingWhisperSetup, setIsStartingWhisperSetup] = useState(false);
  const isSetupMode = mode === "setup";

  useEffect(() => {
    if (!isExtracting) {
      setProgressIndex(0);
      return;
    }

    const timer = window.setInterval(() => {
      setProgressIndex((current) =>
        current < progressStages.length - 1 ? current + 1 : current,
      );
    }, 1800);

    return () => window.clearInterval(timer);
  }, [isExtracting]);

  useEffect(() => {
    let cancelled = false;

    async function loadWhisperStatus() {
      try {
        const response = await fetch("/api/transcription/setup", {
          cache: "no-store",
        });
        const payload = (await response.json()) as WhisperSetupPayload;
        if (!cancelled) {
          setWhisperSetup(payload);
        }
      } catch {
        if (!cancelled) {
          setWhisperSetup((current) => ({
            ...current,
            status: "failed",
            stage: "检查失败",
            message: "无法检查字幕依赖状态。",
          }));
        }
      }
    }

    void loadWhisperStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (whisperSetup.status !== "installing") {
      return;
    }

    const timer = window.setInterval(async () => {
      const response = await fetch("/api/transcription/setup", {
        cache: "no-store",
      });
      const payload = (await response.json()) as WhisperSetupPayload;
      setWhisperSetup(payload);
    }, 1200);

    return () => window.clearInterval(timer);
  }, [whisperSetup.status]);

  const activeProgress = progressStages[progressIndex];
  const transcriptText = result?.transcript.text ?? "";
  const isWhisperReady = whisperSetup.status === "ready";
  const isWhisperInstalling = whisperSetup.status === "installing";
  const hasCompletedTranscript = result?.transcript.status === "completed";
  const shouldDisableTranscript =
    !hasCompletedTranscript && (!isWhisperReady || !transcriptText);

  async function startWhisperSetup() {
    setHasRequestedWhisperSetup(true);
    setIsStartingWhisperSetup(true);
    try {
      const response = await fetch("/api/transcription/setup", {
        method: "POST",
      });
      const payload = (await response.json()) as WhisperSetupPayload;
      setWhisperSetup(payload);
    } finally {
      setIsStartingWhisperSetup(false);
    }
  }

  return (
    <form
      className="panel intake-panel form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (isSetupMode) {
          setMessage("线上版未接入提取后端。请先配置数据库、存储和外部 worker。");
          return;
        }
        void (async () => {
          setIsExtracting(true);
          setProgressIndex(0);
          setMessage(null);
          setResult(null);
          try {
            const response = await fetch("/api/jobs", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                sourceUrl,
                consentConfirmed,
              }),
            });

            const payload = (await response.json()) as
              | { job?: { id: string }; extraction?: ExtractionPayload; error?: string }
              | undefined;

            if (!response.ok) {
              setMessage(payload?.error ?? "任务创建失败，请稍后重试。");
              return;
            }

            setSourceUrl("");
            if (payload?.job?.id) {
              router.push(`/jobs/${payload.job.id}`);
              router.refresh();
              return;
            }

            if (payload?.extraction) {
              setResult(payload.extraction);
              router.refresh();
              return;
            }

            setMessage("接口未返回可用结果。");
          } finally {
            setIsExtracting(false);
          }
        })();
      }}
    >
      <label className="field field--bare">
        <textarea
          aria-label="视频链接"
          required
          value={sourceUrl}
          onChange={(event) => setSourceUrl(event.target.value)}
          placeholder="把分享文案或视频链接贴进来，例如抖音口令、短链、或完整页面链接"
          rows={5}
        />
      </label>

      <label className="checkbox-row">
        <input
          checked={consentConfirmed}
          onChange={(event) => setConsentConfirmed(event.target.checked)}
          type="checkbox"
        />
        <span>我确认自己拥有合法下载、归档或保存该视频的权限。</span>
      </label>

      <button className="primary-button" disabled={isExtracting || isSetupMode} type="submit">
        {isExtracting
          ? activeProgress.label
          : result
            ? "继续提取"
            : mode === "demo"
              ? "立即提取"
              : mode === "setup"
                ? "需配置后端"
                : "开始提取"}
      </button>

      {isExtracting ? (
        <section className="progress-panel" aria-live="polite">
          <div className="progress-copy">
            <span>{activeProgress.label}</span>
            <strong>{activeProgress.value}%</strong>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${activeProgress.value}%` }}
            />
          </div>
        </section>
      ) : null}

      {message ? <p className="error-text">{message}</p> : null}

      {isSetupMode && !message ? (
        <p className="muted-text">
          线上版未接入提取后端。请先配置数据库、存储和外部 worker。
        </p>
      ) : null}

      {result ? (
        <section className="delivery-panel">
          <div className="delivery-copy">
            <h3>已就绪</h3>
            <p className="muted-text">{result.title}</p>
          </div>

          <div className="delivery-meta">
            <div className="delivery-meta-item">
              <span>平台</span>
              <strong>{result.platform}</strong>
            </div>
            <div className="delivery-meta-item">
              <span>文件大小</span>
              <strong>{formatFileSize(result.fileSizeBytes)}</strong>
            </div>
            <div className="delivery-meta-item">
              <span>文件名</span>
              <strong>{result.fileName}</strong>
            </div>
          </div>

          <div className="delivery-actions">
            <a className="primary-button primary-button--download" href={result.downloadUrl}>
              下载 mp4
            </a>
          </div>
        </section>
      ) : null}

      <section className="transcript-panel transcript-panel--persistent">
        <div className="transcript-heading">
          <h3>视频文稿</h3>
          <div className="transcript-tools">
            <span className={`status-pill status-pill--${
              hasCompletedTranscript || isWhisperReady
                ? "success"
                : result?.transcript.status === "failed" || whisperSetup.status === "failed"
                  ? "danger"
                  : "warning"
            }`}>
              {hasCompletedTranscript
                ? "已生成"
                : isWhisperInstalling
                  ? "安装中"
                  : isWhisperReady
                    ? "已安装"
                    : whisperSetup.status === "failed"
                      ? "失败"
                      : "未安装"}
            </span>
            {!isWhisperReady ? (
              <button
                className="secondary-button"
                disabled={isWhisperInstalling || isStartingWhisperSetup}
                onClick={startWhisperSetup}
                type="button"
              >
                {isWhisperInstalling ? "正在安装" : "安装字幕依赖"}
              </button>
            ) : null}
          </div>
        </div>

        {!isWhisperReady && (hasRequestedWhisperSetup || isWhisperInstalling) ? (
          <section className="setup-progress-panel" aria-live="polite">
            <div className="progress-copy">
              <span>{whisperSetup.stage}</span>
              <strong>{whisperSetup.progress}%</strong>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${whisperSetup.progress}%` }}
              />
            </div>
            <p className="muted-text">{whisperSetup.message}</p>
          </section>
        ) : null}

        <textarea
          aria-label="视频文稿"
          className="transcript-textarea"
          disabled={shouldDisableTranscript}
          placeholder={
            isWhisperReady
              ? "提取视频后，这里会显示声音转写出的文稿。"
              : "安装字幕依赖后，提取视频即可生成文稿。"
          }
          readOnly
          value={transcriptText}
        />

        {result?.transcript.reason ? (
          <p className="muted-text">{result.transcript.reason}</p>
        ) : null}

        {hasRequestedWhisperSetup && whisperSetup.logs.length > 0 && !isWhisperReady ? (
          <details className="setup-log-panel">
            <summary>安装日志</summary>
            <pre>{whisperSetup.logs.join("\n")}</pre>
          </details>
        ) : null}
      </section>
    </form>
  );
}
