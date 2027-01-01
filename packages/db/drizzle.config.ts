import { defineConfig } from "drizzle-kit";

// Only to generate migrations, which needs no database. They are applied by
// src/cli/migrate.ts, so no address goes here.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./migrations",
});
