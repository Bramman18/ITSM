import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // Migrations run as the schema owner. The application itself connects with
  // DATABASE_URL, a login that is subject to Row-Level Security (CR-0010).
  datasource: {
    url: process.env["DATABASE_ADMIN_URL"] ?? process.env["DATABASE_URL"],
  },
});
