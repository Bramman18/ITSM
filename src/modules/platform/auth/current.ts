import "server-only";
import { io } from "next/cache";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { env } from "@/server/env";
import { getRequestInfo } from "@/server/request-info";
import { writeAudit } from "@/modules/platform/audit/audit";
import type { PermissionKey } from "@/modules/platform/rbac/catalogue";
import { AUTH_POLICY } from "./policy";
import { getSessionByToken, getTenantAccess } from "./service";

/**
 * Data Access Layer for "who is signing in". Every page, server action and
 * route handler that needs the user goes through here.
 */

// The __Host- prefix makes browsers require Secure, Path=/ and no Domain (HTTPS only).
export const SESSION_COOKIE =
  env.NODE_ENV === "production" ? "__Host-nexora_session" : "nexora_session";

export async function setSessionCookie(token: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: AUTH_POLICY.sessionAbsoluteHours * 3600,
  });
}

export async function readSessionCookie(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export interface CurrentUser {
  sessionId: string;
  userId: string;
  email: string;
  displayName: string;
  isPlatformAdmin: boolean;
  tenant: { id: string; name: string; slug: string } | null;
  roles: string[];
  permissions: string[];
}

/** The signed-in user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = await readSessionCookie();
  if (!token) return null;

  // Session validity depends on the current time: evaluate at request time, never prerender.
  await io();
  const session = await getSessionByToken(token);
  if (!session) return null;

  const access = session.tenant
    ? await getTenantAccess(session.userId, session.tenant.id)
    : { roles: [], permissions: [] };

  return {
    sessionId: session.id,
    userId: session.userId,
    email: session.user.email,
    displayName: session.user.displayName,
    isPlatformAdmin: session.user.isPlatformAdmin,
    tenant: session.tenant
      ? { id: session.tenant.id, name: session.tenant.name, slug: session.tenant.slug }
      : null,
    roles: access.roles,
    permissions: access.permissions,
  };
});

/** Like getCurrentUser, but sends unauthenticated visitors to the sign-in page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

/**
 * For platform administration pages and actions. Signed-in users who are not
 * platform administrators get "not found", so the area's existence is not revealed.
 */
export async function requirePlatformAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isPlatformAdmin) {
    await auditDenied(user, ["platform_admin"]);
    notFound();
  }
  return user;
}

export type TenantUser = CurrentUser & { tenant: NonNullable<CurrentUser["tenant"]> };

export function hasPermissions(user: CurrentUser, ...required: PermissionKey[]): boolean {
  return user.tenant !== null && required.every((p) => user.permissions.includes(p));
}

/**
 * For tenant pages and actions (US-113). Requires an active tenant and every listed
 * permission. Without a tenant the user is sent home to choose one; without the
 * permission they get "not found" and the denial is audited.
 */
export async function requireTenantPermission(...required: PermissionKey[]): Promise<TenantUser> {
  const user = await requireUser();
  if (!user.tenant) redirect("/app");
  const missing = required.filter((p) => !user.permissions.includes(p));
  if (missing.length > 0) {
    await auditDenied(user, missing);
    notFound();
  }
  return user as TenantUser;
}

async function auditDenied(user: CurrentUser, missing: string[]): Promise<void> {
  const { ipAddress } = await getRequestInfo();
  await writeAudit({
    action: "auth.permission_denied",
    tenantId: user.tenant?.id ?? null,
    actorUserId: user.userId,
    metadata: { missing },
    ipAddress,
  });
}
