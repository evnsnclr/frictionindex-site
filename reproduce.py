"""Check an unpacked Friction Index edition. Python 3.10+, standard library only.

Run python3 -B reproduce.py in the site directory to verify the published file
list and recompute national results and country coverage. Provide
the optional original downloads listed at editions.html#reproduce to also check
against the source tables and research copies. Use --archive to check downloaded
site ZIPs against this edition's records. This program reads local files,
makes no requests and writes no data. See LICENSE for the MIT licence.

Checksums detect changes relative to the included list. Compare the list itself
with the separate public Git receipt before relying on its origin. These checks
do not establish survey validity, causation or independent human confirmation.
"""
from __future__ import annotations

from collections import Counter
from pathlib import Path
import argparse
import base64
import csv
import hashlib
import io
import json
import math
import re
import unicodedata
import xml.etree.ElementTree as ET
import zipfile

BR = "8135c15959cfbf7d99e71725e6e754ff1f0d339305e516877a5e55c240050525"
WB = "751fc8e567bcfcbe5002e47c8a84b8605c53b71ad188c7c1323b13ba886c1e25"
EARLIER = "a55a5801ab40fd3d963e22fecf384b0454122e77d705fe93e851e01f30f5839e"
LATER = "e65803934382aaf4ad3ec5631807d82fd91f8b1a7b60d4ea6b8aa18f98598fcf"
INDIVIDUAL_USE = {"intl_eurostat_genai_" + key for key in ("any", "private", "work", "education")}
INDIVIDUAL_USE.add("intl_oecd_individuals_genai")
BUSINESS_USE = {"intl_oecd_business_ai", "intl_eurostat_ent_ai"}

PLATFORMS = {"intl_openai_work_messages": "ChatGPT", "intl_github_ai_pushers": "GitHub",
             "intl_github_llm_pushers": "GitHub"}
ACCESS = "intl_itu_internet_use"


def use_survey(sid):
    if sid in INDIVIDUAL_USE:
        return "individuals"
    if sid in BUSINESS_USE:
        return "businesses"
    return ""


def survey_counts(trends):
    people, firms = bool(INDIVIDUAL_USE & trends), bool(BUSINESS_USE & trends)
    return dict(individuals=int(people), businesses=int(firms), use=int(people or firms), both=int(people and firms))


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def digest(content):
    return hashlib.sha256(content).hexdigest()


def checked_bytes(path, expected):
    data = path.read_bytes()
    check(digest(data) == expected, f"Unexpected SHA-256 for {path.name}. Check the edition.")
    return data


def edition(site):
    sums = (site / "SHA256SUMS").read_bytes()
    listed = {}
    for line in sums.decode("ascii").splitlines():
        expected, path = line.split("  ")
        check(re.fullmatch(r"[a-zA-Z0-9._/-]+", path) and path not in listed and not path.startswith("/")
              and ".." not in path.split("/") and (site / path).resolve().is_relative_to(site), "Invalid path")
        checked_bytes(site / path, expected)
        listed[path] = expected
    manifest = json.loads((site / "data/manifest.json").read_bytes())
    descriptor = json.loads((site / "editions.json").read_bytes())["current"]
    check(listed["data/manifest.json"] == descriptor["manifest"] and len(manifest["files"]) == descriptor["files"],
          "Manifest receipt mismatch")
    for item in manifest["files"]:
        check(listed[item["path"]] == item["sha256"], "Manifest and edition disagree on " + item["path"])
    print(f"Matched {len(listed)} listed files including {len(manifest['files'])} data entries.")
    print("SHA256SUMS digest", digest(sums))


def compare_archive(path, records, current, frame=None):
    """Match the sorted file list, never the ZIP container or the download name."""
    files, international = {}, {}
    payload = checksum_bytes = None
    root = None
    with zipfile.ZipFile(path) as z:
        info = z.infolist()
        check(0 < len(info) <= 10000 and sum(f.file_size for f in info) <= 128 * 1024 ** 2,
              "Expected a small site ZIP")
        for item in info:
            parent, slash, name = item.filename.partition("/")
            if root is None:
                root = parent
            check(slash and parent == root and re.fullmatch(r"[A-Za-z0-9_-]+", parent)
                  and re.fullmatch(r"[A-Za-z0-9._/-]*", name) and not name.startswith("/")
                  and ".." not in name.split("/") and (item.external_attr >> 28) != 10, "Invalid ZIP member")
            if item.is_dir():
                check(item.file_size == 0, "Nonempty directory in ZIP")
                continue
            check(name and name not in files and item.file_size <= 25 * 1024 ** 2, "Duplicate or oversized ZIP entry")
            data = z.read(item)
            files[name] = digest(data)
            if frame and name.startswith("data/intl/"):
                international[name] = data
            if name == "data/manifest.json":
                payload = data
            if name == "SHA256SUMS":
                checksum_bytes = data
    supplied = files.pop("SHA256SUMS", None)
    lines = [f"{files[k]}  {k}" for k in sorted(files)]
    if checksum_bytes is not None:
        # Preserve the original file order in the published checksum list.
        check(sorted(checksum_bytes.decode("ascii").splitlines()) == sorted(lines),
              "ZIP contents disagree with included SHA256SUMS")
    inventory = supplied or digest(("\n".join(lines) + "\n").encode("ascii"))
    matches = [r for r in records if (r.get("checksums") or r.get("inventory")) == inventory
               and r.get("checksums") == supplied and files.get("data/manifest.json") == r["manifest"]]
    check(len(matches) == 1 and payload, "ZIP does not match a known edition in this index")
    record = matches[0]
    before = {f["path"]: f["sha256"] for f in json.loads(payload)["files"]}
    check(all(files.get(k) == h for k, h in before.items()), "ZIP does not match its file manifest")
    edits = sum(before[k] != current[k] for k in before.keys() & current.keys())
    print(f"Archive {record['ref']} | matched {len(files) + int(bool(supplied))} files. "
          f"Data files since then | {len(current.keys() - before.keys())} added, "
          f"{len(before.keys() - current.keys())} removed, {edits} different.")
    if frame:
        past = archive_coverage(json.loads(payload)["files"], international, frame)
        print(f"  Same rule over {len(frame)} economies | {past['value']} with a complete value, "
              f"{past['year']} with a year comparison, {past['without_imf']} without IMF postings, "
              f"{past['without_platforms']} without ChatGPT and GitHub, {past['use']} for AI use surveys ({past['individuals']} individuals, "
              f"{past['businesses']} businesses, {past['both']} both).")
    return record["ref"]


def m1(book, key):
    # Cetic.br distributes four tables. Read numeric cells, not rounded display labels.
    with zipfile.ZipFile(io.BytesIO(book.read(f"ict_households_2025_individuals_table_{key}_v1.0.ods"))) as archive:
        xml = ET.fromstring(archive.read("content.xml"))
    sheets = [t for t in xml.iterfind(".//{*}table") if "M1" in t.attrib.values()]
    check(len(sheets) == 1, "Expected exactly one English M1 sheet")
    rows = sheets[0].findall(".//{*}table-row")
    check("".join(rows[2][2].itertext()) == "Yes", "M1 column C changed")
    result = {}
    for n, row in enumerate(rows[4:12], 5):
        key = "".join(row[1].itertext()) or "Brazil"
        if key == "Center-West":
            key = "Central-West"
        cells = [float(c.attrib["{urn:oasis:names:tc:opendocument:xmlns:office:1.0}value"]) for c in row[2:6]]
        result[key] = n, cells
    check(len(result) == 8, "M1 group labels changed")
    return result


def brazil(doc, source):
    data = {g["name"]: g for g in doc["breakdown"]}
    check(len(data) == len(doc["breakdown"]) == 8, "Expected eight M1 groups")
    for name, group in data.items():
        v, e = group["v"], group["moe"]
        check(abs(100 * group["weighted_yes"] / group["weighted_base"] - v) < .001
              and (round(v - e, 4), round(v + e, 4)) == (group["ci95_low"], group["ci95_high"]),
              "M1 totals or interval mismatch for " + name)
    check(len(doc["points"]) == 1 and doc["points"][0]["t"] == "2025-01-01" and
          all(doc["points"][0][k] == data["Brazil"][k] for k in ("v", "moe", "ci95_low", "ci95_high")),
          "National M1 estimate differs")
    print("Brazil 2025 | urban minus rural =", round(data["Urban"]["v"] - data["Rural"]["v"], 4), "percentage points")
    if source:
        with zipfile.ZipFile(io.BytesIO(checked_bytes(source, BR))) as book:
            tables = [m1(book, name) for name in ("proportion", "sampling_error", "total")]
        for name, group in data.items():
            estimates, errors, totals = [table[name][1] for table in tables]
            check(all(table[name][0] == group["row"] for table in tables)
                  and math.isclose(estimates[0], group["v"], abs_tol=1e-7)
                  and math.isclose(errors[0], group["moe"], abs_tol=1e-7)
                  and totals[0] == group["weighted_yes"] and sum(totals) == group["weighted_base"],
                  "English M1 source disagrees for " + name)
        print("Source | all eight estimates, margins, weighted numerators and bases match the English ODS tables.")


def brazil_firms(doc, archives=None):
    """Reconcile TIC Empresas. Re-read all H9 national totals and error cells if supplied."""
    waves = doc["source_snapshot"]
    check(doc["geo"] == "BR" and doc["cadence"] == "annual" and doc["breaks"] == [{"t": "2024-01-01"}]
          and sorted(waves)[:4] == ["2021", "2023", "2024", "2025"]
          and [p["t"] for p in doc["points"]] == [y + "-01-01" for y in sorted(waves)]
          and [p["t"] for p in doc["points"] if p.get("break")] == ["2023-01-01"],
          "Brazil enterprise years or survey break differ")
    for p in doc["points"]:
        y = p["t"][:4]
        w = waves[y]
        a, b = w["weighted_yes"], w["weighted_no"]
        v, e = w["percent"], w["margin_pp"]
        check(abs(100 * a / (a + b) - v) <= .0051 and 0 < e < min(v, 100 - v)
              and (v, e, round(v - e, 6), round(v + e, 6)) == (p["v"], p["moe"], p["ci95_low"], p["ci95_high"]),
              "Brazil H9 total or 95% interval differs for " + y)
    print("Brazil | H9 reconciles for " + ", ".join(sorted(waves)) + ". The question filter changed in 2024.")
    if not archives:
        return
    pending = {r["files"]["table"]["sha256"]: y for y, r in waves.items()}
    for path in archives:
        raw = path.read_bytes()
        year = pending.pop(digest(raw), None)
        check(year, "Unexpected, changed or duplicate TIC Empresas archive " + path.name)
        wave = waves[year]
        with zipfile.ZipFile(io.BytesIO(raw)) as package:
            for kind, want in [("proporcao", [wave["percent"], 100 - wave["percent"]]),
                               ("margem_de_erro", [wave["margin_pp"]] * 2),
                               ("total", [wave["weighted_yes"], wave["weighted_no"]])]:
                prefix = f"tic_empresas_{year}_tabela_{kind}_v"
                names = [n for n in package.namelist() if n.startswith(prefix) and n.endswith(".ods")]
                check(len(names) == 1, "Missing TIC Empresas workbook " + kind)
                with zipfile.ZipFile(io.BytesIO(package.read(names[0]))) as ods:
                    xml = ET.fromstring(ods.read("content.xml"))
                table = next(t for t in xml.iterfind(".//{*}table") if "H9" in t.attrib.values())
                rows = table.findall("{*}table-row")
                check("".join(rows[4][0].itertext()) == "TOTAL" and "".join(rows[2][2].itertext()) == "Sim"
                      and ("especialistas, área" in "".join(table.itertext())) == (year >= "2024"),
                      "H9 labels or routing note differ for " + year)
                for cell, val in zip(rows[4][2:4], want, strict=True):
                    number = float(cell.attrib["{urn:oasis:names:tc:opendocument:xmlns:office:1.0}value"])
                    check(math.isclose(val, number, abs_tol=1e-7), "H9 mismatch for " + year + " " + kind)
    check(not pending, "Missing TIC Empresas tables for " + ", ".join(sorted(pending.values())))
    print("Source | H9 percentages, margins and weighted counts match every Portuguese ODS archive.")


def sheet(book, strings, number, count):
    # Only cached values in the published workbook. No formulas are executed.
    with book.open(f"xl/worksheets/sheet{number}.xml") as stream:
        for _, element in ET.iterparse(stream):
            if not element.tag.endswith("}row"):
                continue
            n = int(element.attrib["r"])
            if n > count:
                break
            row = {}
            for cell in element.findall("{*}c"):
                v = cell.findtext("{*}v")
                if v is not None:
                    col = cell.attrib["r"].rstrip("0123456789")
                    row[col] = strings[int(v)] if cell.get("t") == "s" else v
            element.clear()
            yield n, row


def government(doc, source):
    rows = {e["code"]: e for e in doc["breakdown"]}
    counts = Counter(e["answer"] for e in rows.values())
    methods = Counter(e["method"] for e in rows.values())
    p = doc["points"][0]
    check(len(rows) == len(doc["breakdown"]) == p["n"] == 197 and "NIC" not in rows and
          methods == {"S": 158, "R": 39} and len(doc["points"]) == 1 and p["t"] == "2025-01-01" and
          p["count"] == counts["yes"] and p["v"] == round(100 * counts["yes"] / len(rows), 4),
          "World Bank I-41 total differs")
    print("GovTech 2025 |", counts["yes"], "in place,", counts["draft"], "planned or draft,", counts["no"], "coded no.")
    if not source:
        return
    with zipfile.ZipFile(io.BytesIO(checked_bytes(source, WB))) as book:
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        names = [s.get("name") for s in ET.fromstring(book.read("xl/workbook.xml")).find("{*}sheets")]
        for name, limit, scale in (("GTMI_Data", 596, 1), ("GTMI_Groups", 199, 4.5), ("Regions", 198, 1)):
            sheet_rows = sheet(book, strings, names.index(name) + 1, limit)
            _, head = next(sheet_rows)
            # Two adjacent regional tables use different sorting. Never pair
            # the first code column B with the second table's answers in DE.
            column = {"GTMI_Data": "ND", "GTMI_Groups": "IC", "Regions": "AO"}[name]
            check(head["B"] == "Code" and head[column] == "I-41", f"{name} headers changed")
            seen = set()
            for n, row in sheet_rows:
                # Regions starts with a 2025 block. Earlier rows in GTMI_Data refer to another item.
                if name != "Regions" and row.get("A") != "2025":
                    continue
                code = row.get("B")
                if code == "NIC":
                    check(row[column] == "-", f"Unexpected coded value for {code}")
                    continue
                check(code not in seen and code in rows, f"Unexpected {name} row {n}")
                seen.add(code)
                g = rows[code]
                check(float(row[column]) == {"no": 0, "draft": 1, "yes": 2}[g["answer"]] * scale,
                      f"{name} disagrees for {code}")
                if name == "GTMI_Data":
                    check((row["C"].strip(), row["PL"], row["PM"], n) == (g["name"], g["method"], g["region"], g["row"]),
                          f"Source row, label, method or region differs for {code}")
            check(seen == rows.keys(), f"{name} coverage differs")
    print("Source | all 197 classifications match GTMI_Data, GTMI_Groups and Regions in the same workbook.")


def transcripts(pair):
    def normalize(s):
        return " ".join(unicodedata.normalize("NFKC", s).replace("\u00ad", "").split())
    texts = {}
    with zipfile.ZipFile(io.BytesIO(checked_bytes(pair[0], EARLIER))) as z:
        for item in z.namelist():
            m = re.fullmatch(r"([A-Z]{2,3})_(\d{2})_(20\d\d)\.txt", item.split("/")[-1])
            if m and 2010 <= int(m[3]) <= 2024:
                key = m[1], int(m[3])
                check(key not in texts and int(m[2]) == key[1] - 1945, "Unexpected earlier speech")
                texts[key] = normalize(z.read(item).decode("utf-8-sig"))
    overlap = 0
    for row in csv.DictReader(io.StringIO(checked_bytes(pair[1], LATER).decode("utf-8-sig"))):
        key = row["speaker"], int(row["date"])
        src = normalize(row["text"])
        if key in texts:
            check(src == texts[key], f"Research copies disagree for {key}")
            overlap += 1
        texts[key] = src
    check(overlap == 577 and len(texts) == 3093, "Unexpected research-copy coverage")
    return texts


def classify(text):
    # Search only the English text. There may be other meanings of AI.
    words = re.sub(r"[-‐‑–]", " ", text).lower().split()
    if re.search(r"\bartificial intelligence\b", " ".join(words)):
        return "phrase"
    return "initials" if re.search(r"(?<!\w)(?:AI|A\.I\.)(?!\w)", text) else "neither"


def speeches(doc, sources):
    rows = {d["code"]: d["matches"] for d in doc["breakdown"]}
    years = list(range(2010, 2026))
    check(len(rows) == len(doc["breakdown"]) == 196 and len(doc["points"]) == len(years)
          and all(len(values) == len(years) for values in rows.values()), "Unexpected General Debate frame")
    full = [values for values in rows.values() if None not in values]
    texts = transcripts(sources) if sources else None
    present = 0
    for j, year in enumerate(years):
        p = doc["points"][j]
        check(p["t"] == str(year) + "-01-01", "Unexpected session")
        year_counts = Counter(values[j] for values in rows.values())
        check(year_counts.keys() <= {"phrase", "initials", "neither", None}, "Unrecognized match flag")
        n = len(rows) - year_counts[None]
        k = year_counts["phrase"]
        present += n
        for stem, count, base in (("", k, n), ("_broad", k + year_counts["initials"], n),
                                  ("_fixed", sum(values[j] == "phrase" for values in full), len(full))):
            check((p["count" if not stem else "k" + stem], p["n" + stem], p["v" + stem]) ==
                  (count, base, round(100 * count / base, 3)), f"General Debate series differs in {year}")
        if texts is not None:
            for code, values in rows.items():
                raw = texts.pop((code, year), None)
                check(values[j] == (classify(raw) if raw else None), f"Mismatch for {code} in {year}")
    check(present == 3093 and len(full) == 176 and not texts, "General Debate coverage differs")
    print("General Debate 2010–2025 |", present, "texts,", len(rows) * len(years) - present, "missing,", len(full), "complete delegations.")
    if sources:
        print("Source | matched every cell to two research copies, including 577 overlapping texts.")


def postings(doc, frame, files):
    """Read the IMF SDMX tables using the public reference codes and Nicaragua."""
    code_map = {r["code"]: r["iso2"] for r in frame["breakdown"]}
    code_map["NIC"] = "NI"
    monthly, annual = {}, {}
    for c in doc["countries"]:
        key = c["iso2"]
        for p in c["points"]:
            tick = (key, p["t"])
            check(tick not in monthly and 0 <= p["v"] <= 100, "Unexpected posting cell")
            monthly[tick] = p["v"]
        profile = c["postings"]
        check(key not in annual and profile["year"] == 2025 and profile["group"] in (1, 2, 3, 4)
              and all(0 <= profile[k] <= 100 for k in ("english_pct", "skills_pct")), "Invalid posting sample")
        annual[key] = profile
    print(f"IMF | {len(monthly)} monthly posting percentages, {len(annual)} economies with 2025 sample data.")
    if not files:
        return
    # IMF SDMX responses are regenerated on request. Compare semantic keys
    # and values, since the timestamp in the XML envelope is not stable.
    xml, indicators = files
    latest = max(date for _, date in monthly)
    extra = 0
    for s in ET.parse(xml).findall(".//{*}Series"):
        check(s.get("OCCUPATION") == "_T" and s.get("INDICATOR") == "SHARE_EMERG_AI_PCT"
              and s.get("FREQUENCY") == "M", "Unexpected IMF dimensions")
        for p in s.findall("{*}Obs"):
            if not p.get("OBS_VALUE"):
                continue
            date = p.attrib["TIME_PERIOD"].replace("-M", "-") + "-01"
            if date > latest:
                extra += 1
                continue
            key = code_map[s.attrib["COUNTRY"]], date
            check(p.get("UNIT_MEASURE") == "PT" and monthly.pop(key, None) == round(float(p.get("OBS_VALUE")), 3),
                  f"IMF month missing, revised or repeated at {key}")
    check(not monthly, "IMF table is missing archived months")
    fields = {"POSTINGS_SKILLS": "skills_pct", "LIGHTCAST_TIER": "group", "POSTINGS_ENGLISH": "english_pct"}
    expected = {(code, indicator): p[field] for code, p in annual.items() for indicator, field in fields.items()}
    for s in ET.parse(indicators).findall(".//{*}Series"):
        indicator = s.get("INDICATOR")
        code = code_map.get(s.get("COUNTRY"))
        check(s.get("OCCUPATION") == "_T" and indicator in fields and s.get("FREQUENCY") == "A",
              "Unexpected IMF sample dimensions")
        for p in s.findall("{*}Obs"):
            if code in annual and p.get("TIME_PERIOD") == "2025":
                unit = "MD" if indicator == "LIGHTCAST_TIER" else "PT"
                check(p.get("UNIT_MEASURE") == unit and expected.pop((code, indicator), None) == float(p.get("OBS_VALUE")),
                      f"IMF sample indicator revised or repeated for {code}")
    check(not expected, "IMF file missing annual sample information")
    print(f"Source | matched IMF months through {latest[:7]} at three decimals and all published 2025 coverage fields. "
          f"Ignored {extra} later monthly records.")


def singapore(doc, table):
    """Rebuild each year directly from the licensed response in this edition."""
    encoded = doc["source_snapshot"].encode("utf-8")
    check(digest(encoded) == doc["source"]["data_sha256"], "Singapore input checksum differs")
    wire = json.loads(encoded)
    data = wire["result"]
    check(wire["success"] is True and data["resource_id"] == "d_8cee89bd1611ca7c04d937024283512f"
          and data["total"] == 1 and len(data["records"]) == 1, "Expected a single Singapore enterprise row")
    row = data["records"][0]
    check(row["DataSeries"] == "Business Usage Of Artificial Intelligence" and doc["geo"] == "SG"
          and doc["cadence"] == "annual" and doc["format"]["kind"] == "percent", "Singapore series changed")
    labels = sorted(key for key in row if key not in {"DataSeries", "_id"})
    years = [str(2017 + n) for n in range(len(labels))]
    check(labels == years and "2025" in years and years[-1] < doc["source"]["retrieved"][:4],
          "Missing or incomplete survey year")
    points = {p["t"]: p["v"] for p in doc["points"] if not p.get("partial")}
    expected = {y + "-01-01": float(row[y]) for y in years}
    check(points == expected and len(doc["points"]) == len(years) and all(0 <= v <= 100 for v in points.values()),
          "Singapore observations do not match the saved response")
    difference = float(row[years[-1]]) - float(row[years[-2]])
    print(f"Singapore | {len(years)} enterprise estimates match the saved data.gov.sg row. "
          f"{years[-2]} to {years[-1]} change {difference:+.1f} percentage points.")
    if not table:
        return
    raw = json.loads(table.read_bytes())["Data"]
    check(raw["id"] == "M651551" and raw["frequency"] == "Annual" and
          raw["footnote"] == "Enterprises refers to all enterprises.", "SingStat population differs")
    records = [r for r in raw["row"] if r["rowText"] == row["DataSeries"]]
    check(len(records) == 1 and records[0]["uoM"] == "Per Cent" and records[0]["seriesNo"] == "6"
          and digest(records[0]["footnote"].encode()) == "78f4fe389f1a50a7c25c07c29b6e96aa14723b8c07ee4f8b4b3eed6fa02f6103",
          "Check the SingStat AI definition and unit")
    cells = records[0]["columns"]
    values = {c["key"]: float(c["value"]) for c in cells}
    check(len(values) == len(cells) and all(values.get(y) == float(row[y]) for y in years)
          and all(re.fullmatch(r"[0-9]{4}", y) and (y in years or y > years[-1]) for y in values),
          "SingStat data changed or missing")
    print(f"Source | SingStat M651551 matches all {len(years)} years and the definition. "
          f"Ignored {len(values) - len(years)} later years.")


def firms(doc, package=None, paper=None, questionnaire=None):
    """Transcriptions are pinned for review. Only Table 2 is machine-readable."""
    study = doc["study"]
    rows, means = study["economies"], study["any_ai"]
    check([r["iso2"] for r in rows] == ["IN", "JO", "KE", "MX", "NG", "TH", "US"]
          and sum(r["interviews"] for r in rows) == 4205, "Unexpected Table 1 sample")
    labels = json.dumps([rows, study["adjustments"]], sort_keys=True, separators=(",", ":"))
    check(digest(labels.encode()) == "805df5f174f9521c1e41e99463e5db188be48dc354569353055163876100cee1",
          "Changed World Bank transcription. Read Table 1 and Figures 2 and 7.")
    check(doc["points"] == [{"t": "2026-01-01", "v": means["six"]}] and doc["cadence"] == "irregular"
          and abs(sum(r["any"]["firm"] for r in rows[:6]) / 6 - means["six"]) <= .5
          and round(means["us"]) == rows[-1]["any"]["firm"], "Table 2 inconsistent with rounded labels")
    print(f"World Bank | one survey, 4,205 interviews. Six-economy mean {means['six']:.1f}%, "
          f"US {means['us']:.1f}%. Figures 2 and 7 have 50 transcribed labels. Check these visually.")
    for path, key in [(paper, "paper"), (questionnaire, "india_questionnaire")]:
        if path:
            checked_bytes(path, study[key + "_sha256"])
            print(f"Source | matched {key} file.")
    if package:
        with zipfile.ZipFile(io.BytesIO(checked_bytes(package, doc["source"]["data_sha256"]))) as z:
            for part, expected in study["parts"].items():
                check(digest(z.read("Reproducibility package/" + part)) == expected, "Changed " + part)
            with zipfile.ZipFile(io.BytesIO(z.read("Reproducibility package/results/tbl_2.xlsx"))) as xlsx:
                xml = ET.fromstring(xlsx.read("xl/worksheets/sheet1.xml"))
                cells = {c.get("r"): c.findtext("{*}v") for c in xml.iterfind(".//{*}c")}
                check(all(round(float(cells[key]), 4) == means[group] for key, group in [("B2", "six"), ("E2", "us")]),
                      "Group estimates differ from Table 2")
        print("Source | matched World Bank package and Table 2 cells B2 and E2. No firm records used.")


def panel(doc):
    """Rebuild the key space and verify that the plot breaks at every omitted observation."""
    interval = {"monthly": 1, "quarterly": 3, "annual": 12}[doc["cadence"]]
    result = {}
    for r in doc["countries"]:
        previous = None
        for p in r["points"]:
            y, m, d = map(int, p["t"].split("-"))
            date = 12 * y + m - 1
            key = (r["iso2"], p["t"])
            check(key not in result and key[0] != "EU" and d == 1 and 1 <= m <= 12 and date % interval == 0
                  and (previous is None or previous < date) and not p.get("partial")
                  and bool(p.get("break")) == (previous is not None and date - previous != interval),
                  f"Invalid {doc['id']} observation or gap at {key}")
            result[key] = p["v"]
            previous = date
    check(result, "Empty panel")
    return result


def signals(doc, source=None):
    raw = doc["source_snapshot"].encode()
    filename = "public_release_csv/share_of_messages_by_work_related_country_month.csv"
    check(digest(raw) == doc["source"]["data_sha256"], "Signals CSV digest differs")
    if source:
        if zipfile.is_zipfile(source):
            with zipfile.ZipFile(source) as z:
                check(z.namelist().count(filename) == 1 and z.getinfo(filename).file_size == len(raw)
                      and z.read(filename) == raw, "The Signals release differs from this edition")
        else:
            checked_bytes(source, doc["source"]["data_sha256"])
        print("Source | matched the supplied Signals country table.")
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    check(reader.fieldnames == "month country work_related share_of_messages".split(), "Unexpected Signals schema")
    values = panel(doc)
    pairs = {}
    for row in reader:
        key = row["country"], row["month"]
        flag, share = row["work_related"], float(row["share_of_messages"])
        pair = pairs.setdefault(key, {})
        check(key in values and flag in ("0", "1") and flag not in pair and 0 <= share <= 1,
              "Unexpected Signals cell")
        pair[flag] = share
    check(values.keys() == pairs.keys() and all(set(pair) == {"0", "1"} and abs(1 - sum(pair.values())) <= .001001
          and round(pair["1"] * 100, 1) == values[k] for k, pair in pairs.items()), "Signals message shares differ")
    print(f"OpenAI Signals | matched both flags and the work fraction in {len(values)} country-months "
          f"for {len(doc['countries'])} places. The unit is a message.")


def topics(ai, llm, source=None):
    check(ai["source"]["url"] == llm["source"]["url"] and ai["source"]["data_sha256"] == llm["source"]["data_sha256"],
          "GitHub editions disagree")
    actual = {"ai": panel(ai), "llm": panel(llm)}
    for name, values in actual.items():
        check(all(type(v) is int and v >= 100 for v in values.values()), "Invalid GitHub count")
        print(f"GitHub | {len(values)} economy-quarters for {name}. The topics can overlap.")
    if source:
        raw = checked_bytes(source, ai["source"]["data_sha256"])
        for row in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))):
            if row["topic"] not in actual or row["iso2_code"] == "EU":
                continue
            t = row["year"] + "-" + {"1": "01", "2": "04", "3": "07", "4": "10"}[row["quarter"]] + "-01"
            value = actual[row["topic"]].pop((row["iso2_code"], t), None)
            check(value == int(row["num_pushers"]), "GitHub count or coverage differs")
        check(not any(actual.values()), "Missing GitHub source rows")
        print("Source | matched both exact topics from one topics.csv revision.")


def employment(ict, clerks, policy, original=None):
    """Recompute annual levels, shares and breaks from the ILOSTAT extract, including omitted rows."""
    snap = ict["source_snapshot"]
    raw = snap["csv"].encode()
    check(ict["source"] == {**clerks["source"], "attribution": ict["source"]["attribution"]}
          and snap == clerks["source_snapshot"] and digest(raw) == snap["csv_sha256"], "Mixed ILOSTAT inputs")
    source = csv.DictReader(io.StringIO(snap["csv"]))
    selected = list(source)
    groups = {"OC2_ISCO08_" + code for code in ("25", "41", "TOTAL")}
    end = int(ict["source"]["retrieved"][:4])
    def relevant(r):
        return (r["indicator"] == "EMP_TEMP_SEX_OC2_NB" and r["sex"] == "SEX_T"
                and r["classif1"] in groups and 2018 <= int(r["time"]) < end)
    if original:
        given = original.read_bytes()
        if given != raw:
            check(digest(given) == ict["source"]["data_sha256"], "Another annual ILOSTAT release")
            table = csv.DictReader(io.StringIO(given.decode("utf-8-sig")))
            rows = [r for r in table if relevant(r)]
            check(table.fieldnames == source.fieldnames
                  and sorted(rows, key=lambda r: tuple(r.values())) == selected, "ILOSTAT extract changed")
        print("Source | the supplied annual occupations file matches the saved survey rows.")
    codes = {r["code"]: r["iso2"] for r in policy["breakdown"]}
    codes.update(KOS="XK", PSE="PS", COK="CK", NIU="NU", TKL="TK", WLF="WF", MSR="MS")
    observations = {}
    for r in selected:
        key = (codes[r["ref_area"]], r["time"], r["classif1"])
        check(key not in observations and relevant(r) and r["obs_status"] in ("", "U", "B"),
              "Unexpected ILOSTAT record")
        observations[key] = r
    def usable(row):
        return (row and row["obs_status"] != "U" and row["obs_value"] and not row["note_classif"]
                and row["note_indicator"] in ("", "I11:264") and row["note_source"] in ("R1:3513", "R1:2384"))
    for code, doc in [("25", ict), ("41", clerks)]:
        actual = {(c["iso2"], p["t"]): p for c in doc["countries"] for p in c["points"]}
        previous = {}
        check(len(actual) == sum(len(c["points"]) for c in doc["countries"]) and doc["cadence"] == "annual",
              "Duplicate occupation estimate or wrong period")
        count = len(actual)
        for (iso, year, group), row in sorted(observations.items()):
            if group != "OC2_ISCO08_" + code or not usable(row):
                continue
            total = observations.get((iso, year, "OC2_ISCO08_TOTAL"))
            if not usable(total):
                continue
            a, n = float(row["obs_value"]), float(total["obs_value"])
            check(0 <= a <= n and n > 0 and row["source"] == total["source"], "Incompatible employment base")
            p = actual.pop((iso, year + "-01-01"))
            old, survey = previous.get(iso, (int(year) - 1, row["source"]))
            split = (int(year) != old + 1 or survey != row["source"]
                     or any(r["obs_status"] == "B" or r["note_indicator"] == "I11:264" for r in (row, total)))
            check((a, n, round(100 * a / n, 4)) == (p["count"], p["n"], p["v"])
                  and p["segment"] == "ILOSTAT " + row["source"] and split == p.get("break", False) == bool(p.get("quality")),
                  f"Employment figures or break differ for {iso} {year}")
            previous[iso] = int(year), row["source"]
        check(not actual, "Unmatched employment estimate")
        print(f"ILOSTAT | ISCO-08 group {code}. Checked {count} annual shares in {len(previous)} places.")


def internet(doc, sources=None):
    values = panel(doc)
    check(all(0 <= v <= 100 for v in values.values()), "Invalid internet-use percentage")
    print(f"ITU | {len(values)} economy-years. Internet use is outside the AI coverage counts.")
    archive = base64.b64decode(doc["source_snapshot"], validate=True)
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        check(z.namelist() == ["indicator.json", "metadata.json", "economies.json"]
              and all(i.file_size < 3_000_000 for i in z.infolist()), "Unexpected WDI input files")
        indicator, metadata, countries = [z.read(name) for name in z.namelist()]
    check(digest(indicator) == doc["source"]["data_sha256"], "Original indicator digest differs")
    info, raw = json.loads(indicator)
    meta, places = json.loads(countries)
    spec = json.loads(metadata)[1][0]
    check(info["sourceid"] == "2" and info["total"] == len(raw) and len(places) == meta["total"]
          and info["pages"] == meta["pages"] == 1 and spec["id"] == "IT.NET.USER.ZS"
          and "last 3 months" in spec["sourceNote"], "Incomplete WDI response")
    codes = {r["iso2Code"]: r["id"] for r in places if r["region"]["id"] != "NA"}
    for row in raw:
        code = row["country"]["id"]
        if code not in codes or row["value"] is None:
            continue
        check(row["indicator"]["id"] == "IT.NET.USER.ZS" and row["countryiso3code"] == codes[code]
              and values.pop((code, row["date"] + "-01-01"), None) == row["value"], "WDI observation differs")
    check(not values, "Missing WDI rows")
    print("Source | matched unrounded ITU figures to the saved WDI input, excluding aggregates and missing values.")
    if sources:
        data, economies = sources
        check(data.read_bytes() == indicator and economies.read_bytes() == countries, "The supplied WDI edition differs")
        print("Source | both supplied WDI responses match this edition.")


def year_window(doc, points, last):
    """Verify all observations in the year ending at the latest local point."""
    if not last:
        return "", "No complete value"
    count = {"annual": 1, "quarterly": 4, "monthly": 12}.get(doc["cadence"])
    if doc.get("year") or not count:
        return "", "Single survey or snapshot"
    year, month, day = map(int, last.split("-"))
    check(day == 1 and 1 <= month <= 12, "Expected month-start dates")
    start = f"{year - 1:04d}-{month:02d}-01"
    if any(start < row["t"] <= last for row in doc.get("breaks", [])):
        return "", "Series break"
    if start not in points:
        return "", "No value a year earlier"
    for m in range(month - 1, month + 12, 12 // count):
        date = f"{year - 1 + m // 12:04d}-{1 + m % 12:02d}-01"
        p = points.get(date)
        if not p:
            return "", "Missing period within the year"
        if p.get("quality"):
            return "", "Quality flag"
        if p.get("definition_differs"):
            return "", "Different definition"
        if date != start and p.get("break"):
            return "", "Country series break"
        if p.get("segment") != points[start].get("segment"):
            return "", "Method changed"
    return start, ""


def country_points(doc):
    if "year" in doc:
        for code, v in doc["values"].items():
            yield code, doc.get("names", {}).get(code, code), [{"t": str(doc["year"]) + "-01-01", "v": v}]
    else:
        for row in doc["countries"]:
            yield row["iso2"], row["name"], row["points"]


def study_frame(policy):
    frame = {r["iso2"]: r for r in policy["breakdown"]}
    # GeoNames countryInfo, with the workbook's KSV and WBG mapped by name to XK and PS.
    bridge = "".join(sorted(row["code"] + " " + code + "\n" for code, row in frame.items()))
    check(len(frame) == 197 and digest(bridge.encode()) ==
          "d9ae7f3c0e8b795baf1d47bcbcc6c11f16931f013f35ec436e807afca22641f7", "GovTech keys changed")
    return frame


def comparison_rows(doc, names):
    rows = {}
    for code, name, values in country_points(doc):
        if code == "EU":
            continue
        check(re.fullmatch("[A-Z]{2}", code) and code not in rows, "Invalid or repeated country")
        points = {p["t"]: p for p in values if not p.get("partial") and
                  type(p.get("v")) in (int, float) and math.isfinite(p["v"])}
        if points:
            names.setdefault(code, name)
            last = max(points)
            rows[code] = (last, *year_window(doc, points, last))
    return rows


def archive_coverage(entries, data, frame):
    """Apply today's eligibility rule to historical inputs, without running any archived code."""
    values = set()
    trends = {key: set() for key in frame}
    for f in entries:
        if f["kind"] not in ("intl_compare", "intl_cross_section"):
            continue
        doc = json.loads(data[f["path"]])
        if doc.get("key") == "lang" or doc["id"] == ACCESS:
            continue
        check(doc["id"] == f["id"], "Archived measure differs from its manifest")
        for key, (_, start, _) in comparison_rows(doc, {}).items():
            if key in trends:
                values.add(key)
                if start:
                    trends[key].add(f["id"])
    totals = Counter(value=len(values))
    for measures in trends.values():
        totals.update(survey_counts(measures))
        totals["year"] += int(bool(measures))
        totals["without_platforms"] += int(bool(measures - PLATFORMS.keys()))
        totals["without_imf"] += int(bool(measures - {"intl_imf_aiax_postings"}))
    return totals


def coverage(site, policy, downloaded):
    """Count countries independently of the browser. A dated value may be old."""
    descriptor = json.loads((site / "editions.json").read_bytes())["current"]
    files = json.loads((site / "data/manifest.json").read_bytes())["files"]
    frame = study_frame(policy)
    names = {key: r["name"] for key, r in frame.items()}
    measures, reference, profiles = {}, None, {}
    for f in files:
        if f["path"] == "data/intl/intl_govtech_ai_guidelines.json":
            reference = f["sha256"]
        if f["kind"] not in ("intl_compare", "intl_cross_section"):
            continue
        doc = json.loads((site / f["path"]).read_bytes())
        if doc.get("key") == "lang" or doc["id"] == ACCESS:
            continue
        if doc["id"] == "intl_imf_aiax_postings":
            profiles = {c["iso2"]: c["postings"] for c in doc["countries"]}
        rows = comparison_rows(doc, names)
        check(rows and doc["id"] == f["id"] and f["id"] not in measures, "Empty or duplicate comparison")
        measures[f["id"]] = rows, max(r[0] for r in rows.values()), f["sha256"]

    check(reference and (INDIVIDUAL_USE | BUSINESS_USE) <= measures.keys(), "Missing comparison files or surveys")
    cells = {}
    summary = Counter()
    areas = {}
    for key, name in names.items():
        r = frame.get(key, {})
        trends, recent, values = set(), set(), set()
        for sid, (rows, latest, file_hash) in measures.items():
            date, start, reason = rows.get(key, ("", "", "No complete value"))
            if date:
                values.add(sid)
            if start:
                trends.add(sid)
                if date == latest:
                    recent.add(sid)
            profile = profiles.get(key) if sid == "intl_imf_aiax_postings" else None
            sample = [f"{profile[k]:g}" for k in ("year", "group", "english_pct", "skills_pct")] if profile else [""] * 4
            cells[key, sid] = [r.get("region", ""), r.get("code", ""), key, name, sid, date, latest, start,
                               str(int(bool(start))), reason, str(int(date == latest)), *sample, file_hash, reference,
                               descriptor["manifest"], descriptor["ref"] or "", use_survey(sid), PLATFORMS.get(sid, "")]
        if r:
            other = bool(trends - {"intl_imf_aiax_postings"})
            narrow = other or ("intl_imf_aiax_postings" in trends and profiles[key]["group"] <= 2)
            counts = dict(n=1, value=int(bool(values)), year=int(bool(trends)), recent=int(bool(recent)),
                          without_imf=int(other), limited=int(narrow), **survey_counts(trends),
                          platforms=int(bool(trends & PLATFORMS.keys())),
                          without_platforms=int(bool(trends - PLATFORMS.keys())),
                          use_latest=survey_counts(recent)["use"])
            summary.update(counts)
            areas.setdefault(r["region"], Counter()).update(counts)
    print(f"Coverage | {len(measures)} measures, {summary['n']} GovTech economies, {summary['value']} with a value, "
          f"{summary['year']} with a local year comparison, {summary['recent']} at the latest period per measure, "
          f"{summary['without_imf']} using local periods without IMF postings, "
          f"{summary['limited']} restricting IMF to Lightcast groups 1 and 2.")
    print(f"Platforms | {summary['platforms']} with a comparison for ChatGPT or GitHub, "
          f"{summary['without_platforms']} without these platforms, "
          f"{summary['year'] - summary['without_platforms']} with only these platforms.")
    print(f"AI use surveys | {summary['use']} with a local year comparison for either population, "
          f"{summary['individuals']} for individuals, {summary['businesses']} for businesses, "
          f"{summary['both']} for both, {summary['use_latest']} at the latest period for each measure.")
    for region, totals in sorted(areas.items()):
        print(f"  {region} | {totals['value']} with a value, {totals['year']} with a year comparison, "
              f"{totals['n']} economies. AI use survey comparisons in {totals['use']}. "
              f"Year comparisons without ChatGPT and GitHub in {totals['without_platforms']}.")
    if downloaded:
        with downloaded.open(encoding="utf-8-sig", newline="") as stream:
            records = csv.reader(stream)
            check(next(records) == ("region govtech_code place_code place dataset_id last_complete_here "
                  "last_complete_anywhere year_start one_year_available why_unavailable at_latest_period "
                  "sample_year lightcast_group postings_english_pct postings_any_skills_pct "
                  "file_sha256 frame_sha256 edition_manifest_sha256 edition ai_use_survey activity_platform").split(), "Unexpected coverage header")
            for row in records:
                check(len(row) == 21 and cells.pop((row[2], row[4]), None) == row, "Unexpected or changed coverage row")
        check(not cells, "Missing coverage rows")
        print(f"Matched all {len(names) * len(measures)} coverage rows, including places outside the study.")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--site", type=Path, default=Path(__file__).resolve().parent, help="unzipped edition directory")
    parser.add_argument("--archive", type=Path, nargs="+", metavar="ZIP", help="check one or more archived site ZIPs")
    parser.add_argument("--brazil", type=Path, metavar="ZIP", help="English ODS archive for TIC Domicílios 2025")
    parser.add_argument("--brazil-firms", type=Path, nargs="+", metavar="ZIP",
                        help="Portuguese TIC Empresas ODS archives for all editions shown")
    parser.add_argument("--singapore", type=Path, metavar="JSON", help="SingStat M651551 table with row definitions")
    parser.add_argument("--govtech", type=Path, metavar="XLSX", help="December 2025 GovTech workbook")
    parser.add_argument("--debate", type=Path, nargs=2, metavar=("ZIP", "CSV"), help="sessions 65–79 and 77–80")
    parser.add_argument("--coverage", type=Path, metavar="CSV", help="All places CSV from the World page")
    parser.add_argument("--postings", type=Path, nargs=2, metavar=("MONTHLY", "ANNUAL"), help="IMF SDMX XML files")
    parser.add_argument("--firms", type=Path, metavar="ZIP", help="World Bank replication package 712")
    parser.add_argument("--paper", type=Path, metavar="PDF", help="World Bank Working Paper 11531")
    parser.add_argument("--questionnaire", type=Path, metavar="PDF", help="India AI follow-up questionnaire")
    parser.add_argument("--signals", type=Path, help="Signals ZIP or original work-related country CSV")
    parser.add_argument("--topics", type=Path, metavar="CSV", help="GitHub Innovation Graph topics.csv")
    parser.add_argument("--employment", type=Path, metavar="CSV", help="ILOSTAT annual occupation file or saved CSV extract")
    parser.add_argument("--internet", type=Path, nargs=2, metavar=("INDICATOR", "COUNTRIES"), help="WDI JSON inputs")
    args = parser.parse_args()
    site = args.site.resolve()
    def read(suffix):
        return json.loads((site / "data/intl" / f"intl_{suffix}.json").read_bytes())
    try:
        edition(site)
        policy = read("govtech_ai_guidelines")
        if args.archive:
            index = json.loads((site / "editions.json").read_bytes())
            here = dict(index["current"], checksums=digest((site / "SHA256SUMS").read_bytes()))
            current = json.loads((site / "data/manifest.json").read_bytes())
            hashes = {x["path"]: x["sha256"] for x in current["files"]}
            frame = study_frame(policy)
            for path in args.archive:
                compare_archive(path, [here, *index["previous"]], hashes, frame)
        brazil(read("br_genai_use"), args.brazil)
        brazil_firms(read("br_firm_ai_use"), args.brazil_firms)
        singapore(read("sg_business_ai_use"), args.singapore)
        government(policy, args.govtech)
        postings(read("imf_aiax_postings"), policy, args.postings)
        firms(read("wb_firm_ai_use"), args.firms, args.paper, args.questionnaire)
        signals(read("openai_work_messages"), args.signals)
        topics(read("github_ai_pushers"), read("github_llm_pushers"), args.topics)
        employment(read("ilo_ict_annual"), read("ilo_clerks_annual"), policy, args.employment)
        internet(read("itu_internet_use"), args.internet)
        coverage(site, policy, args.coverage)
        speeches(read("un_debate_ai"), args.debate)
        if not (args.brazil and args.brazil_firms and args.govtech and args.debate and args.postings and args.singapore
                and args.firms and args.paper and args.questionnaire and args.signals and args.topics and args.internet and args.employment):
            print("Only supplied source files were compared. See --help for the optional inputs.")
    except (ValueError, TypeError, AttributeError, OSError, KeyError, IndexError, csv.Error, ET.ParseError, zipfile.BadZipFile, StopIteration) as exc:
        parser.exit(1, f"Check failed. {exc}\n")


if __name__ == "__main__":
    main()
