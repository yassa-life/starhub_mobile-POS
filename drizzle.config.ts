import { defineConfig } from "drizzle-kit";

process.loadEnvFile(".env.local");

// Supabase migrations own the structure (RLS, functions, triggers): use `db:pull` and `db:studio`, never `drizzle-kit push`.
export default defineConfig({
  dialect: "postgresql",
  schema: "./drizzle/schema.ts",
  out: "./drizzle",
  schemaFilter: ["public", "app", "inventory", "orders"],
  dbCredentials: { url: process.env.DATABASE_URL! },
});
