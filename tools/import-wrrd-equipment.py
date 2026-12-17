#!/usr/bin/env python3
"""
Add the cybernetics, drugs and special ammunition from the WOIN Rules Reference Document (woinrules.com) to the Equipment
compendium source. The WRRD is Open Game Content under the OGL 1.0a (see LICENSE-OGL.txt). Text is copied exactly as
written, including its typos.

Usage:
    python3 -I tools/import-wrrd-equipment.py PAGES_DIR

PAGES_DIR holds equipment_cybernetics.html, equipment_drugs.html and equipment_special-ammunition.html.
Safe to re-run: entries keep their ids and are replaced.
"""
import hashlib
import html as htmlmod
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ITEMS = ROOT / "packs/_source/items.json"
BOOK = "WOIN Rules Reference Document"
LABEL = {"cybernetic": "Cybernetics", "drug": "Drugs", "ammunition": "Special Ammunition"}
IMG = {"cybernetic": "icons/svg/lightning.svg", "drug": "icons/svg/pill.svg", "ammunition": "icons/svg/target.svg"}


def pool(selector, always=True):
    return {"selector": selector, "dice": 1, "label": "", "always": always}


def stat(name, value, damage_type=""):
    return {"stat": name, "value": value, "damageType": damage_type, "label": ""}


# What each enhancement does automatically. "always" bonuses apply to every matching roll; the others are offered when
# rolling, because they only apply in some situations. Anything else stays in the text.
CYBERNETIC_BONUSES = {
    "Artificial arm": {"poolBonuses": [pool("attr:str")]},
    "Artificial leg": {"poolBonuses": [pool("attr:agi")]},
    "Digiclaws": {"statBonuses": [stat("unarmedDice", 1)]},
    "Durarmor/sub-dermal plating": {"statBonuses": [stat("soakNatural", 5)]},
    "Duraskin": {"statBonuses": [stat("soakNatural", 2), stat("soakNatural", 5, "heat")]},
    "Exosuit, partial": {"poolBonuses": [pool("attr:str")]},
    "Exosuit, full": {"poolBonuses": [pool("attr:str"), pool("attr:agi")]},
    "Hormonal regulators": {"poolBonuses": [pool("attr:cha", False)]},
    "Input jacks": {"poolBonuses": [pool("skill:computers")]},
    "Memory chip": {"poolBonuses": [pool("attr:log")]},
    "Olfactory sensors": {"poolBonuses": [pool("attr:int", False)]},
    "Psionic scrambler": {"statBonuses": [stat("defenseMental", 5)]},
    "Skeletal reinforcement": {"poolBonuses": [pool("attr:end")]},
    "Voice synthesizer": {"poolBonuses": [pool("attr:cha", False)]},
}
# Table name -> the paragraph that describes it, where they differ.
PARAGRAPHS = {
    "Artificial arm": "Artificial Limbs", "Artificial leg": "Artificial Limbs", "Exosuit, partial": "Exosuit",
    "Exosuit, full": "Exosuit", "Injector implant": "Injector Implants", "Retinal implant": "Retinal Implants",
    "Survival compound": "Survival compounds", "Tranquilizer, medium": "Tranquilizer", "Tranquilizer, large": "Tranquilizer",
    "Tranquilizer, huge": "Tranquilizer", "Tranquilizer, enormous": "Tranquilizer",
}
RETINAL = ("Night vision ", "Telescopic ", "Magnifying ", "Infra-red ")


def lines_of(path):
    """The page's main content, one paragraph or table row per line."""
    s = Path(path).read_text(errors="ignore")
    s = s[s.index('role="main"'):]
    s = re.sub(r"<(script|style|noscript).*?</\1>", "", s, flags=re.S | re.I)
    s = re.sub(r"</(p|h[1-6]|tr|li|div)>", "\n", s)
    text = htmlmod.unescape(re.sub(r"<[^>]+>", "", s[s.index(">") + 1:]))
    lines = [re.sub(r"\s+", " ", x).strip() for x in text.split("\n")]
    return [x for x in lines if x]


def make_id(*key):
    n = int.from_bytes(hashlib.sha1("|".join(key).encode()).digest(), "big")
    alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    out = ""
    for _ in range(16):
        n, r = divmod(n, 62)
        out += alphabet[r]
    return out


def esc(s):
    return htmlmod.escape(s, quote=False)


def table(header, row):
    th = "".join(f"<th>{esc(h)}</th>" for h in header)
    td = "".join(f"<td>{esc(c)}</td>" for c in row)
    return f'<table class="woin-stats"><thead><tr>{th}</tr></thead><tbody><tr>{td}</tr></tbody></table>'


def lead(para, name):
    return f"<p><strong>{esc(name)}.</strong> {esc(para[len(name) + 1:].strip())}</p>"


def paragraph(lines, name):
    """The paragraph starting "Name." (any case), plus Retinal Implants' list of abilities."""
    wanted = PARAGRAPHS.get(name, name)
    for i, line in enumerate(lines):
        if line.lower().startswith(wanted.lower() + "."):
            body = lead(line, line[:len(wanted)])
            if wanted == "Retinal Implants":
                body += "".join(f"<p>{esc(x)}</p>" for x in lines[i + 1:i + 5] if x.startswith(RETINAL))
            return body
    raise SystemExit(f"No description for {name}")


def rows(lines, pattern):
    return [m.groups() for m in map(re.compile(pattern).match, lines) if m]


def base(kind, setting, name, description, cost, weight=0, **extra):
    system = {"description": description, "source": {"setting": setting, "book": BOOK}, "al": None, "equipped": False,
              "carried": True, "quantity": 1, "weight": weight, "cost": cost, "category": kind, "armorType": "",
              "ineffective": "", "poolBonuses": [], "statBonuses": [], **extra}
    return {"_id": make_id("items", "wrrd", kind, name), "name": name, "type": "equipment", "img": IMG[kind], "system": system,
            "effects": [], "sort": 0, "ownership": {"default": 0}, "flags": {}}


def cybernetics(lines):
    found = rows(lines, r"^(.+?) (Major|Minor) ([\d,]+) (.+)$")
    # An installed implant is always working, so these start out equipped, which is what turns their bonuses on.
    return [base("cybernetic", "new", name, table(["Enhancement", "Type", "Cost (cr)", "Effect"], [name, kind, cost, effect])
                 + paragraph(lines, name), cost, equipped=True, **CYBERNETIC_BONUSES.get(name, {}))
            for name, kind, cost, effect in found]


def drugs(lines):
    found = rows(lines, r"^(.+?) ([\d,]+) (Pill|Injection/Pill|Injection|Gel) (I{1,3}|IV)$")
    return [base("drug", "new", name, table(["Drug", "Cost (cr)", "Delivery", "Addiction Class"], [name, cost, delivery, klass])
                 + paragraph(lines, name), cost) for name, cost, delivery, klass in found]


def ammunition(lines):
    found = [m for m in map(re.compile(r"^(.+?) \((\d+) \$/cr\)\. (.+)$").match, lines) if m]
    intro = next(x for x in lines if x.startswith("Special ammunition can be obtained"))
    # Clips of 20 rounds weighing 1 lb, sold in $ or cr: modern and future, so not tied to one setting.
    return [base("ammunition", "universal", m.group(1), f"<p><strong>{esc(m.group(1))} ({m.group(2)} $/cr).</strong> {esc(m.group(3))}</p>"
                 + f"<p>{esc(intro)}</p>",
                 m.group(2), weight=1) for m in found]


def main(pages):
    pages = Path(pages)
    built = (cybernetics(lines_of(pages / "equipment_cybernetics.html")) + drugs(lines_of(pages / "equipment_drugs.html"))
             + ammunition(lines_of(pages / "equipment_special-ammunition.html")))
    counts = {k: sum(d["system"]["category"] == k for d in built) for k in LABEL}
    expected = {"cybernetic": 20, "drug": 23, "ammunition": 4}
    if counts != expected:
        raise SystemExit(f"Expected {expected}, found {counts}")
    pack = json.load(open(ITEMS))
    stats = pack["documents"][0]["_stats"]
    for kind, label in LABEL.items():
        fid = make_id("items", "folder", "wrrd", kind)
        if not any(f["_id"] == fid for f in pack["folders"]):
            pack["folders"].append({"_id": fid, "name": label, "type": "Item", "folder": None, "sorting": "a", "sort": 0, "color": None,
                                    "description": "", "flags": {}, "_stats": stats})
        for doc in built:
            if doc["system"]["category"] == kind:
                doc.update(folder=fid, _stats=stats)
    ids = {d["_id"] for d in built}
    pack["documents"] = [d for d in pack["documents"] if d["_id"] not in ids] + built
    ITEMS.write_text(json.dumps(pack, indent=1, ensure_ascii=False) + "\n")
    print(counts, "total", len(pack["documents"]))


if __name__ == "__main__":
    main(sys.argv[1])
