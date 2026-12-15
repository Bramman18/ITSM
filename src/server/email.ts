import "server-only";
import nodemailer from "nodemailer";
import { env } from "@/server/env";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export type EmailResult =
  { delivered: true } | { delivered: false; reason: "not_configured" | "send_failed" };

export function isEmailConfigured(): boolean {
  return Boolean(env.SMTP_USER && env.SMTP_PASSWORD);
}

/**
 * Send a transactional email through SMTP (Gmail by default).
 * Without SMTP credentials the message is logged instead, so local development
 * and tests work without an email account. Never throws.
 */
export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  if (!isEmailConfigured()) {
    console.info(
      `[email:not-configured] To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`,
    );
    return { delivered: false, reason: "not_configured" };
  }

  try {
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    });
    await transport.sendMail({
      from: env.EMAIL_FROM ?? `Nexora <${env.SMTP_USER}>`,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
    return { delivered: true };
  } catch (err) {
    // Log the error type and message only; never the credentials.
    const reason = err instanceof Error ? `${err.name}: ${err.message}` : "unknown error";
    console.error(`[email:send-failed] To: ${message.to} — ${reason}`);
    return { delivered: false, reason: "send_failed" };
  }
}
