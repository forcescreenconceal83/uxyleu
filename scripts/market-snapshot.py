# 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"""Dated market-data snapshots for step 5 (docs/decisions.md, "Step 5"). Dev-time only:
the app reads the JSON it writes and never fetches these sites at runtime.

  python3 -m venv /tmp/venv && /tmp/venv/bin/pip install xlrd
  SEC_USER_AGENT="Footnote research (<group email>)" /tmp/venv/bin/python -I scripts/market-snapshot.py <download dir> [erp] [betas] [dgs10] [float]

Writes data/market/damodaran-erp.json, data/market/damodaran-betas-<year>.json,
data/market/dgs10.json and test/fixtures/roic/public-float.json.
"""

import datetime
import html
import json
import os
import re
import sys
import urllib.request

import xlrd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "market")
TODAY = datetime.date.today().isoformat()

ERP_URL = "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/histimpl.html"
BETAS_PAGE = "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/Betas.html"
# betasYY.xls holds the data Damodaran published in January of YY+1 (its "Date updated" cell).
BETA_FILES = {
    2015: "https://pages.stern.nyu.edu/~adamodar/pc/archives/betas14.xls",
    2016: "https://pages.stern.nyu.edu/~adamodar/pc/archives/betas15.xls",
    2024: "https://pages.stern.nyu.edu/~adamodar/pc/archives/betas23.xls",
    2025: "https://pages.stern.nyu.edu/~adamodar/pc/archives/betas24.xls",
    2026: "https://pages.stern.nyu.edu/~adamodar/pc/datasets/betas.xls",
}
FRED_CSV = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10&cosd=2013-01-01"
# Fiscal-year ends of the demo and reference runs (the offline fallback when FRED is unreachable).
# NVIDIA FY2014/15, Symantec FY2014/15, Apple FY2023/24, Starbucks FY2023/24, Airbnb FY2022/23, PTC FY2023/24
# (PTC's FY2023 end, 2023-09-30, is also Apple's).
DGS10_DATES = ["2014-01-26", "2014-03-28", "2015-01-25", "2015-04-03", "2022-12-31", "2023-09-30", "2023-10-01", "2023-12-31", "2024-09-28", "2024-09-29", "2024-09-30"]
FLOAT_RUNS = [
    ("NVIDIA", 1045810, "0001045810-15-000036"),
    ("Symantec", 849399, "0000849399-15-000007"),
    ("Apple", 320193, "0000320193-24-000123"),
    ("Starbucks", 829224, "0000829224-24-000057"),
]


def fetch(url, path, headers=None):
    if not os.path.exists(path):
        req = urllib.request.Request(url, headers=headers or {"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as r, open(path, "wb") as f:
            f.write(r.read())
    return path


def write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(obj, f, indent=1)
        f.write("\n")
    print("wrote", os.path.relpath(path, ROOT))


def pct(s):
    s = s.strip()
    return round(float(s.rstrip("%")) / 100, 6) if s.endswith("%") else None


def erp(dl):
    text = open(fetch(ERP_URL, os.path.join(dl, "histimpl.html")), encoding="latin-1").read()
    values = []
    for row in re.findall(r"<tr.*?</tr>", text, re.S):
        cells = [html.unescape(re.sub(r"<[^>]*>", "", c, flags=re.S)).strip() for c in re.findall(r"<td.*?</td>", row, re.S)]
        if len(cells) >= 9 and re.fullmatch(r"\d{4}", cells[0]) and pct(cells[8]) is not None:
            values.append({"year": int(cells[0]), "asOf": f"{cells[0]}-12-31", "erpFcfe": pct(cells[8]), "tbond": pct(cells[6])})
    write(os.path.join(OUT, "damodaran-erp.json"), {
        "source": "Aswath Damodaran, Historical Implied Equity Risk Premiums for the S&P 500 (histimpl), NYU Stern",
        "url": ERP_URL,
        "retrieved": TODAY,
        "note": "Implied ERP (FCFE) at each year end, published in early January of the following year. T.Bond rate: the 10-year Treasury at the same date.",
        "values": values,
    })


def excel_date(v):
    return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(v))).isoformat()


def betas(dl):
    for year, url in BETA_FILES.items():
        book = xlrd.open_workbook(fetch(url, os.path.join(dl, f"betas-{year}.xls")))
        sh = book.sheet_by_name("Industry Averages") if "Industry Averages" in book.sheet_names() else book.sheet_by_index(0)
        rows = [[c.value for c in sh.row(r)] for r in range(sh.nrows)]
        updated = excel_date(next(r[1] for r in rows if str(r[0]).startswith("Date updated")))
        head = next(i for i, r in enumerate(rows) if str(r[0]).strip() in ("Industry", "Industry Name"))
        cols = [str(c).strip().lower() for c in rows[head]]
        at = lambda name: next(i for i, c in enumerate(cols) if c.startswith(name))
        ix = {"firms": at("number of firms"), "beta": at("beta"), "de": at("d/e"), "tax": at("tax rate") if any(c.startswith("tax rate") for c in cols) else at("effective tax"), "bu": cols.index("unlevered beta"), "cash": at("cash/firm"), "buCash": at("unlevered beta corrected")}
        industries = []
        for r in rows[head + 1:]:
            name = str(r[0]).strip()
            if not name or not isinstance(r[ix["buCash"]], float):
                continue
            industries.append({"industry": name, "firms": int(r[ix["firms"]]), "beta": r[ix["beta"]], "deRatio": r[ix["de"]], "taxRate": r[ix["tax"]], "unleveredBeta": r[ix["bu"]], "cashFirmValue": r[ix["cash"]], "unleveredBetaCash": r[ix["buCash"]]})
        assert int(updated[:4]) == year, (year, updated)
        write(os.path.join(OUT, f"damodaran-betas-{year}.json"), {
            "source": "Aswath Damodaran, Betas by Sector (US), NYU Stern",
            "url": BETAS_PAGE,
            "file": url,
            "dataDate": updated,
            "label": f"January {year} data",
            "retrieved": TODAY,
            "note": "Unlevered beta corrected for cash = unlevered beta / (1 − cash / firm value); D/E includes lease debt.",
            "industries": industries,
        })


def dgs10(dl):
    lines = open(fetch(FRED_CSV, os.path.join(dl, "dgs10.csv")), encoding="utf-8").read().splitlines()[1:]
    obs = [(d, float(v) / 100) for d, v in (l.split(",") for l in lines) if v not in (".", "")]
    out = []
    for date in DGS10_DATES:
        d, rate = [o for o in obs if o[0] <= date][-1]
        # Each value with the observation it comes from (public CSV, no API key) and when it was read.
        out.append({"fiscalYearEnd": date, "date": d, "rate": round(rate, 6), "url": f"https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10&cosd={d}&coed={d}", "retrieved": TODAY})
    write(os.path.join(OUT, "dgs10.json"), {
        "source": "Board of Governors of the Federal Reserve System, 10-Year Treasury Constant Maturity (DGS10), via FRED",
        "url": "https://fred.stlouisfed.org/series/DGS10",
        "retrieved": TODAY,
        "note": "The last observation on or before each fiscal-year end. Offline fallback: the desk asks the FRED route first.",
        "values": out,
    })


def public_float(dl):
    ua = os.environ.get("SEC_USER_AGENT")
    if not ua:
        sys.exit("SEC_USER_AGENT is not set")
    out = []
    for company, cik, accession in FLOAT_RUNS:
        path = fetch(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json", os.path.join(dl, f"cf-{cik}.json"), {"User-Agent": ua})
        dei = json.load(open(path))["facts"]["dei"]
        rows = [r for r in dei.get("EntityPublicFloat", {}).get("units", {}).get("USD", []) if r["accn"] == accession]
        out.append({"company": company, "cik": cik, "accession": accession, "facts": {"dei": {"EntityPublicFloat": {"units": {"USD": rows}}}}})
    write(os.path.join(ROOT, "test", "fixtures", "roic", "public-float.json"), out)


if __name__ == "__main__":
    dl = sys.argv[1]
    parts = sys.argv[2:] or ["erp", "betas", "dgs10", "float"]
    for p in parts:
        {"erp": erp, "betas": betas, "dgs10": dgs10, "float": public_float}[p](dl)
