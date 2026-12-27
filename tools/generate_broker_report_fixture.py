#!/usr/bin/env python3
"""Write tests/fixtures/broker-report/synthetic.xlsx, a broker-shaped account report with fictional data.

Real broker statements must never be committed; tests read this file instead.
Output is byte-for-byte deterministic so regeneration only diffs when the content changes.
"""

from __future__ import annotations

import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

REPO = Path(__file__).resolve().parents[1]
OUT = REPO / "tests" / "fixtures" / "broker-report" / "synthetic.xlsx"

Row = dict[str, str | float]

CLOSED: list[Row] = [
    {"A": "Account number", "B": "00000000"},
    {"A": "Date from (UTC)", "B": 46023.0},
    {"A": "Date to (UTC)", "B": 46203.0},
    {},
    {
        "A": "Position ID", "B": "Instrument", "C": "Ticker", "D": "Category", "E": "Type",
        "F": "Volume", "G": "Open Time (UTC)", "H": "Open Price", "I": "Close Time (UTC)",
        "J": "Close Price", "K": "Profit/Loss", "L": "Purchase Value",
    },
    {
        "A": "1000000101", "B": "Bastide le Confort Medical", "C": "BLC.FR", "D": "STOCK",
        "E": "BUY", "F": 10.0, "G": 46030.4, "H": 25.00, "I": 46060.6, "J": 26.25,
        "K": 12.50, "L": 250.00,
    },
    {
        "A": "1000000102", "B": "Copper Miners", "C": "COPX.UK", "D": "ETF",
        "E": "BUY", "F": 20.0, "G": 46040.4, "H": 41.000, "I": 46070.6, "J": 41.410,
        "K": 8.20, "L": 820.00,
    },
    {
        "A": "1000000103", "B": "DB Physical Silver", "C": "XAD6.DE", "D": "ETC",
        "E": "BUY", "F": 5.0, "G": 46050.4, "H": 82.00, "I": 46080.6, "J": 82.82,
        "K": 4.10, "L": 410.00,
    },
    {
        "A": "1000000104", "B": "Visa", "C": "V.US", "D": "STOCK",
        "E": "BUY", "F": 1.0, "G": 46055.4, "H": 300.00, "I": 46090.6, "J": 297.00,
        "K": -3.00, "L": 300.00,
    },
    {"A": "Profit/loss", "K": 21.80},
]

OPEN: list[Row] = [
    {"A": "Account number", "B": "00000000"},
    {},
    {"A": "Product", "B": "Metric", "C": "Amount"},
    {"A": "My Trades", "B": "Balance", "C": 1800.00},
    {"A": "My Trades", "B": "Value", "C": 750.00},
    {},
    {
        "A": "Product", "B": "Instrument/Position", "C": "Ticker", "D": "Category", "E": "Type",
        "F": "Volume", "G": "Open time (UTC)", "H": "Open price", "I": "Current price",
        "J": "Value", "K": "Net Profit",
    },
    {"A": "My Trades", "B": "AI & Power Infrastructure", "C": "A1P0.DE", "D": "ETF"},
    {
        "A": "My Trades", "B": "1000000001", "C": "A1P0.DE", "E": "BUY", "F": 40.0,
        "G": 46100.4, "H": 7.500, "I": 7.847, "J": 313.88, "K": 13.88,
    },
    {"A": "My Trades", "B": "Solar Energy", "C": "S0LR.DE", "D": "ETF"},
    {
        "A": "My Trades", "B": "1000000002", "C": "S0LR.DE", "E": "BUY", "F": 20.0,
        "G": 46110.4, "H": 10.10, "I": 9.80, "J": 196.00, "K": -6.00,
    },
    {"A": "My Trades", "B": "Data Centre REITs", "C": "V9N.DE", "D": "ETF"},
    {
        "A": "My Trades", "B": "1000000003", "C": "V9N.DE", "E": "BUY", "F": 30.0,
        "G": 46120.4, "H": 8.000, "I": 8.004, "J": 240.12, "K": 0.12,
    },
]

CASH: list[Row] = [
    {"A": "Type", "C": "Ticker", "E": "Time", "F": "Amount", "H": "Comment"},
    {"A": "Deposit", "E": 46024.4, "F": 2000.00, "H": "Deposit"},
    {"A": "RO tax", "C": "BLC.FR", "E": 46060.6, "F": -0.25, "H": "RO tax BLC.FR"},
    {"A": "Total", "F": 1999.75},
]

SHEETS = [("Closed Positions", CLOSED), ("Open Positions", OPEN), ("Cash Operations", CASH)]

NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'


def _sheet_xml(rows: list[Row], shared: list[str], index: dict[str, int]) -> str:
    out = [f'{XML_DECL}<worksheet xmlns="{NS}"><sheetData>']
    for r, row in enumerate(rows, start=1):
        out.append(f'<row r="{r}">')
        for col, value in row.items():
            ref = f"{col}{r}"
            if isinstance(value, float):
                out.append(f'<c r="{ref}"><v>{value!r}</v></c>')
            else:
                if value not in index:
                    index[value] = len(shared)
                    shared.append(value)
                out.append(f'<c r="{ref}" t="s"><v>{index[value]}</v></c>')
        out.append("</row>")
    out.append("</sheetData></worksheet>")
    return "".join(out)


def build() -> dict[str, str]:
    shared: list[str] = []
    index: dict[str, int] = {}
    files: dict[str, str] = {}
    sheet_tags = []
    rel_tags = []
    for i, (name, rows) in enumerate(SHEETS, start=1):
        files[f"xl/worksheets/sheet{i}.xml"] = _sheet_xml(rows, shared, index)
        sheet_tags.append(f'<sheet name="{escape(name)}" sheetId="{i}" r:id="rId{i}"/>')
        rel_tags.append(
            f'<Relationship Id="rId{i}" Type="{REL_NS}/worksheet" Target="worksheets/sheet{i}.xml"/>'
        )
    sst = "".join(f"<si><t>{escape(s)}</t></si>" for s in shared)
    files["xl/sharedStrings.xml"] = (
        f'{XML_DECL}<sst xmlns="{NS}" count="{len(shared)}" uniqueCount="{len(shared)}">{sst}</sst>'
    )
    files["xl/workbook.xml"] = (
        f'{XML_DECL}<workbook xmlns="{NS}" xmlns:r="{REL_NS}"><sheets>{"".join(sheet_tags)}</sheets></workbook>'
    )
    files["xl/_rels/workbook.xml.rels"] = (
        f'{XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'{"".join(rel_tags)}</Relationships>'
    )
    files["[Content_Types].xml"] = (
        f'{XML_DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>'
    )
    return files


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, text in build().items():
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(info, text.encode("utf-8"))
    print(f"wrote {OUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
