import "server-only";
import { headers } from "next/headers";

export interface RequestInfo {
  ipAddress: string | null;
  userAgent: string | null;
}

/**
 * Client IP and user agent for audit records. Behind the AWS load balancer the
 * client IP is the first entry of X-Forwarded-For.
 */
export async function getRequestInfo(): Promise<RequestInfo> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ipAddress: forwarded || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent")?.slice(0, 500) ?? null,
  };
}
