import { readdir, readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) {
  console.error("Set DATABASE_URL_UNPOOLED to the direct Neon connection before running migrations.");
  process.exit(1);
}

try {
  const sql = neon(url);
  const directory = new URL("../db/", import.meta.url);
  const files = (await readdir(directory)).filter(name => /^\d+_.+\.sql$/.test(name)).sort();
  for (const file of files) {
    const migration = await readFile(new URL(file, directory), "utf8");
    const statements = migration.split(";").map(statement => statement.trim()).filter(Boolean);
    await sql.transaction(statements.map(statement => sql.query(statement)));
    console.log("Applied " + file);
  }
} catch (error) {
  console.error("Neon migration failed.", error.code || error.name);
  process.exitCode = 1;
}
