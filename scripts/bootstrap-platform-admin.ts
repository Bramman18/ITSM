/**
 * Create (or refresh) a platform super administrator and send them a
 * single-use link to choose their own password. Never accepts a password.
 *
 *   npm run platform:bootstrap -- --email you@example.com --name "Your Name"
 */
import { parseArgs } from "node:util";
import { bootstrapPlatformAdmin } from "@/modules/platform/auth/service";
import { db } from "@/server/db";

async function main() {
  const { values } = parseArgs({
    options: { email: { type: "string" }, name: { type: "string" } },
  });
  if (!values.email || !values.name) {
    console.error('Usage: npm run platform:bootstrap -- --email <email> --name "<name>"');
    process.exitCode = 1;
    return;
  }

  const result = await bootstrapPlatformAdmin({ email: values.email, displayName: values.name });

  console.log(`\nPlatform super administrator ready: ${values.email}`);
  if (result.email.delivered) {
    console.log("A set-up link has been emailed.");
  } else if (result.email.reason === "not_configured") {
    console.log(
      "Email is not configured (SMTP_USER / SMTP_PASSWORD), so the link was not emailed.",
    );
  } else {
    console.log("Sending the email failed (see the error above).");
  }
  console.log(`\nSet-up link (single use, expires in 7 days):\n${result.link}\n`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
