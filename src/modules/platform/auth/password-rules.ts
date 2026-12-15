/**
 * Password rules. Pure and dependency-free, so they can be shared with
 * client components (hashing lives in password.ts, which is server-only).
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON_PASSWORDS = new Set([
  "password1234",
  "password12345",
  "password123456",
  "passwordpassword",
  "123456789012",
  "1234567890123",
  "qwertyuiop12",
  "qwerty123456",
  "iloveyou1234",
  "welcome12345",
  "welcome@1234",
  "admin1234567",
  "administrator",
  "letmein12345",
  "changeme1234",
  "p@ssw0rd1234",
  "password@123",
  "password@1234",
  "abcdefghijkl",
  "nexora123456",
  "nexora@12345",
]);

export type PasswordProblem = "too_short" | "too_long" | "common" | "contains_email";

/** Returns the problems with a proposed password, or an empty list if it is acceptable. */
export function checkPasswordStrength(password: string, email?: string): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) problems.push("too_short");
  if (password.length > PASSWORD_MAX_LENGTH) problems.push("too_long");

  const lower = password.toLowerCase();
  // Known common passwords, or one character repeated (e.g. "aaaaaaaaaaaa").
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(password)) problems.push("common");

  const emailName = email?.split("@")[0]?.toLowerCase();
  if (emailName && emailName.length >= 4 && lower.includes(emailName)) {
    problems.push("contains_email");
  }
  return problems;
}

export const PASSWORD_PROBLEM_MESSAGES: Record<PasswordProblem, string> = {
  too_short: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
  too_long: `Use at most ${PASSWORD_MAX_LENGTH} characters.`,
  common: "This password is too common. Choose something harder to guess.",
  contains_email: "Don't include your email name in the password.",
};
