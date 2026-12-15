"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { setSessionCookie } from "@/modules/platform/auth/current";
import { AUTH_POLICY } from "@/modules/platform/auth/policy";
import { signIn } from "@/modules/platform/auth/service";
import { getRequestInfo } from "@/server/request-info";

export interface SignInState {
  error?: string;
  email?: string;
}

const SignInInput = z.object({
  email: z.string().trim().max(320),
  password: z.string().min(1).max(1024),
});

const INVALID = "Incorrect email or password.";

export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = SignInInput.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = typeof formData.get("email") === "string" ? String(formData.get("email")) : "";
  if (!parsed.success) return { error: INVALID, email };

  const result = await signIn({ ...parsed.data, ...(await getRequestInfo()) });
  if (!result.ok) {
    return {
      email,
      error:
        result.reason === "locked"
          ? `Too many failed attempts. This account is locked for ${AUTH_POLICY.lockoutMinutes} minutes.`
          : INVALID,
    };
  }

  await setSessionCookie(result.sessionToken);
  redirect("/app");
}
