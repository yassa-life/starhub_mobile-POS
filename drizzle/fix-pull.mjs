// Runs after `drizzle-kit pull`: repairs what the generator gets wrong and drops its migration
// files, because the migrations in supabase/ are the only ones in use.
import fs from "node:fs";

const file = "drizzle/schema.ts";
let s = fs.readFileSync(file, "utf8")
  .replaceAll(".default(')", ".default('')")
  .replaceAll("[users.id]", "[usersInAuth.id]");
if (!s.includes("const usersInAuth"))
  s = s.replace('export const app = pgSchema("app");',
    '// owned by Supabase Auth; only the id is needed, for the foreign key\nexport const usersInAuth = pgSchema("auth").table("users", { id: uuid().primaryKey().notNull() });\n\n$&');
fs.writeFileSync(file, s);

for (const f of fs.readdirSync("drizzle")) if (/^\d{4}_.*\.sql$/.test(f)) fs.rmSync(`drizzle/${f}`);
fs.rmSync("drizzle/meta", { recursive: true, force: true });
