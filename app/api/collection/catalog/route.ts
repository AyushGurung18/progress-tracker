import { database } from "../../../../lib/database";
import { foreignLocation, indiaEligibility, indiaLocation, ncrLocation, remoteLocation, seniorTitle, technicalTitle } from "../../../../lib/ncr-search";

const size = 24;
export async function GET(request: Request) {
  const args = new URL(request.url).searchParams;
  const query = (args.get("q") ?? "").trim().toLowerCase().slice(0, 120);
  const scope = args.get("scope") ?? "matches";
  const region = args.get("region") ?? "all";
  const days = Number(args.get("days") ?? "0");
  const ready = args.get("email") === "1";
  const juniorMid = args.get("juniorMid") === "1";
  const published = args.get("published") === "1";
  const sponsored = args.get("sponsored") === "1";
  const cursor = args.get("cursor") ?? "";
  if (!["all", "ncr", "india", "remote-india", "remote-all", "abroad"].includes(region) || ![0, 7, 30].includes(days)) {
    return Response.json({ error: "Invalid vacancy filters." }, { status: 400 });
  }
  let date: string | null = null, id: string | null = null;
  if (cursor) {
    const [key, timestamp] = cursor.split("|");
    if (!/^[a-f0-9]{64}$/.test(key) || !timestamp || !Number.isFinite(Date.parse(timestamp))) {
      return Response.json({ error: "Invalid catalog cursor." }, { status: 400 });
    }
    id = key;
    date = timestamp;
  }

  try {
    const sql = database();
    const rows = await sql`SELECT j.id, j.title, j.company, j.location, j.url, j.source_date, j.date_label,
        j.sort_at::text AS cursor_date, j.matched, j.email, j.visa_sponsorship, b.provider, b.id AS board,
        CASE WHEN geo.from_india THEN 'india' WHEN geo.remote THEN COALESCE(NULLIF(j.remote_status,''),'unknown') ELSE '' END AS remote_status
      FROM shortlist.collection_jobs j JOIN shortlist.collection_boards b ON j.board_id=b.id
      CROSS JOIN LATERAL (SELECT
        (j.market='india' OR j.location ~* ${indiaLocation}) AS in_india,
        (j.remote_status<>'' OR j.location ~* ${remoteLocation}) AS remote,
        (j.remote_status='india' OR (j.remote_status='' AND j.location ~* ${remoteLocation}
          AND j.location ~* ${indiaEligibility} AND j.location !~* '(except|excluding|only outside)')) AS from_india
      ) geo
      WHERE j.open
        AND (NOT ${region === "ncr"} OR j.location ~* ${ncrLocation})
        AND (NOT ${region === "india"} OR geo.in_india AND j.market<>'abroad')
        AND (NOT ${region === "remote-india"} OR geo.from_india)
        AND (NOT ${region === "remote-all"} OR geo.remote)
        AND (NOT ${region === "abroad"} OR j.visa_sponsorship OR (
          NOT geo.in_india AND NOT geo.remote AND (j.market='abroad' OR j.location ~* ${foreignLocation})
        ))
        AND (NOT ${sponsored} OR j.visa_sponsorship)
        AND (${scope === "all"} OR CASE WHEN ${region === "all"} THEN j.matched ELSE j.title ~* ${technicalTitle} END)
        AND (NOT ${juniorMid} OR j.title !~* ${seniorTitle})
        AND (${days}::int = 0 OR j.source_date BETWEEN now() - make_interval(days => ${days}::int) AND now())
        AND (NOT ${published} OR j.date_label='Published')
        AND (NOT ${ready} OR j.email <> '')
        AND (${query}='' OR position(${query} in lower(concat_ws(' ',j.title,j.company,j.location)))>0)
        AND (${date}::timestamptz IS NULL OR (j.sort_at,j.id) < (${date}::timestamptz,${id}::text))
      ORDER BY j.sort_at DESC,j.id DESC LIMIT ${size + 1}`;
    const page = rows.slice(0, size);
    const last = page.at(-1);
    return Response.json({ rows: page, cursor: rows.length > size && last ? last.id + "|" + last.cursor_date : null },
      { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "Could not load the vacancy catalog." }, { status: 503 }); }
}
