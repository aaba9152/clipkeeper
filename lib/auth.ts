import { cache } from "react";
import { redirect } from "next/navigation";
import type { AppUser } from "@/lib/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const DEMO_USER: AppUser = {
  id: "demo-user",
  email: "demo@video-extractor.local",
  role: "admin",
};

export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return DEMO_USER;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.id || !user.email) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    role: user.user_metadata.role === "admin" ? "admin" : "member",
  };
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/sign-in");
  }
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") {
    redirect("/");
  }
  return user;
}
