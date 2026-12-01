"""Export recent job metadata from a daily Open-Apply Parquet snapshot."""
import argparse
import concurrent.futures
import datetime as dt
import json
from pathlib import Path
import shutil
import tempfile
import urllib.request

import duckdb


REPO = "edwarddgao/open-apply-jobs"
HUB = "https://huggingface.co"
ATS = {"ashby", "gem", "greenhouse", "lever", "rippling", "smartrecruiters", "workday"}


def tree(path, recursive=False):
    params = "?limit=1000&recursive=" + ("true" if recursive else "false")
    with urllib.request.urlopen(f"{HUB}/api/datasets/{REPO}/tree/main/{path}{params}", timeout=30) as response:
        return json.load(response)


def download(snapshot):
    root = Path(tempfile.gettempdir()) / f"shortlist-openapply-{snapshot}"
    root.mkdir(exist_ok=True)
    files = []
    for row in tree(f"data/date={snapshot}", recursive=True):
        path = row["path"]
        if row["type"] == "file" and path.endswith(".parquet"):
            source, filename = path.split("/source=", 1)[1].split("/")
            if source in ATS and filename.startswith("part-"):
                files.append((source, filename, path, row["size"]))
    if {item[0] for item in files} != ATS:
        raise RuntimeError("The snapshot is missing one or more ATS partitions.")

    def fetch(item):
        source, filename, path, size = item
        destination = root / f"{source}-{filename}"
        if not destination.exists() or destination.stat().st_size != size:
            temporary = destination.with_suffix(".download")
            url = f"{HUB}/datasets/{REPO}/resolve/main/{path}"
            with urllib.request.urlopen(url, timeout=90) as response, temporary.open("wb") as file:
                shutil.copyfileobj(response, file, length=1024 * 1024)
            if temporary.stat().st_size != size:
                raise RuntimeError(f"Download size mismatch for {source}")
            temporary.replace(destination)
        return str(destination)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        return list(pool.map(fetch, files))


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--snapshot", type=dt.date.fromisoformat)
    parser.add_argument("--limit", type=int, default=220_000)
    args = parser.parse_args()
    if not 1 <= args.limit <= 500_000:
        parser.error("Use a positive export limit up to 500,000 postings.")
    snapshot = args.snapshot
    if snapshot is None:
        snapshot = max(dt.date.fromisoformat(row["path"].split("date=", 1)[1])
                       for row in tree("data") if row["type"] == "directory" and "/date=" in row["path"])

    db = duckdb.connect()
    db.execute("SET TimeZone='UTC'")
    db.read_parquet(download(snapshot), union_by_name=True).create_view("postings")
    # Use the actual posting timestamp. The snapshot repeats many open jobs from earlier days.
    ncr = r"(^|[^a-z])(delhi|gurugram|gurgaon|noida|ghaziabad|faridabad|manesar|bahadurgarh)([^a-z]|$)|^ncr *$|(^|[^a-z])ncr[ ,.-]+india([^a-z]|$)"
    india = ncr + r"|(^|[^a-z])(india|ind|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|kolkata|ahmedabad|kochi|cochin|jaipur|chandigarh|indore|lucknow|coimbatore|gurugram|nagpur)([^a-z]|$)"
    software = r"software|front[- ]?end|back[- ]?end|full[- ]?stack|machine learning|data engineer|react|typescript|python|platform engineer|devops|site reliability|ai engineer"
    worldwide = r"worldwide|global remote|anywhere in the world|remote[^a-z]+anywhere$|^anywhere$"
    start = snapshot - dt.timedelta(days=29)
    end = snapshot + dt.timedelta(days=1)
    db.execute(f"""
        CREATE TEMP TABLE recent AS
        SELECT id, source_slug, title, apply_url,
          trim(array_to_string(list_slice(locations, 1, 20), ' · ')) AS location,
          COALESCE(remote, false) AS remote, TRY_CAST(posted_at AS TIMESTAMPTZ) AS published
        FROM postings
        WHERE TRY_CAST(posted_at AS TIMESTAMPTZ) >= TIMESTAMPTZ '{start} 00:00:00+00'
          AND TRY_CAST(posted_at AS TIMESTAMPTZ) < TIMESTAMPTZ '{end} 00:00:00+00'
          AND starts_with(apply_url, 'https://') AND length(trim(title)) > 0
    """)
    details = db.execute("SELECT count(*), count(DISTINCT apply_url) FROM recent").fetchone()
    print(f"Snapshot {snapshot}: {details[0]:,} recent records, {details[1]:,} distinct source URLs", flush=True)
    target = literal(args.output.resolve().as_posix())
    db.execute(f"""
        COPY (
          SELECT id, source_slug, title, apply_url, location, remote, published
          FROM recent
          QUALIFY row_number() OVER (PARTITION BY apply_url ORDER BY published DESC, id) = 1
          ORDER BY CASE
             WHEN regexp_matches(lower(location), {literal(ncr)}) THEN 0
             WHEN regexp_matches(lower(location), {literal(india)}) THEN 1
             WHEN remote AND regexp_matches(lower(location), {literal(worldwide)}) THEN 2
             WHEN regexp_matches(lower(title), {literal(software)}) THEN 3
             ELSE 4 END, published DESC, id
          LIMIT {args.limit}
        ) TO {target} (FORMAT JSON)
    """)
    print(f"Exported {min(details[1], args.limit):,} rows to {args.output}", flush=True)


if __name__ == "__main__":
    main()
