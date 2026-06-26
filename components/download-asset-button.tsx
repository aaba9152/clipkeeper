"use client";

import { useState, useTransition } from "react";

export function DownloadAssetButton({ assetId }: { assetId: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="download-button-wrap">
      <button
        className="secondary-button"
        disabled={isPending}
        type="button"
        onClick={() => {
          startTransition(async () => {
            setMessage(null);
            const response = await fetch(`/api/assets/${assetId}/download`, {
              method: "POST",
            });
            const payload = (await response.json()) as
              | { signedUrl?: string; error?: string }
              | undefined;

            if (!response.ok || !payload?.signedUrl) {
              setMessage(payload?.error ?? "下载地址生成失败。");
              return;
            }

            window.open(payload.signedUrl, "_blank", "noopener,noreferrer");
          });
        }}
      >
        {isPending ? "生成中..." : "下载"}
      </button>
      {message ? <span className="mini-error">{message}</span> : null}
    </div>
  );
}
