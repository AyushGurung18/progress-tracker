import { database } from "./database";
import { boardKey } from "./collection-sources";
import type { BoardSource } from "./collection-sources";

function parseBoard(company: string, website: string): BoardSource {
  const url = new URL(website);
  if (url.protocol !== "https:" || url.username || url.password || url.port) throw new Error("Invalid HTTPS URL");
  const [first, second, third] = url.pathname.split("/").filter(Boolean);
  const host = url.hostname;
  let provider: BoardSource["provider"], slug: string | undefined;
  if (["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(host)) [provider, slug] = ["greenhouse", first];
  else if (host === "boards-api.greenhouse.io" && first === "v1" && second === "boards") [provider, slug] = ["greenhouse", third];
  else if (host === "jobs.ashbyhq.com") [provider, slug] = ["ashby", first];
  else if (host === "api.ashbyhq.com" && first === "posting-api" && second === "job-board") [provider, slug] = ["ashby", third];
  else if (host === "jobs.lever.co") [provider, slug] = ["lever", first];
  else if (host === "api.lever.co" && first === "v0" && second === "postings") [provider, slug] = ["lever", third];
  else if (host === "jobs.smartrecruiters.com") [provider, slug] = ["smartrecruiters", first];
  else if (host === "api.smartrecruiters.com" && first === "v1" && second === "companies") [provider, slug] = ["smartrecruiters", third];
  else throw new Error("Unsupported board");
  if (!slug || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(slug) || !company || company.length > 120) {
    throw new Error("Invalid board registration");
  }
  return { provider, slug, company };
}

export async function registerSources(list: string) {
  const records = list.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!records.length || records.length > 1000) throw new Error("Enter 1 to 1,000 sources.");
  const sources = new Map<string, BoardSource & { id: string }>();
  for (const [index, line] of records.entries()) {
    const separator = line.lastIndexOf(",");
    try {
      if (separator < 1) throw new Error("Missing separator");
      const board = parseBoard(line.slice(0, separator).trim(), line.slice(separator + 1).trim());
      const id = boardKey(board);
      sources.set(id, { ...board, id });
    } catch {
      throw new Error("Line " + (index + 1) + " needs a company and a public Greenhouse, Ashby, Lever, or SmartRecruiters board URL.");
    }
  }

  const sql = database();
  const inserted = await sql`INSERT INTO shortlist.collection_boards (id,provider,slug,company)
    SELECT id,provider,slug,company FROM jsonb_to_recordset(${JSON.stringify([...sources.values()])}::jsonb)
      AS b(id text,provider text,slug text,company text)
    ON CONFLICT (id) DO UPDATE SET enabled=true,company=excluded.company RETURNING id`;
  return inserted.length;
}
