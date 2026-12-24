import "server-only";
import { io } from "next/cache";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { env } from "@/server/env";
import { getRequestInfo } from "@/server/request-info";
import { writeAudit } from "@/modules/platform/audit/audit";
import {
  ACTION_ACCESS,
  PAGE_ACCESS,
  type Access,
  type ActionKey,
  type PageRoute,
} from "@/modules/platform/rbac/access";
import type { SwitchKey } from "@/modules/platform/features/catalogue";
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
  /** Features and options the active organisation has (US-122). */
  features: ReadonlySet<SwitchKey>;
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
    : { member: false, roles: [], permissions: [], features: new Set<SwitchKey>() };
  // A membership suspended or removed after sign-in no longer counts: the person
  // goes back to choosing an organisation (US-121).
  const tenant = session.tenant && access.member ? session.tenant : null;

  return {
    sessionId: session.id,
    userId: session.userId,
    email: session.user.email,
    displayName: session.user.displayName,
    isPlatformAdmin: session.user.isPlatformAdmin,
    tenant: tenant ? { id: tenant.id, name: tenant.name, slug: tenant.slug } : null,
    roles: access.roles,
    permissions: access.permissions,
    features: access.features,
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
export async function requirePlatformAdmin(target?: string): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isPlatformAdmin) {
    await auditDenied(user, ["platform_admin"], target);
    notFound();
  }
  return user;
}

export type TenantUser = CurrentUser & { tenant: NonNullable<CurrentUser["tenant"]> };

export function hasPermissions(user: CurrentUser, ...required: PermissionKey[]): boolean {
  return user.tenant !== null && required.every((p) => user.permissions.includes(p));
}

/** Whether an option inside a feature is on, to decide what a page shows (US-123). */
export function hasFeature(user: CurrentUser, key: SwitchKey): boolean {
  return user.tenant !== null && user.features.has(key);
}

/**
 * Requires an active tenant and every listed permission. Without a tenant the user
 * is sent home to choose one; without the permission they get "not found" (so other
 * areas are not revealed) and the denial is audited.
 */
export async function requireTenantPermission(...required: PermissionKey[]): Promise<TenantUser> {
  return tenantGuard(required);
}

async function tenantGuard(required: readonly PermissionKey[], target?: string) {
  const user = await requireUser();
  if (!user.tenant) redirect("/app");
  const missing = required.filter((p) => !user.permissions.includes(p));
  if (missing.length > 0) {
    await auditDenied(user, missing, target);
    notFound();
  }
  return user as TenantUser;
}

// ─── Registry-driven guards (US-113) ──────────────────────────
// Pages and server actions call these with their own key; the access rules live in
// `rbac/access.ts`, and tests check every page and action does so.

type Guarded<A> = A extends { kind: "tenant" } ? TenantUser : CurrentUser;
type ProtectedPage = {
  [R in PageRoute]: (typeof PAGE_ACCESS)[R]["kind"] extends "public" ? never : R;
}[PageRoute];
type ProtectedAction = {
  [K in ActionKey]: (typeof ACTION_ACCESS)[K]["kind"] extends "public" ? never : K;
}[ActionKey];

async function enforce(access: Access, target: string): Promise<CurrentUser> {
  switch (access.kind) {
    case "public":
      throw new Error(`${target} is public and needs no guard`);
    case "signed_in":
      return requireUser();
    case "platform_admin":
      return requirePlatformAdmin(target);
    case "tenant":
      return tenantGuard(access.permissions, target);
  }
}

/** Guard for a page; call it first in the page's data-loading component. */
export async function requirePageAccess<R extends ProtectedPage>(
  route: R,
): Promise<Guarded<(typeof PAGE_ACCESS)[R]>> {
  return (await enforce(PAGE_ACCESS[route], route)) as Guarded<(typeof PAGE_ACCESS)[R]>;
}

/** Guard for a server action; call it first in every action, before reading the form. */
export async function requireActionAccess<K extends ProtectedAction>(
  action: K,
): Promise<Guarded<(typeof ACTION_ACCESS)[K]>> {
  return (await enforce(ACTION_ACCESS[action], action)) as Guarded<(typeof ACTION_ACCESS)[K]>;
}

async function auditDenied(user: CurrentUser, missing: string[], target?: string): Promise<void> {
  const { ipAddress } = await getRequestInfo();
  await writeAudit({
    action: "auth.permission_denied",
    tenantId: user.tenant?.id ?? null,
    actorUserId: user.userId,
    metadata: target ? { missing, target } : { missing },
    ipAddress,
  });
}
