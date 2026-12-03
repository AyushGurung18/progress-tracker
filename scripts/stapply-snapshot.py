"""Export recent hiring metadata from the public Stapply Parquet snapshot."""
import argparse
import datetime as dt
import json
from pathlib import Path

import duckdb


FEED = "https://storage.stapply.ai/jobs/v1/all.parquet"
NCR = r"(^|[^a-z])(delhi|gurgaon|gurugram|noida|ghaziabad|faridabad|manesar|bahadurgarh|gautam buddha nagar)([^a-z]|$)|^ncr$"
INDIA = NCR + r"|(^|[^a-z])(india|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|kolkata|ahmedabad|kochi|jaipur|chandigarh|mohali|indore|lucknow)([^a-z]|$)"
REMOTE = r"(^|[^a-z])(remote|work from home|wfh)([^a-z]|$)"
WORLDWIDE = r"(^|[^a-z])(worldwide|globally|global remote|work from anywhere|remote[ ,–-]+anywhere)([^a-z]|$)"
EXCLUDED = r"(except|excluding|only outside|hybrid)"
TECH = r"(^|[^a-z])(software|sde|front[- ]?end|back[- ]?end|full[- ]?stack|application developer|web developer|react|node[.]?js|python|typescript|platform engineer|cloud engineer|devops|site reliability|data engineer|data scientist|machine learning|ai engineer|applied ai|systems engineer)([^a-z]|$)"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("snapshot", type=dt.date.fromisoformat, help="Date displayed on the Stapply dataset page")
    parser.add_argument("--parquet", nargs="+", default=[FEED], help="Public snapshot URL or local Parquet files")
    parser.add_argument("--limit", type=int, default=180_000)
    args = parser.parse_args()
    if not 1 <= args.limit <= 200_000:
        parser.error("Use an export limit between 1 and 200,000.")
    db = duckdb.connect(config={"threads": 4})
    db.execute("SET TimeZone='UTC'")
    if any(path.startswith("https://") for path in args.parquet):
        db.execute("INSTALL httpfs")
        db.execute("LOAD httpfs")

    db.read_parquet(args.parquet, union_by_name=True).create_view("feed")
    print(f"Reading recent postings from the {args.snapshot} snapshot...", flush=True)
    export_sql = """
        WITH dated AS (
          SELECT global_id AS id, company, ats_type AS source_slug, title, coalesce(location, '') AS location,
            try_cast(posted_at AS TIMESTAMPTZ) AS published,
            upper(coalesce(country_iso, '')) AS country,
            coalesce(is_remote, false) AS source_remote,
            lower(coalesce(workplace_type, '')) AS workplace,
            CASE WHEN starts_with(apply_url, 'https://') THEN apply_url ELSE url END AS apply_url
          FROM feed
          WHERE NOT coalesce(is_stale, false)
            AND try_cast(fetched_at AS DATE) BETWEEN ? AND ?
            AND (try_cast(application_deadline AS DATE) IS NULL OR try_cast(application_deadline AS DATE) >= ?)
        ), eligible AS (
          SELECT *, country = 'IN' OR regexp_matches(location, ?, 'i') AS india,
            regexp_matches(location, ?, 'i') AS ncr,
            (source_remote OR regexp_matches(location, ?, 'i')) AND workplace NOT LIKE '%hybrid%'
              AND NOT regexp_matches(location, '(^|[^a-z])hybrid([^a-z]|$)', 'i') AS remote,
            regexp_matches(title, ?, 'i') AS technical
          FROM dated
          WHERE published >= ?::DATE AND published < ?::DATE + INTERVAL 1 DAY
            AND starts_with(apply_url, 'https://') AND length(apply_url) <= 2048
            AND trim(company) <> '' AND trim(title) <> ''
        ), ranked AS (
          SELECT *, CASE WHEN ncr AND technical THEN 0 WHEN ncr THEN 1
            WHEN india AND technical THEN 2 WHEN india THEN 3
            WHEN remote AND regexp_matches(location, ?, 'i') AND NOT regexp_matches(location, ?, 'i') THEN 4
            WHEN technical AND NOT remote THEN 5 ELSE 6 END AS priority
          FROM eligible
        )
        SELECT id, source_slug, company, title, apply_url, location, country, remote,
          strftime(published, '%Y-%m-%dT%H:%M:%SZ') AS published
        FROM ranked WHERE priority < 6
        QUALIFY row_number() OVER (PARTITION BY apply_url ORDER BY priority, published DESC, id) = 1
        ORDER BY priority, published DESC, id
        LIMIT ?
    """
    window = args.snapshot - dt.timedelta(days=29)
    fetch_start = args.snapshot - dt.timedelta(days=3)
    rows = db.execute(export_sql, [
        fetch_start, args.snapshot, args.snapshot, INDIA, NCR, REMOTE, TECH,
        window, args.snapshot, WORLDWIDE, EXCLUDED, args.limit,
    ]).fetchall()
    if not rows:
        raise RuntimeError("The snapshot yielded no recent eligible rows.")
    temporary = args.output.with_suffix(".partial")
    keys = ("id", "source_slug", "company", "title", "apply_url", "location", "country", "remote", "published")
    with temporary.open("w", encoding="utf-8") as output:
        for row in rows:
            output.write(json.dumps(dict(zip(keys, row)), ensure_ascii=False) + "\n")
    temporary.replace(args.output)
    print(f"Exported {len(rows):,} dated postings to {args.output}.", flush=True)


if __name__ == "__main__":
    main()
