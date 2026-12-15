/**
 * Create or refresh the database login the application uses (CR-0010).
 *
 *   npm run db:app-user
 *
 * Reads the login name and password from DATABASE_URL and connects with
 * DATABASE_ADMIN_URL (the account that owns the schema and runs migrations).
 * The login gets only the privileges of the "nexora_app" role, which is not a
 * superuser and does not bypass Row-Level Security. Run it after `npm run db:deploy`.
 */
import { Client } from "pg";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See .env.example.`);
  return value;
}

async function main() {
  const app = new URL(required("DATABASE_URL"));
  const admin = new URL(required("DATABASE_ADMIN_URL"));
  const login = decodeURIComponent(app.username);
  const password = decodeURIComponent(app.password);

  if (!/^[a-z_][a-z0-9_]*$/.test(login)) throw new Error(`Unsupported login name: ${login}`);
  if (login === decodeURIComponent(admin.username)) {
    throw new Error(
      "DATABASE_URL must use its own login, not the admin account: the admin account bypasses Row-Level Security.",
    );
  }
  if (password.length < 16)
    throw new Error("The application login password must be at least 16 characters.");

  admin.searchParams.delete("schema");
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [login]);
    // Identifiers cannot be bound parameters; the name was checked above and the
    // password is quoted by PostgreSQL itself.
    const { rows } = await client.query("SELECT quote_literal($1) AS pw", [password]);
    const verb = exists.rowCount ? "ALTER" : "CREATE";
    await client.query(
      `${verb} ROLE ${login} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD ${rows[0].pw}`,
    );
    await client.query(`GRANT nexora_app TO ${login}`);
    console.log(`Application login "${login}" ${exists.rowCount ? "updated" : "created"}.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
