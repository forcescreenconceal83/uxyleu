"""Company lists by SIC code for step 6 from the SEC's nightly bulk file (docs/decisions.md,
"Step 6: company lists by SIC code"). Dev-time only: the app reads data/peers/sic-lists.json.

  npm run data:sic-lists-bulk            (python -I scripts/sic-lists-bulk.py)

Downloads https://www.sec.gov/Archives/edgar/daily-index/bulkdata/submissions.zip (~1.6 GB, one
request, SEC_USER_AGENT from the environment or .env.local) into a new temporary folder, reads it
entry by entry without extracting, and keeps a company when it has a SIC code AND (a ticker OR a
10-K / 10-K/A among its recent filings): filings.recent holds only the last 1,000 filings, so a
large filer's last 10-K can sit in the overflow files; step 6 checks each candidate's 10-K anyway.
Every SIC code is written (a code absent from the file has no such company). Before replacing the
lists read from EDGAR's company search, it compares them, and checks that some known companies are
in their code's list. Deletes the zip at the end.
"""

import datetime
import email.utils
import json
import os
import re
import shutil
import sys
import tempfile
import time
import urllib.request
import zipfile

URL = "https://www.sec.gov/Archives/edgar/daily-index/bulkdata/submissions.zip"
OUT = "data/peers/sic-lists.json"
FRAMES = "data/cache/peers-frame"
# NVIDIA's current peers, then the demo and benchmark companies.
CHECK = ["NVDA", "AVGO", "INTC", "MU", "AMD", "JBL", "MSFT", "GOOGL", "META", "ORCL", "ADBE", "ABNB", "SBUX", "MCD", "AAPL"]
TEN_K = {"10-K", "10-K/A"}


def user_agent() -> str:
    ua = os.environ.get("SEC_USER_AGENT", "").strip()
    if not ua and os.path.exists(".env.local"):
        for line in open(".env.local", encoding="utf8"):
            m = re.match(r"\s*SEC_USER_AGENT\s*=\s*(.*)\s*$", line)
            if m:
                ua = m.group(1).strip().strip("\"'")
    if not ua:
        sys.exit("SEC_USER_AGENT is not set (environment or .env.local).")
    return ua


def download(folder: str) -> tuple[str, str, float, int]:
    path = os.path.join(folder, "submissions.zip")
    req = urllib.request.Request(URL, headers={"User-Agent": user_agent(), "Accept-Encoding": "identity"})
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=120) as res, open(path, "wb") as f:
        modified = res.headers.get("Last-Modified")
        total = int(res.headers.get("Content-Length") or 0)
        done, last = 0, t0
        while chunk := res.read(8 * 1024 * 1024):
            f.write(chunk)
            done += len(chunk)
            if time.time() - last > 15:
                last = time.time()
                print(f"  {done / 1e6:,.0f} / {total / 1e6:,.0f} MB, {done / 1e6 / (last - t0):.1f} MB/s", flush=True)
    stored_on = email.utils.parsedate_to_datetime(modified).date().isoformat() if modified else datetime.date.today().isoformat()
    return path, stored_on, time.time() - t0, done


def read_lists(path: str) -> tuple[dict[str, list[int]], dict[str, tuple[int, str]], int, float]:
    t0 = time.time()
    by_sic: dict[str, set[int]] = {}
    tickers: dict[str, tuple[int, str]] = {}
    seen = 0
    with zipfile.ZipFile(path) as z:
        for info in z.infolist():
            name = info.filename
            if not re.fullmatch(r"CIK\d{10}\.json", name):
                continue  # the -submissions-NNN overflow files
            seen += 1
            try:
                d = json.loads(z.read(info))
            except ValueError:
                continue
            sic = str(d.get("sic") or "").strip()
            if not re.fullmatch(r"\d{4}", sic):
                continue
            forms = ((d.get("filings") or {}).get("recent") or {}).get("form") or []
            tk = [t for t in (d.get("tickers") or []) if t]
            if not tk and not TEN_K.intersection(forms):
                continue
            cik = int(name[3:13])
            by_sic.setdefault(sic, set()).add(cik)
            for t in tk:
                tickers[t.upper()] = (cik, sic)
            if seen % 100_000 == 0:
                print(f"  {seen:,} companies read, {time.time() - t0:.0f} s", flush=True)
    return {s: sorted(c) for s, c in sorted(by_sic.items())}, tickers, seen, time.time() - t0


def revenue_ciks() -> set[int]:
    """CIKs with a revenue figure in the cached CY frames (step 6's ranking needs one)."""
    out: set[int] = set()
    if not os.path.isdir(FRAMES):
        return out
    for f in os.listdir(FRAMES):
        try:
            rows = json.load(open(os.path.join(FRAMES, f), encoding="utf8"))["value"]
        except (ValueError, KeyError):
            continue
        out.update(int(r["cik"]) for r in rows)
    return out


def main() -> None:
    folder = tempfile.mkdtemp(prefix="footnote-sic-bulk-")
    print(f"downloading {URL} into {folder}", flush=True)
    path, stored_on, dl_s, size = download(folder)
    print(f"downloaded {size:,} bytes in {dl_s:.0f} s ({size / 1e6 / max(dl_s, 0.001):.1f} MB/s); file of {stored_on}", flush=True)
    lists, tickers, seen, read_s = read_lists(path)
    kept = sum(len(c) for c in lists.values())
    print(f"read {seen:,} companies in {read_s:.0f} s; kept {kept:,} in {len(lists):,} SIC codes", flush=True)

    old = json.load(open(OUT, encoding="utf8"))
    revenue = revenue_ciks()
    print(f"\ncomparison with the lists read from EDGAR's company search ({len(revenue):,} CIKs with revenue in the cached frames):")
    missing_total = 0
    for sic, l in sorted(old["lists"].items()):
        new = set(lists.get(sic, []))
        old_set = set(l["ciks"])
        missing = sorted(c for c in old_set - new if c in revenue)
        missing_total += len(missing)
        print(f"  {sic}: company search {len(old_set):>4} (stored {l['storedOn']}{', recheck' if l.get('recheck') else ''}) · bulk {len(new):>4} · in both {len(old_set & new):>4} · with revenue but not in bulk: {missing or 'none'}")
    print(f"  companies with revenue missing from the bulk lists: {missing_total}")

    print("\nknown companies:")
    absent = []
    for t in CHECK:
        if t not in tickers:
            absent.append(t)
            print(f"  {t:<6} not found by ticker")
            continue
        cik, sic = tickers[t]
        ok = cik in set(lists.get(sic, []))
        absent += [] if ok else [t]
        print(f"  {t:<6} CIK {cik:>8} · SIC {sic} · {'in' if ok else 'NOT in'} the {sic} list ({len(lists.get(sic, []))} companies)")

    out = {
        "schema": "footnote.sic-lists.v1",
        "source": f"SEC bulk submissions file ({URL}, built {stored_on}): every company with a SIC code and a ticker or a recent 10-K; written by npm run data:sic-lists-bulk",
        "sourceLabel": "the SEC's bulk submissions file",
        "coversAllCodes": True,
        "storedOn": stored_on,
        "groups": sorted({s[:3] for s in lists}),
        "lists": {s: {"ciks": c, "storedOn": stored_on, "complete": True} for s, c in lists.items()},
    }
    with open(OUT, "w", encoding="utf8", newline="\n") as f:
        json.dump(out, f, separators=(",", ":"))
        f.write("\n")
    print(f"\nwrote {OUT}: {os.path.getsize(OUT):,} bytes, {len(lists):,} codes, {kept:,} companies")
    shutil.rmtree(folder)
    print(f"deleted {folder}")
    if absent:
        sys.exit(f"not in their code's list: {', '.join(absent)}")


if __name__ == "__main__":
    main()
