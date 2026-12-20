"""Check an unpacked Friction Index edition. Python 3.10+, standard library only.

Run python3 -B reproduce.py in the site directory to verify the published file
list and recompute three geographic charts from their underlying rows. Provide
the optional original downloads listed at editions.html#reproduce to also check
against the source tables and research copies. This program reads local files,
makes no requests and writes no data. See LICENSE for the MIT licence.

Checksums detect changes relative to the included list. Compare the list itself
with the separate public Git receipt before relying on its origin. These checks
do not establish survey validity, causation or independent human confirmation.
"""
from __future__ import annotations

from collections import Counter
from pathlib import Path
import argparse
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


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--site", type=Path, default=Path(__file__).resolve().parent, help="unzipped edition directory")
    parser.add_argument("--brazil", type=Path, metavar="ZIP", help="English ODS archive for TIC Domicílios 2025")
    parser.add_argument("--govtech", type=Path, metavar="XLSX", help="December 2025 GovTech workbook")
    parser.add_argument("--debate", type=Path, nargs=2, metavar=("ZIP", "CSV"), help="sessions 65–79 and 77–80")
    args = parser.parse_args()
    site = args.site.resolve()
    def read(suffix):
        return json.loads((site / "data/intl" / f"intl_{suffix}.json").read_bytes())
    try:
        edition(site)
        brazil(read("br_genai_use"), args.brazil)
        government(read("govtech_ai_guidelines"), args.govtech)
        speeches(read("un_debate_ai"), args.debate)
        if not (args.brazil and args.govtech and args.debate):
            print("Only supplied source files were compared. See --help for the optional inputs.")
    except (ValueError, OSError, KeyError, IndexError, ET.ParseError, zipfile.BadZipFile, StopIteration) as exc:
        parser.exit(1, f"Check failed. {exc}\n")


if __name__ == "__main__":
    main()
