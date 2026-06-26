"use client";

import { useState, useTransition } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export function SignInForm() {
  const supabase = createSupabaseBrowserClient();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="panel form-stack narrow-panel"
      onSubmit={(event) => {
        event.preventDefault();
        if (!supabase) {
          setMessage("当前未配置 Supabase，应用会直接以 demo 用户运行。");
          return;
        }

        startTransition(async () => {
          const { error } = await supabase.auth.signInWithOtp({
            email,
            options: {
              emailRedirectTo: `${window.location.origin}/auth/callback`,
            },
          });

          if (error) {
            setMessage(error.message);
            return;
          }

          setMessage("已发送登录链接，请检查邮箱。");
        });
      }}
    >
      <div className="panel-heading">
        <div>
          <p className="eyebrow">身份验证</p>
          <h1>登录 ClipKeeper</h1>
        </div>
      </div>

      <label className="field">
        <span>邮箱</span>
        <input
          required
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
        />
      </label>

      <button className="primary-button" disabled={isPending} type="submit">
        {isPending ? "发送中..." : "发送魔法链接"}
      </button>

      {message ? <p className="muted-text">{message}</p> : null}
    </form>
  );
}
