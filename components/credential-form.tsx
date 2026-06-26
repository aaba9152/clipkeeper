"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const platforms = [
  { value: "youtube", label: "YouTube" },
  { value: "instagram", label: "Instagram" },
  { value: "xiaohongshu", label: "小红书" },
  { value: "x", label: "X" },
  { value: "douyin", label: "抖音" },
  { value: "kuaishou", label: "快手" },
  { value: "reddit", label: "Reddit" },
];

export function CredentialForm() {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [platform, setPlatform] = useState("instagram");
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="panel form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          setMessage(null);
          const response = await fetch("/api/credentials", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              label,
              platform,
              secret,
            }),
          });

          const payload = (await response.json()) as
            | { profile?: { id: string }; error?: string }
            | undefined;

          if (!response.ok || !payload?.profile?.id) {
            setMessage(payload?.error ?? "凭据保存失败。");
            return;
          }

          setLabel("");
          setSecret("");
          setMessage("凭据已加密保存。");
          router.refresh();
        });
      }}
    >
      <div className="panel-heading">
        <div>
          <p className="eyebrow">受限内容</p>
          <h2>上传登录态或 cookies</h2>
        </div>
      </div>

      <label className="field">
        <span>名称</span>
        <input
          required
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="例如：Instagram 运营号"
        />
      </label>

      <label className="field">
        <span>平台</span>
        <select value={platform} onChange={(event) => setPlatform(event.target.value)}>
          {platforms.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.label}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>Cookies / Headers</span>
        <textarea
          required
          rows={6}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          placeholder="粘贴 cookies.txt 内容或所需请求头"
        />
      </label>

      <button className="primary-button" disabled={isPending} type="submit">
        {isPending ? "保存中..." : "加密保存"}
      </button>

      {message ? <p className={message.includes("失败") ? "error-text" : "muted-text"}>{message}</p> : null}
    </form>
  );
}
