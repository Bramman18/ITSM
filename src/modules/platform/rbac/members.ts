import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { PermissionKey } from "./catalogue";

/** Members who can act now and hold every permission, through any of their roles. */
export function ableMember(...permissions: PermissionKey[]): Prisma.MembershipWhereInput {
  return {
    status: "ACTIVE",
    user: { status: "ACTIVE" },
    AND: permissions.map((key) => ({
      roles: { some: { role: { permissions: { some: { permission: { key } } } } } },
    })),
  };
}
