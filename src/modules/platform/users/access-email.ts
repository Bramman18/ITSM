import "server-only";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { sendEmail } from "@/server/email";
import { AUTH_POLICY } from "@/modules/platform/auth/policy";
import { issuePasswordSetup, passwordSetupUrl } from "@/modules/platform/auth/service";

/**
 * Tells a person they have been given access to a tenant.
 * - No password yet: issues a fresh single-use set-up link (cancelling older ones).
 * - Existing account: a notice only. Never names the person's other tenants.
 */

export type AccessInvite = "setup_link_sent" | "access_email_sent";

export async function sendAccessEmail(input: {
  tenantId: string;
  userId: string;
  invitedBy: string | null;
  asAdministrator: boolean;
}): Promise<{ invite: AccessInvite; emailDelivered: boolean }> {
  const [tenant, user] = await Promise.all([
    db.tenant.findUniqueOrThrow({ where: { id: input.tenantId } }),
    db.user.findUniqueOrThrow({ where: { id: input.userId } }),
  ]);

  const what = input.asAdministrator
    ? `You have been made an administrator of ${tenant.name} in Nexora`
    : `You have been given access to ${tenant.name} in Nexora`;
  const by = input.invitedBy ? ` by ${input.invitedBy}` : "";

  let invite: AccessInvite;
  let body: string[];
  if (user.passwordHash) {
    invite = "access_email_sent";
    body = [`${what}${by}.`, `Sign in with your existing password: ${env.APP_URL}/sign-in`];
  } else {
    invite = "setup_link_sent";
    const link = passwordSetupUrl(await issuePasswordSetup(user.id));
    body = [
      `${what}${by}.`,
      `Choose your password here (the link works once and expires in ${AUTH_POLICY.setupLinkValidDays} days):`,
      "",
      link,
    ];
  }

  const result = await sendEmail({
    to: user.email,
    subject: `Your Nexora access to ${tenant.name}`,
    text: [
      `Hello ${user.displayName},`,
      "",
      ...body,
      "",
      "If you did not expect this email, you can ignore it.",
    ].join("\n"),
  });

  return { invite, emailDelivered: result.delivered };
}
