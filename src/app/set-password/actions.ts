"use server";

import { redirect } from "next/navigation";
import { PASSWORD_PROBLEM_MESSAGES } from "@/modules/platform/auth/password-rules";
import { completePasswordSetup } from "@/modules/platform/auth/service";
import { getRequestInfo } from "@/server/request-info";

export interface SetPasswordState {
  errors?: string[];
}

export async function setPasswordAction(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (password !== confirm) return { errors: ["The two passwords don't match."] };

  const { ipAddress } = await getRequestInfo();
  const result = await completePasswordSetup({ token, password, ipAddress });

  if (!result.ok) {
    if (result.reason === "weak_password") {
      return { errors: result.problems.map((p) => PASSWORD_PROBLEM_MESSAGES[p]) };
    }
    return { errors: ["This link is no longer valid. Ask your administrator for a new one."] };
  }

  redirect("/sign-in?password=set");
}
