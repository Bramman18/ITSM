"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionAccess } from "@/modules/platform/auth/current";
import type { ActionKey } from "@/modules/platform/rbac/access";
import {
  cancelInvitation,
  changeMember,
  inviteUser,
  resendInvitation,
  setMemberRoles,
} from "@/modules/platform/users/service";
import { endMemberSessions } from "@/modules/platform/auth/sessions";
import { getRequestInfo } from "@/server/request-info";

/** Re-check the caller's tenant and permissions inside every action. */
async function actor(action: Extract<ActionKey, `people.${string}`>) {
  const user = await requireActionAccess(action);
  const { ipAddress } = await getRequestInfo();
  return { tenantId: user.tenant.id, actor: { actorUserId: user.userId, ipAddress } };
}

// ─── Invite ───────────────────────────────────────────────────

export interface InviteState {
  error?: string;
  fieldErrors?: Partial<Record<"displayName" | "email" | "roles", string>>;
  values?: { displayName: string; email: string; roles: string[] };
}

const InviteInput = z.object({
  displayName: z.string().trim().min(2, "Enter the person's name.").max(120),
  email: z.email("Enter a valid email address.").max(320),
  roles: z.array(z.string().max(64)).min(1, "Choose at least one role.").max(20),
});

export async function inviteAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const { tenantId, actor: who } = await actor("people.invite");
  const values = {
    displayName: String(formData.get("displayName") ?? ""),
    email: String(formData.get("email") ?? "").trim(),
    roles: formData.getAll("roles").map(String),
  };

  const parsed = InviteInput.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: InviteState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof NonNullable<InviteState["fieldErrors"]>;
      fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors, values };
  }

  const result = await inviteUser(
    {
      tenantId,
      email: parsed.data.email,
      displayName: parsed.data.displayName,
      roleKeys: parsed.data.roles,
    },
    who,
  );
  if (!result.ok) {
    const messages = {
      already_member: { email: "This person is already a member of your organisation." },
      no_roles: { roles: "Choose at least one role." },
      unknown_role: { roles: "One of the chosen roles no longer exists. Reload the page." },
    } as const;
    return { fieldErrors: messages[result.error], values };
  }
  redirect(`/app/people/${result.userId}?invited=${result.emailDelivered ? "sent" : "not-sent"}`);
}

// ─── Roles ────────────────────────────────────────────────────

export interface RolesState {
  error?: string;
  saved?: boolean;
}

const RolesInput = z.object({
  userId: z.uuid(),
  roles: z.array(z.string().max(64)).max(20),
});

export async function setRolesAction(_prev: RolesState, formData: FormData): Promise<RolesState> {
  const { tenantId, actor: who } = await actor("people.setRoles");
  const parsed = RolesInput.safeParse({
    userId: formData.get("userId"),
    roles: formData.getAll("roles").map(String),
  });
  if (!parsed.success) return { error: "Invalid request." };

  const result = await setMemberRoles(
    { tenantId, userId: parsed.data.userId, roleKeys: parsed.data.roles },
    who,
  );
  if (!result.ok) {
    const messages = {
      not_found: "This person is no longer a member of your organisation.",
      no_roles: "Everyone needs at least one role.",
      unknown_role: "One of the chosen roles no longer exists. Reload the page.",
      last_admin:
        "This is the only active Organisation Administrator. Make someone else an administrator first.",
    } as const;
    return { error: messages[result.error] };
  }
  // Re-render the page so the history and the checkboxes show what was saved.
  refresh();
  return { saved: true };
}

// ─── Pending invitations ──────────────────────────────────────

const MemberInput = z.object({ userId: z.uuid() });

export async function resendInvitationAction(formData: FormData): Promise<void> {
  const { tenantId, actor: who } = await actor("people.resendInvitation");
  const { userId } = MemberInput.parse({ userId: formData.get("userId") });
  const result = await resendInvitation({ tenantId, userId }, who);
  const flag = !result.ok ? "failed" : result.emailDelivered ? "sent" : "not-sent";
  redirect(`/app/people/${userId}?resent=${flag}`);
}

export async function cancelInvitationAction(formData: FormData): Promise<void> {
  const { tenantId, actor: who } = await actor("people.cancelInvitation");
  const { userId } = MemberInput.parse({ userId: formData.get("userId") });
  const result = await cancelInvitation({ tenantId, userId }, who);
  if (!result.ok) redirect(`/app/people/${userId}?cancel=failed`);
  redirect("/app/people?cancelled=1");
}

// ─── Suspend, reactivate, remove (US-121) ─────────────────────

export interface MemberChangeState {
  error?: string;
}

const ChangeInput = z.object({
  userId: z.uuid(),
  change: z.enum(["suspend", "reactivate", "remove"]),
  reason: z.string().trim().min(5, "Give a reason of at least 5 characters.").max(500),
});

export async function changeMemberAction(
  _prev: MemberChangeState,
  formData: FormData,
): Promise<MemberChangeState> {
  const { tenantId, actor: who } = await actor("people.changeMember");
  const parsed = ChangeInput.safeParse({
    userId: formData.get("userId"),
    change: formData.get("change"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues.find((i) => i.path[0] === "reason")?.message ?? "Invalid request.",
    };
  }

  const result = await changeMember({ tenantId, ...parsed.data }, who);
  if (!result.ok) {
    const messages = {
      not_found: "This person is no longer a member of your organisation.",
      invalid_state: "This person's status has changed. Reload the page.",
      self: "You cannot suspend or remove yourself. Ask another administrator.",
      last_admin:
        "This is the only active Organisation Administrator. Make someone else an administrator first.",
    } as const;
    return { error: messages[result.error] };
  }
  if (parsed.data.change === "remove") redirect("/app/people?removed=1");
  redirect(`/app/people/${parsed.data.userId}?changed=${parsed.data.change}`);
}

// ─── Sessions (US-110) ────────────────────────────────────────

export async function endSessionsAction(formData: FormData): Promise<void> {
  const { tenantId, actor: who } = await actor("people.endSessions");
  const { userId } = MemberInput.parse({ userId: formData.get("userId") });
  const result = await endMemberSessions({ tenantId, userId }, who);
  redirect(`/app/people/${userId}?sessions=${result.ok ? result.ended : "failed"}`);
}
