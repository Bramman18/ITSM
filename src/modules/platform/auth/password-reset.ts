import "server-only";
import { db, systemDb } from "@/server/db";
import { env } from "@/server/env";
import { sendEmail } from "@/server/email";
import { writeAudit } from "@/modules/platform/audit/audit";
import { AUTH_POLICY } from "./policy";
import {
  completePasswordLink,
  issuePasswordLink,
  normaliseEmail,
  passwordResetUrl,
  passwordSetupUrl,
  type SetPasswordResult,
} from "./service";

/**
 * Forgotten-password flow (US-120). The request never tells the caller whether
 * the email has an account: callers show one fixed message, and the web action
 * runs this after the response so timing does not differ either.
 */

export type ResetRequestOutcome =
  "sent_reset" | "sent_setup" | "unknown_email" | "not_allowed" | "rate_limited";

const HOUR = 3_600_000;

export async function requestPasswordReset(
  input: { email: string; ipAddress: string | null },
  now = new Date(),
): Promise<ResetRequestOutcome> {
  const email = normaliseEmail(input.email);
  const user = await db.user.findUnique({ where: { email } });

  let outcome: ResetRequestOutcome;
  if (!user) {
    outcome = "unknown_email";
  } else if (user.status === "DISABLED" || user.status === "LOCKED") {
    outcome = "not_allowed";
  } else if ((await recentEmailsSent(user.id, now)) >= AUTH_POLICY.resetEmailsPerHour) {
    outcome = "rate_limited";
  } else if (!user.passwordHash) {
    // Invited but never finished set-up: send a fresh invitation link instead.
    const link = passwordSetupUrl(await issuePasswordLink(user.id, "PASSWORD_SETUP", now));
    await sendEmail({
      to: user.email,
      subject: "Set up your Nexora password",
      text: [
        `Hello ${user.displayName},`,
        "",
        "You asked to reset your Nexora password, but you have not set one yet.",
        `Choose your password here (the link works once and expires in ${AUTH_POLICY.setupLinkValidDays} days):`,
        "",
        link,
        "",
        "If you did not ask for this, you can ignore this email.",
      ].join("\n"),
    });
    outcome = "sent_setup";
  } else {
    const link = passwordResetUrl(await issuePasswordLink(user.id, "PASSWORD_RESET", now));
    await sendEmail({
      to: user.email,
      subject: "Reset your Nexora password",
      text: [
        `Hello ${user.displayName},`,
        "",
        "Someone asked to reset the password for your Nexora account.",
        `Choose a new password here (the link works once and expires in ${AUTH_POLICY.resetLinkValidMinutes} minutes):`,
        "",
        link,
        "",
        "If you did not ask for this, ignore this email: your password stays the same.",
      ].join("\n"),
    });
    outcome = "sent_reset";
  }

  await writeAudit({
    action: "auth.password_reset_requested",
    entityType: user ? "User" : undefined,
    entityId: user?.id,
    metadata: { email, outcome },
    ipAddress: input.ipAddress,
  });
  return outcome;
}

/** Reset emails actually sent to this account in the last hour. */
async function recentEmailsSent(userId: string, now: Date): Promise<number> {
  // Reset requests are platform events (no tenant), so they need the system view.
  return systemDb.auditEvent.count({
    where: {
      action: "auth.password_reset_requested",
      entityType: "User",
      entityId: userId,
      createdAt: { gt: new Date(now.getTime() - HOUR) },
      metadata: { path: ["outcome"], string_starts_with: "sent_" },
    },
  });
}

/** Set the new password from a reset link and tell the owner it changed. */
export async function completePasswordReset(
  input: { token: string; password: string; ipAddress: string | null },
  now = new Date(),
): Promise<SetPasswordResult> {
  const result = await completePasswordLink({ ...input, purpose: "PASSWORD_RESET" }, now);
  if (result.ok) {
    const user = await db.user.findUniqueOrThrow({ where: { id: result.userId } });
    await sendEmail({
      to: user.email,
      subject: "Your Nexora password was changed",
      text: [
        `Hello ${user.displayName},`,
        "",
        "The password for your Nexora account was just changed, and you were signed out everywhere.",
        "",
        `If this was not you, reset it again now at ${env.APP_URL}/forgot-password and tell your administrator.`,
      ].join("\n"),
    });
  }
  return result;
}
