"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function InviteForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [maxUses, setMaxUses] = useState("1");
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="panel form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          setMessage(null);
          const response = await fetch("/api/admin/invites", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              email: email || null,
              maxUses: Number(maxUses),
            }),
          });

          const payload = (await response.json()) as
            | { invite?: { code: string }; error?: string }
            | undefined;

          if (!response.ok || !payload?.invite?.code) {
            setMessage(payload?.error ?? "邀请创建失败。");
            return;
          }

          setMessage(`邀请码已创建：${payload.invite.code}`);
          setEmail("");
          router.refresh();
        });
      }}
    >
      <div className="panel-heading">
        <div>
          <p className="eyebrow">邀请制</p>
          <h2>生成邀请码</h2>
        </div>
      </div>

      <label className="field">
        <span>绑定邮箱（可选）</span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="teammate@example.com"
        />
      </label>

      <label className="field">
        <span>最大可用次数</span>
        <input
          min={1}
          type="number"
          value={maxUses}
          onChange={(event) => setMaxUses(event.target.value)}
        />
      </label>

      <button className="primary-button" disabled={isPending} type="submit">
        {isPending ? "生成中..." : "生成邀请码"}
      </button>

      {message ? <p className={message.includes("失败") ? "error-text" : "muted-text"}>{message}</p> : null}
    </form>
  );
}
