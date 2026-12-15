"use server";

import { after } from "next/server";
import { z } from "zod";
import { requestPasswordReset } from "@/modules/platform/auth/password-reset";
import { getRequestInfo } from "@/server/request-info";

export interface ForgotPasswordState {
  sent?: boolean;
  error?: string;
}

export async function forgotPasswordAction(
  _prev: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email = z
    .email()
    .max(320)
    .safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { error: "Enter a valid email address." };

  const { ipAddress } = await getRequestInfo();
  // Do the lookup and email after the response, so the reply is equally fast
  // whether or not the account exists (no account discovery by timing).
  after(async () => {
    try {
      await requestPasswordReset({ email: email.data, ipAddress });
    } catch (err) {
      console.error("[password-reset] request failed", err);
    }
  });
  return { sent: true };
}
