#!/usr/bin/env python3
"""Builds docs/economics-simulator.xlsx (prompt 22): Globe Rush unit economics
for Nigeria, as an Excel workbook with live formulas.

Standard library only. Every output is an Excel formula over named inputs
(for example =Daily_players*Rewarded_views*Rewarded_eCPM/1000*Days_in_month*Naira_per_USD), so
changing a yellow input recalculates everything in Excel or Google Sheets.
The script also evaluates each formula itself and stores the result, so the
numbers show even before a recalculation, and a formula that doesn't work
fails here instead of in the workbook.

Run:  python3 tools/economics/build_simulator.py
"""

from __future__ import annotations

import math
import re
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parents[2] / "docs" / "economics-simulator.xlsx"

# --------------------------------------------------------------- the model
# (name, label, value, format, note). Starting values are placeholders to
# change: real ones come from AdMob, sponsors and the pilot.
INPUTS = [
    ("Players", None, None, None, None),
    ("Daily_players", "Daily active players", 1000, "int", "Average players who play on a day"),
    ("Days_in_month", "Days in a month", 30, "int", ""),
    ("Light_share", "Light players: share of monthly players", 0.60, "pct", "Shares must add up to 100%"),
    ("Light_days", "Light players: days played a month", 4, "int", ""),
    ("Regular_share", "Regular players: share", 0.30, "pct", ""),
    ("Regular_days", "Regular players: days played a month", 12, "int", ""),
    ("Heavy_share", "Heavy players: share", 0.10, "pct", ""),
    ("Heavy_days", "Heavy players: days played a month", 25, "int", ""),
    ("Ads", None, None, None, None),
    ("Rewarded_views", "Rewarded videos per player per day", 3, "dec", "Boosts only; capped at 10 a day"),
    ("Rewarded_eCPM", "Rewarded eCPM (US$ per 1,000 views)", 2.00, "usd", "From AdMob reports"),
    ("Interstitial_views", "Interstitials per player per day", 2, "dec", "Fewer in calm mode"),
    ("Interstitial_eCPM", "Interstitial eCPM (US$ per 1,000 views)", 1.20, "usd", ""),
    ("Naira_per_USD", "Naira per US$", 1500, "ngn", ""),
    ("Ad_payment_delay", "Ad network payment delay (days)", 60, "int", "AdMob pays about a month after the month ends"),
    ("Sponsors and offers", None, None, None, None),
    ("Sponsor_funding", "Sponsor funding a month (₦)", 500000, "ngn", "Prize pools; paid out in full, kept separate"),
    ("Offer_completions", "Offerwall completions per monthly player", 0.20, "dec", "Offerwall is P1 (TBD_OFFERWALL); 0 if off"),
    ("Offer_revenue", "Revenue per completion (US$)", 0.80, "usd", ""),
    ("Offer_share", "Share of offerwall revenue paid to players", 0.50, "pct", ""),
    ("Rewards and payouts", None, None, None, None),
    ("RP_per_day", "Play-reward RP per player per day played", 40, "int", "Capped at 300 a day (config daily_rp_cap)"),
    ("Naira_per_RP", "Naira per RP", 0.10, "ngn2", "TBD_RP_RATE_NG: follows real revenue"),
    ("Withdraw_share", "Share of earned value actually withdrawn", 0.60, "pct", "Some RP never reaches the minimum"),
    ("Min_payout", "Minimum payout (₦)", 100, "ngn", "TBD_MIN_PAYOUT_NG (airtime; bank is higher)"),
    ("Avg_withdrawal", "Average withdrawal (₦)", 300, "ngn", ""),
    ("Airtime_share", "Share of withdrawals by airtime", 0.70, "pct", ""),
    ("Fee_airtime", "Fee per airtime withdrawal (₦, we pay it)", 0, "ngn", "Globe Rush absorbs airtime fees"),
    ("Fee_bank", "Fee per bank withdrawal (₦, we pay it)", 50, "ngn", ""),
    ("Fraud_loss", "Fraud losses (share of payouts)", 0.05, "pct", "Pilot pass bar: 5% or less"),
    ("Guardrail", "Payout guardrail (share of ad income)", 0.40, "pct", "Decision: payouts under about 40%"),
]

OUTPUTS = [
    ("Players", None, None, None),
    ("Avg_days", "Average days played per monthly player",
     "Light_share*Light_days+Regular_share*Regular_days+Heavy_share*Heavy_days", "dec"),
    ("Monthly_players", "Monthly active players", "Daily_players*Days_in_month/Avg_days", "int"),
    ("Monthly gross revenue (₦)", None, None, None),
    ("Rev_rewarded", "Rewarded video ads", "Daily_players*Rewarded_views*Rewarded_eCPM/1000*Days_in_month*Naira_per_USD", "ngn"),
    ("Rev_interstitial", "Interstitial ads", "Daily_players*Interstitial_views*Interstitial_eCPM/1000*Days_in_month*Naira_per_USD", "ngn"),
    ("Rev_ads", "Ad income (rewarded + interstitial)", "Rev_rewarded+Rev_interstitial", "ngn"),
    ("Rev_offers", "Offerwall", "Monthly_players*Offer_completions*Offer_revenue*Naira_per_USD", "ngn"),
    ("Rev_sponsors", "Sponsor funding", "Sponsor_funding", "ngn"),
    ("Rev_total", "Total gross revenue", "Rev_ads+Rev_offers+Rev_sponsors", "ngn"),
    ("Monthly payouts (₦)", None, None, None),
    ("Pay_play", "Play rewards withdrawn", "Daily_players*Days_in_month*RP_per_day*Naira_per_RP*Withdraw_share", "ngn"),
    ("Pay_offers", "Offerwall share paid to players", "Rev_offers*Offer_share*Withdraw_share", "ngn"),
    ("Withdrawals", "Number of withdrawals", "(Pay_play+Pay_offers)/Avg_withdrawal", "int"),
    ("Pay_fees", "Withdrawal fees we pay",
     "Withdrawals*(Airtime_share*Fee_airtime+(1-Airtime_share)*Fee_bank)", "ngn"),
    ("Pay_fraud", "Fraud losses", "(Pay_play+Pay_offers)*Fraud_loss", "ngn"),
    ("Pay_total", "Total payouts (without sponsor prizes)", "Pay_play+Pay_offers+Pay_fees+Pay_fraud", "ngn"),
    ("Pay_prizes", "Sponsor prizes (paid out in full, separate)", "Sponsor_funding", "ngn"),
    ("Against the 40% guardrail", None, None, None),
    ("Payout_ratio", "Payout ratio: payouts ÷ (ad + offerwall income)", "Pay_total/(Rev_ads+Rev_offers)", "pct"),
    ("Guardrail_ok", "Within the guardrail?", 'IF(Payout_ratio<=Guardrail,"Yes","No: lower RP or the rate")', "text"),
    ("Margin", "Left after payouts (₦ a month)", "Rev_ads+Rev_offers-Pay_total", "ngn"),
    ("Per player", None, None, None),
    ("Earn_light", "Light player earns a month (₦)", "Light_days*RP_per_day*Naira_per_RP+Offer_completions*Offer_revenue*Naira_per_USD*Offer_share", "ngn"),
    ("Earn_regular", "Regular player earns a month (₦)", "Regular_days*RP_per_day*Naira_per_RP+Offer_completions*Offer_revenue*Naira_per_USD*Offer_share", "ngn"),
    ("Earn_heavy", "Heavy player earns a month (₦)", "Heavy_days*RP_per_day*Naira_per_RP+Offer_completions*Offer_revenue*Naira_per_USD*Offer_share", "ngn"),
    ("Earn_avg", "Average monthly earnings per active player (₦)",
     "Light_share*Earn_light+Regular_share*Earn_regular+Heavy_share*Earn_heavy", "ngn"),
    ("Reach_min", "Share of players reaching the minimum payout in a month",
     "IF(Earn_light>=Min_payout,Light_share,0)+IF(Earn_regular>=Min_payout,Regular_share,0)+IF(Earn_heavy>=Min_payout,Heavy_share,0)", "pct"),
    ("Cash", None, None, None),
    ("Working_capital", "Working capital for the ad payment delay (₦)",
     "(Pay_total+Pay_prizes)/Days_in_month*Ad_payment_delay", "ngn"),
    ("Shares_check", "Player shares add up to 100%?",
     'IF(ABS(Light_share+Regular_share+Heavy_share-1)<0.001,"Yes","No: fix the shares")', "text"),
    ("Cap_check", "RP per day within the 300 cap?", 'IF(RP_per_day<=300,"Yes","No: over the daily cap")', "text"),
]

FORMATS = {  # numFmtId (custom ids from 164)
    "int": 164, "dec": 165, "pct": 166, "usd": 167, "ngn": 168, "ngn2": 169, "text": 0,
}
NUMFMTS = {
    164: "#,##0", 165: "#,##0.00", 166: "0.0%", 167: '"$"#,##0.00', 168: '"₦"#,##0', 169: '"₦"#,##0.00',
}

# --------------------------------------------------------------- evaluation


def evaluate(formula: str, env: dict) -> object:
    """Evaluates our small Excel subset (names, + - * /, IF, ABS, <=, >=, <, "text")."""
    parts = re.split(r'("[^"]*")', formula)  # keep quoted text as it is
    for i in range(0, len(parts), 2):
        parts[i] = re.sub(
            r"\b([A-Za-z_][A-Za-z0-9_]*)\b",
            lambda m: m.group(1) if m.group(1) in ("IF", "ABS") else f"env[{m.group(1)!r}]",
            parts[i],
        )
    expr = "".join(parts)
    return eval(expr, {"IF": lambda c, a, b: a if c else b, "ABS": abs, "env": env, "__builtins__": {}})  # noqa: S307 (our own formulas)


# --------------------------------------------------------------- xlsx writing


def col(n: int) -> str:
    return "ABCDEFGHIJ"[n]


def cell(ref: str, value=None, style: int = 0, formula: str | None = None) -> str:
    if formula is not None:
        if isinstance(value, str):
            return f'<c r="{ref}" s="{style}" t="str"><f>{escape(formula)}</f><v>{escape(value)}</v></c>'
        return f'<c r="{ref}" s="{style}"><f>{escape(formula)}</f><v>{value!r}</v></c>'
    if value is None:
        return f'<c r="{ref}" s="{style}"/>'
    if isinstance(value, str):
        return f'<c r="{ref}" s="{style}" t="inlineStr"><is><t>{escape(value)}</t></is></c>'
    return f'<c r="{ref}" s="{style}"><v>{value!r}</v></c>'


# cellXfs: 0 plain, 1 bold title, 2 section header, 3 label, 4..9 input formats
# (yellow), 10..15 output formats, 16 note (grey), 17 output text
STYLE_INPUT = {k: 4 + i for i, k in enumerate(["int", "dec", "pct", "usd", "ngn", "ngn2"])}
STYLE_OUTPUT = {k: 10 + i for i, k in enumerate(["int", "dec", "pct", "usd", "ngn", "ngn2"])}
STYLE_OUTPUT["text"] = 17


def styles_xml() -> str:
    numfmts = "".join(f'<numFmt numFmtId="{i}" formatCode="{escape(c, {chr(34): "&quot;"})}"/>' for i, c in NUMFMTS.items())
    order = ["int", "dec", "pct", "usd", "ngn", "ngn2"]
    xf_in = "".join(f'<xf numFmtId="{FORMATS[k]}" fontId="0" fillId="2" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>' for k in order)
    xf_out = "".join(f'<xf numFmtId="{FORMATS[k]}" fontId="2" fillId="0" borderId="0" applyNumberFormat="1" applyFont="1"/>' for k in order)
    return f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="{len(NUMFMTS)}">{numfmts}</numFmts>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF14162B"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF5A5F7A"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF1C2"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2B4BF2"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFDDE2F2"/></left><right style="thin"><color rgb="FFDDE2F2"/></right><top style="thin"><color rgb="FFDDE2F2"/></top><bottom style="thin"><color rgb="FFDDE2F2"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="18"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="3" borderId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>{xf_in}{xf_out}<xf numFmtId="0" fontId="4" fillId="0" borderId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>"""


def sheet_xml(rows: list[str], widths: list[int], protect: bool) -> str:
    cols = "".join(f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths))
    protection = '<sheetProtection sheet="1" objects="1" scenarios="1"/>' if protect else ""
    return f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>{cols}</cols><sheetData>{''.join(rows)}</sheetData>{protection}</worksheet>"""


def build() -> dict:
    env: dict = {}
    names: list[tuple[str, str]] = []  # (name, ref)

    in_rows = [
        f'<row r="1">{cell("A1", "Globe Rush economics simulator: inputs", 1)}</row>',
        f'<row r="2">{cell("A2", "Change the yellow cells. Everything on the Results sheet recalculates. Starting values are placeholders.", 16)}</row>',
        f'<row r="3">{cell("A3", "Input", 2)}{cell("B3", "Value", 2)}{cell("C3", "Note", 2)}</row>',
    ]
    r = 4
    for name, label, value, fmt, note in INPUTS:
        if label is None:
            in_rows.append(f'<row r="{r}">{cell(f"A{r}", name, 17)}</row>')
        else:
            env[name] = value
            names.append((name, f"Inputs!$B${r}"))
            in_rows.append(f'<row r="{r}">{cell(f"A{r}", label, 3)}{cell(f"B{r}", value, STYLE_INPUT[fmt])}{cell(f"C{r}", note, 16)}</row>')
        r += 1

    out_rows = [
        f'<row r="1">{cell("A1", "Globe Rush economics simulator: results (a month)", 1)}</row>',
        f'<row r="2">{cell("A2", "All formulas; read only. Change inputs on the Inputs sheet.", 16)}</row>',
        f'<row r="3">{cell("A3", "Result", 2)}{cell("B3", "Value", 2)}{cell("C3", "Formula", 2)}</row>',
    ]
    r = 4
    for name, label, formula, fmt in OUTPUTS:
        if label is None:
            out_rows.append(f'<row r="{r}">{cell(f"A{r}", name, 17)}</row>')
        else:
            value = evaluate(formula, env)
            if isinstance(value, float) and not math.isfinite(value):
                raise SystemExit(f"{name} is not a number")
            env[name] = value
            names.append((name, f"Results!$B${r}"))
            out_rows.append(
                f'<row r="{r}">{cell(f"A{r}", label, 3)}{cell(f"B{r}", value, STYLE_OUTPUT[fmt], formula)}{cell(f"C{r}", "=" + formula, 16)}</row>'
            )
        r += 1

    defined = "".join(f'<definedName name="{n}">{escape(ref)}</definedName>' for n, ref in names)
    files = {
        "[Content_Types].xml": """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>""",
        "_rels/.rels": """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>""",
        "xl/workbook.xml": f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Inputs" sheetId="1" r:id="rId1"/><sheet name="Results" sheetId="2" r:id="rId2"/></sheets><definedNames>{defined}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>""",
        "xl/_rels/workbook.xml.rels": """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>""",
        "xl/styles.xml": styles_xml(),
        "xl/worksheets/sheet1.xml": sheet_xml(in_rows, [50, 16, 55], protect=False),
        "xl/worksheets/sheet2.xml": sheet_xml(out_rows, [52, 18, 90], protect=True),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        for path, text in files.items():
            z.writestr(path, text)
    return env


if __name__ == "__main__":
    results = build()
    for key in ("Rev_total", "Pay_total", "Payout_ratio", "Guardrail_ok", "Earn_avg", "Reach_min", "Working_capital"):
        value = results[key]
        print(f"{key}: {value:,.4f}" if isinstance(value, float) else f"{key}: {value}")
    print(f"Wrote {OUT}")
    sys.exit(0)
