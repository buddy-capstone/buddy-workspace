import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

// Fixed local container name: never connects to a linked or remote database.
const replaySeed = process.argv.includes("--replay-seed")
  ? readFileSync(new URL("../supabase/seed.sql", import.meta.url), "utf8")
  : "";
const sql = replaySeed + "\n" + readFileSync(new URL("../supabase/tests/bootstrap.sql", import.meta.url), "utf8");
const result = spawnSync("docker", [
  "exec", "-i", "supabase_db_buddy-workspace",
  "psql", "--no-psqlrc", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1",
], { input: sql, encoding: "utf8" });
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
