"use server";

import { redirect } from "next/navigation";
import { PASSWORD_PROBLEM_MESSAGES } from "@/modules/platform/auth/password-rules";
import { completePasswordReset } from "@/modules/platform/auth/password-reset";
import { getRequestInfo } from "@/server/request-info";
import type { SetPasswordState } from "../set-password/actions";

export async function resetPasswordAction(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (password !== confirm) return { errors: ["The two passwords don't match."] };

  const { ipAddress } = await getRequestInfo();
  const result = await completePasswordReset({ token, password, ipAddress });

  if (!result.ok) {
    if (result.reason === "weak_password") {
      return { errors: result.problems.map((p) => PASSWORD_PROBLEM_MESSAGES[p]) };
    }
    return { errors: ["This link is no longer valid. Request a new one from the sign-in page."] };
  }

  redirect("/sign-in?password=reset");
}
