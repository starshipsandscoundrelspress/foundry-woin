#!/usr/bin/env python3
"""
Build compendium source JSON from saved pages of the WOIN Rules Reference Document (woinrules.com).

The WRRD is Open Game Content under the OGL 1.0a (see LICENSE-OGL.txt). Descriptions are copied exactly as written;
only names, prerequisites and statistics are split out into fields.

Usage:
    python3 -I tools/import-wrrd.py PAGES_DIR OUT_DIR

PAGES_DIR holds the saved pages, named after their URL path with "/" replaced by "_", e.g.
    characters_skills.html, characters_careers_fantasy-careers.html, characters_heritages_fantasy-heritages_goblin.html
OUT_DIR receives skills.json, exploits.json, heritages.json and careers.json.
"""
import hashlib
import html as htmlmod
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

SYSTEM = "woin"
SOURCE_BOOK = "WOIN Rules Reference Document"

ATTRIBUTES = {"STR": "str", "AGI": "agi", "END": "end", "INT": "int", "LOG": "log", "WIL": "wil", "CHA": "cha",
              "LUC": "luc", "REP": "rep", "MAG": "mag", "CHI": "chi", "PSI": "psi"}
ATTRIBUTE_NAMES = {"STRENGTH": "STR", "AGILITY": "AGI", "ENDURANCE": "END", "INTUITION": "INT", "LOGIC": "LOG",
                   "WILLPOWER": "WIL", "CHARISMA": "CHA", "REPUTATION": "REP", "LUCK": "LUC"}
SIZES = ["tiny", "small", "medium", "large", "enormous", "gigantic", "colossal", "titanic"]
SETTING_FOR = {"fantasy": "old", "modern": "now", "future": "new"}

IMG = {
    "skill": "icons/svg/book.svg",
    "exploit": "icons/svg/upgrade.svg",
    "heritage": "icons/svg/mystery-man.svg",
    "career": "icons/svg/statue.svg",
    "origin": "icons/svg/house.svg"
}


# --------------------------------------------------------------------------------------------------------------------
# Page parsing
# --------------------------------------------------------------------------------------------------------------------

BLOCK_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6", "p", "li"}


class BlockParser(HTMLParser):
    """Splits a Google Sites page into blocks: {tag, text, html, lead} where lead is the leading bold text."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks, self.cur, self.inline, self.skip, self.nested = [], None, [], 0, 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "head"):
            self.skip += 1
            return
        if self.skip:
            return
        if tag in BLOCK_TAGS:
            if self.cur is not None and tag == "p" and self.cur["tag"] == "li":
                self.nested += 1
                return
            self.flush()
            self.cur = {"tag": tag, "parts": []}
            return
        if tag in ("span", "b", "strong", "i", "em"):
            style = dict(attrs).get("style") or ""
            self.inline.append((tag in ("b", "strong") or "font-weight: 700" in style,
                                tag in ("i", "em") or "font-style: italic" in style))

    def handle_endtag(self, tag):
        if tag in ("script", "style", "head"):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag in BLOCK_TAGS:
            if tag == "p" and self.nested:
                self.nested -= 1
                return
            self.flush()
        elif tag in ("span", "b", "strong", "i", "em") and self.inline:
            self.inline.pop()

    def handle_data(self, data):
        if self.skip or self.cur is None:
            return
        self.cur["parts"].append((data, any(b for b, _ in self.inline), any(i for _, i in self.inline)))

    def flush(self):
        if self.cur is None:
            return
        parts = [(d.replace("\xa0", " "), b, i) for d, b, i in self.cur["parts"]]
        text = re.sub(r"\s+", " ", "".join(p[0] for p in parts)).strip()
        if text:
            lead = ""
            for d, b, _ in parts:
                if not lead and not d.strip():
                    continue
                if not b:
                    break
                lead += d
            pieces = []
            for d, b, i in parts:
                s = htmlmod.escape(d, quote=False)
                if s.strip():
                    if b:
                        s = f"<strong>{s}</strong>"
                    if i:
                        s = f"<em>{s}</em>"
                pieces.append(s)
            h = re.sub(r"\s+", " ", "".join(pieces)).strip()
            for tag in ("strong", "em"):
                h = h.replace(f"</{tag}><{tag}>", "").replace(f"</{tag}> <{tag}>", " ")
            self.blocks.append({"tag": self.cur["tag"], "text": text, "html": h,
                                "lead": re.sub(r"\s+", " ", lead).strip()})
        self.cur = None


def page_blocks(path):
    p = BlockParser()
    p.feed(Path(path).read_text(encoding="utf8", errors="ignore"))
    p.flush()
    blocks = p.blocks
    start = next((i for i, b in enumerate(blocks) if b["tag"] == "h1"), 0)
    out = []
    for b in blocks[start:]:
        if b["text"].startswith(("Report abuse", "Google Sites", "Page details")):
            break
        out.append(b)
    return out


# --------------------------------------------------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------------------------------------------------

def make_id(*key):
    """Deterministic 16-character id, so re-running the import keeps links and world references stable."""
    digest = hashlib.sha1("|".join(key).encode()).digest()
    alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    n = int.from_bytes(digest, "big")
    out = ""
    for _ in range(16):
        n, r = divmod(n, 62)
        out += alphabet[r]
    return out


def uuid(pack, doc_id):
    return f"Compendium.{SYSTEM}.{pack}.Item.{doc_id}"


def para(block):
    tag = "p" if block["tag"] in ("p", "li") else block["tag"]
    if tag.startswith("h"):
        tag = "h3" if tag in ("h2", "h3") else "h4"
    return f"<{tag}>{block['html']}</{tag}>"


def stats():
    return {"coreVersion": "13.351", "systemId": SYSTEM, "systemVersion": "0.3.0", "createdTime": None, "modifiedTime": None, "lastModifiedBy": None, "compendiumSource": None, "duplicateSource": None, "exportSource": None}


def item(pack, key, name, type_, system, img, folder=None):
    return {"_id": make_id(pack, key), "name": name, "type": type_, "img": img, "system": system, "effects": [],
            "folder": folder, "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": stats()}


def folder(pack, key, name, parent=None, sort=0):
    return {"_id": make_id(pack, "folder", key), "name": name, "type": "Item", "folder": parent, "sorting": "a",
            "sort": sort, "color": None, "description": "", "flags": {}, "_stats": stats()}


def source(setting):
    return {"setting": setting, "book": SOURCE_BOOK}


# Exploits that were first imported under a cut-off name. Their ids come from that name, so existing links keep working.
FIRST_IMPORTED_AS = {
    "career-modern|Con Artist|Beguiling": "Beguiling. Y",
    "career-modern|Gambler|Lucky streak": "Lucky strea",
    "career-modern|Sensei/Sifu|Teacher": "Teacher. Y",
    "career-modern|Spy|Off the grid": "Off the gr",
    "career-modern|Stuntman|Jumping off buildings": "Jumping off buildin",
}

LEAD_LABEL = re.compile(r"^(Prerequisites?|Attributes|Skill [Cc]hoices|Size(/[Tt]ype)?|Type)\s*:", re.I)


def split_exploit(block):
    """
    Split an exploit block "Name (requires X). Text" into (name, prerequisites, body html).
    The name comes from the bold lead; the body keeps the source text exactly.
    """
    lead = block["lead"].strip()
    h = block["html"]
    if lead:
        # Remove the bold lead from the HTML. It can be several runs: "<strong>Name (requires </strong><em><strong>...".
        h = re.sub(r"^<strong>.*?</strong>(?:(?:<em>)?<strong>.*?</strong>(?:</em>)?)*", "", h, count=1)
        # The site's bold sometimes starts or stops mid-word: "Lucky strea|k. You may", "Teacher. Y|ou are able".
        if re.match(r"[a-z]", h):
            m = re.match(r"^(.+[.!?]) ([A-Z])$", lead)
            if m:
                lead, h = m.group(1), m.group(2) + h
            else:
                tail = re.match(r"[a-z]+", h).group()
                lead, h = lead + tail, h[len(tail):]
        h = h.strip()
    else:
        # Some entries aren't bold: the name runs to the first sentence break ("Troublesense. You...", "Freeze! You...").
        m = re.match(r"^(.{1,60}?[.!?])\s", block["text"])
        lead = m.group(1)
        h = h[len(htmlmod.escape(lead, quote=False)):].strip() if h.startswith(htmlmod.escape(lead, quote=False)) \
            else re.sub(r"^.{1,60}?[.!?]\s", "", h, count=1)
    name, req = split_requires(lead.rstrip(" ").rstrip(".").strip())
    # A non-bold "(requires ...)" may follow the bold name.
    if h.startswith(("(", "[")) and re.match(r"^[(\[]\s*requires", h, re.I):
        inner, rest = take_bracketed(h)
        req = req or re.sub(r"^requires\s+", "", inner, flags=re.I).strip()
        h = rest
    h = re.sub(r"^\.\s*", "", h).strip()
    # d66 mutation entries are written "11) Enhanced Strength".
    roll = None
    dm = re.match(r"^(\d{2})\)\s*(.+)$", name)
    if dm:
        roll, name = dm.group(1), dm.group(2)
    name = name.rstrip(".").strip()
    return name, req, f"<p>{h}</p>" if h else "", roll


def take_bracketed(s):
    """Split "(a [b] c) rest" into ("a [b] c", "rest"), honoring nested brackets."""
    pairs = {"(": ")", "[": "]"}
    depth, close = 0, pairs[s[0]]
    for i, ch in enumerate(s):
        if ch in pairs:
            depth += 1
        elif ch in (")", "]"):
            depth -= 1
            if depth == 0:
                return s[1:i].strip(), s[i + 1:].strip()
    return s[1:].strip(), ""


def split_requires(lead):
    """Split "Name (requires X; [Y] skill)" or "Name [requires X]" into (name, prerequisites)."""
    m = re.search(r"\s*[(\[]\s*requires\b", lead, re.I)
    if not m:
        return lead.strip(), ""
    inner, _ = take_bracketed(lead[m.start():].strip())
    return lead[:m.start()].strip(), re.sub(r"^requires\s+", "", inner, flags=re.I).strip()


def parse_attributes(text):
    """Parse "LOG +1, END +1, MAG +1, REP +1" (and heritage variants) into fixed bonuses, choice groups, and a note."""
    body = re.sub(r"^Attributes:\s*", "", text, flags=re.I).strip().rstrip(".")
    fixed, choices, notes = {}, [], []
    # Entries are usually comma-separated, but some lists omit commas ("AGI +1 INT +1").
    body = re.sub(r"([+\-–−]\s*\d+)\s+(?=[A-Za-z]{3}\s*[+\-–−])", r"\1, ", body)
    bonus = re.compile(r"^([A-Za-z]{3})\s*([+\-–−])\s*(\d+)$")
    for part in [p.strip() for p in re.split(r",\s*(?:and\s+)?", body) if p.strip()]:
        m = bonus.match(part)
        if m and m.group(1).upper() in ATTRIBUTES:
            sign = 1 if m.group(2) == "+" else -1
            key = ATTRIBUTES[m.group(1).upper()]
            fixed[key] = fixed.get(key, 0) + sign * int(m.group(3))
            continue
        # "WIL +1 or CHI +1": a choice between attributes.
        alts = [bonus.match(a.strip()) for a in re.split(r"\s+or\s+", part)]
        if (len(alts) > 1) and all(a and a.group(1).upper() in ATTRIBUTES for a in alts) \
                and len({a.group(3) for a in alts}) == 1:
            choices.append({"count": 1, "amount": int(alts[0].group(3)),
                            "options": [ATTRIBUTES[a.group(1).upper()] for a in alts], "distinct": True})
            continue
        m = re.match(r"^add\s+(\d+)\s+to\s+any\s+attribute$", part, re.I)
        if m:
            choices.append({"count": 1, "amount": int(m.group(1)), "options": [], "distinct": True})
            continue
        m = re.match(r"^(?:add\s+)?a\s+further\s+\+?(\d+)\s+to\s+one\s+other\s+attribute$", part, re.I)
        if m:
            choices.append({"count": 1, "amount": int(m.group(1)), "options": [], "distinct": True})
            continue
        notes.append(part)
    return {"fixed": fixed, "choices": choices, "note": ", ".join(notes), "chosen": []}


def looks_like_attributes(text):
    body = re.sub(r"^Skill [Cc]hoices:\s*", "", text).strip().rstrip(".")
    parts = [p.strip() for p in body.split(",") if p.strip()]
    return bool(parts) and all(re.match(r"^[A-Za-z]{3}\s*[+\-–−]\s*\d+$", p) for p in parts)


def parse_skill_choices(text):
    body = re.sub(r"^Skill [Cc]hoices:\s*", "", text).strip()
    if re.match(r"^any\.?$", body, re.I):
        return [], True
    tokens = [t.strip().rstrip(".").strip() for t in body.split(",")]
    return [t for t in tokens if t], False


def parse_time(heading):
    m = re.search(r"[(\[]\s*([^)\]]+?)\s+years?\s*[)\]]", heading, re.I)
    name = re.sub(r"\s*[(\[][^)\]]*years?[)\]]\s*$", "", heading, flags=re.I).strip()
    return name, (m.group(1).replace(" ", "") if m else "")


# --------------------------------------------------------------------------------------------------------------------
# Skills
# --------------------------------------------------------------------------------------------------------------------

def import_skills(pages):
    blocks = page_blocks(pages / "characters_skills.html")
    texts = [b["text"] for b in blocks]
    skills = {}          # name -> {categories, description}
    order = []

    def add(name, category=None, description=None):
        name = name.strip().rstrip("*").strip()
        if not name:
            return
        if name not in skills:
            skills[name] = {"categories": [], "description": []}
            order.append(name)
        if category and category not in skills[name]["categories"]:
            skills[name]["categories"].append(category)
        if description and description not in skills[name]["description"]:
            skills[name]["description"].append(description)

    for i, t in enumerate(texts):
        m = re.match(r"^(.+) Skills$", t)
        if m and i + 1 < len(texts) and "," in texts[i + 1]:
            category = m.group(1).strip().lower()
            for name in texts[i + 1].split(","):
                add(name, category)

    # Notes from the page, attached to the skills they describe.
    def block_starting(prefix):
        return next((b for b in blocks if b["text"].startswith(prefix)), None)

    weapons = block_starting("Weapons.")
    armor = block_starting("Armor.")
    if weapons:
        w = para(weapons)
        for name in ("unarmed fighting", "melee weapon", "pistols", "rifles", "bows", "heavy weapons", "gunnery"):
            add(name, description=w)
        # Weapon types named in the note.
        for name in ("swords", "axes", "clubs", "knives"):
            add(name, "melee weapon", w)
        for name in ("bows", "pistols", "rifles", "heavy weapons"):
            add(name, "ranged weapon")
        for name in ("boxing", "wrestling", "brawling", "martial arts"):
            add(name, "unarmed fighting", w)
    if armor:
        for name in ("light armor", "medium armor", "heavy armor", "powered armor"):
            add(name, "armor", para(armor))
    for prefix, names in (("Computers includes", ["computers"]), ("Local knowledge is", ["local knowledge"]),
                          ("Navigation refers", ["navigation", "astrogation"])):
        b = block_starting(prefix)
        if b:
            for name in names:
                add(name, description=para(b))

    docs = []
    for name in order:
        s = skills[name]
        docs.append(item("skills", name, name, "skill", {
            "description": "".join(s["description"]), "source": source("universal"),
            "attribute": "", "rank": 0, "categories": s["categories"]
        }, IMG["skill"]))
    return {"folders": [], "documents": docs}


# --------------------------------------------------------------------------------------------------------------------
# Exploits shared builders
# --------------------------------------------------------------------------------------------------------------------

DAMAGE_TYPES = {"acid", "ballistic", "blunt", "crushing", "cold", "necrotic", "electricity", "force", "holy", "unholy",
                "heat", "ion", "light", "piercing", "poison", "psychic", "radiation", "slashing", "sonic"}
DAMAGE_ALIASES = {"fire": "heat", "death": "necrotic", "psionic": "psychic", "sound": "sonic", "electrical": "electricity"}
CONDITIONS = {"afraid", "angry", "bleeding", "blind", "burning", "charmed", "confused", "cursed", "dazed", "deaf",
              "disarmed", "downed", "exposed", "fatigued", "forgetful", "manic", "pained", "placid", "poisoned",
              "restrained", "sick", "sleeping", "slowed", "staggered"}


def damage_key(word):
    w = word.strip().lower()
    w = DAMAGE_ALIASES.get(w, w)
    return w if w in DAMAGE_TYPES else None


# Exploits the text says can be taken more than once ("You may take this exploit multiple times", "You may repeat
# this exploit", "If you take this a second time..."). Not "more than once per day" or "cannot repeat this feat".
REPEATABLE = re.compile(r"""
    (may|can)\s+(also\s+)?(take|select|choose|learn|gain)\s+(this|it|these)(\s+(exploit|power|mutation|ability|feat))?\s+
       (multiple|mltiple|several|more\s+than\s+once|again|a\s+second|twice|up\s+to|any\s+number|repeatedly)
  | (may|can)\s+repeat\s+this\s+(exploit|power|mutation)
  | (this|the)\s+(exploit|power|mutation)\s+(can|may)\s+be\s+(taken|selected|chosen)\s+(multiple|more\s+than\s+once|again|several|twice|up\s+to)
  | each\s+time\s+you\s+(take|select|choose)\s+(this|it\b)
  | if\s+you\s+take\s+(this(\s+(exploit|power|mutation))?|it)\s+(a\s+)?(second|third|again|twice)
  | if\s+this\s+(exploit|power|mutation)\s+is\s+taken\s+(a\s+second|again|twice)
  | must\s+take\s+this\s+exploit\s+again
""", re.I | re.X)

# Secrets granted by exploits: fixed secrets, a choice from a list, or a number from some categories (empty = any).
# Keyed by name; applied only when the text mentions secrets (another "Broad knowledge base" is an age exploit).
SECRET_GRANTS = {
    "Infernal mysteries": {"granted": ["Demon"]},
    "Elemental druid": {"options": ["Air", "Earth", "Fire", "Water"], "count": 2},
    "Nature priest": {"granted": ["Beast", "Plant"]},
    "Nature's secrets": {"granted": ["Plant", "Beast"]},
    "Inquisitor's sight": {"granted": ["Humanoid"]},
    "Necromantic Lore": {"granted": ["Death", "Shadow"]},
    "Secrets": {"count": 4},
    "Broad knowledge base": {"count": 2, "categories": ["element", "creature"]},
    "Arcane knowledge base": {"count": 1, "categories": ["element"]},
    "Arcane secret": {"count": 1, "categories": ["element", "creature", "virtue"]},
}


# SOAK granted by exploits, as stat bonuses: (kind, value, damage type or "" for all). Only unconditional SOAK of a
# fixed type, as first taken; applied only when the text mentions SOAK. Not automated: SOAK while raging (Frenzy),
# against magic (Magic resistance, not a damage type), chosen energy types (Elemental Resistance, Energy Absorption),
# and SOAK from armor or shields.
PHYSICAL = ["blunt", "crushing", "piercing", "slashing", "ballistic"]
SOAK_GRANTS = {
    "Acid Blood": [("natural", 5, "acid")],
    "Alcoholic": [("natural", 2, "")],
    "Arcane Shield": [("special", 6, "")],
    "Armor": [("natural", 5, "")],
    "Battered": [("natural", 5, "blunt")],
    "Battle scars": [("natural", 2, "")],
    "Bred for war": [("natural", 3, "")],
    "Broken every bone": [("natural", 5, "")],
    "Chrome Skin": [("natural", 5, "heat")],
    "Corpse visage": [("natural", 5, "")],
    "Displaced Organs": [("natural", 2, "")],
    "Fire resistance": [("special", 5, "heat")],
    "Fire-resistant": [("natural", 5, "heat")],
    "Furry": [("natural", 5, "cold")],
    "G-forces": [("natural", 5, "crushing")],
    # Iron skin (fantasy) raises Leathery skin's +2 to +4.
    "Iron skin": [("natural", 2, "")],
    "Iron Skin": [("natural", 2, "")],
    "Keelhauled": [("natural", 2, "")],
    "Leathery skin": [("natural", 2, "")],
    "Poison resistance": [("natural", 5, "poison")],
    "Poisoner": [("natural", 5, "poison")],
    "Street tough": [("natural", 2, "")],
    "Thick Hide": [("stacking", 2, t) for t in PHYSICAL],
    "Tough as Nails": [("stacking", 2, "")],
    "Toughness": [("natural", 5, "")],
    "Toxic gases": [("natural", 5, "poison")],
}


# Permanent attribute bonuses granted by exploits, as stat bonuses: (attribute, value). Only flat bonuses; applied only
# when the text names the attribute. Not automated: bonuses that depend on passing a check (Bachelor, Masters, Doctorate
# and Diagnosis, "with honors"/"if you succeed").
ATTRIBUTE_GRANTS = {
    "Hook": ("rep", 1), "Special Enemy": ("rep", 2), "Box-office star": ("rep", 2), "B-movie": ("rep", 1),
    "Great discovery": ("rep", 2), "Officer training": ("rep", 2), "Bank job": ("rep", 1), "Danger pay": ("rep", 1),
    "Union": ("rep", 2), "Consultant": ("rep", 2), "Local elections": ("rep", 1), "Regional elections": ("rep", 2),
    "Big scoop": ("rep", 2), "Chess club": ("log", 1), "Professor": ("rep", 1), "Command school": ("rep", 2),
    "Academy tutor": ("rep", 2), "Academy professor": ("rep", 2), "First contact": ("rep", 1),
}


def attribute_grants(name, text):
    grant = ATTRIBUTE_GRANTS.get(name)
    if not grant or not re.search(rf"\b{grant[0].upper()}\b", text):
        return []
    return [{"stat": f"attr{grant[0].capitalize()}", "value": grant[1], "label": "", "damageType": ""}]


def soak_grants(name, text):
    if not re.search(r"\bSOAK\b", text):
        return []
    return [{"stat": f"soak{kind.capitalize()}", "value": value, "label": "", "damageType": damage_type}
            for kind, value, damage_type in SOAK_GRANTS.get(name, [])]


def secret_grants(name, text):
    grant = {"granted": [], "options": [], "count": 0, "categories": []}
    if re.search(r"\bsecrets?\b", text, re.I):
        grant.update(SECRET_GRANTS.get(name, {}))
    return grant


def detect_automation(name, body_html):
    """
    Pre-fill vulnerabilities, immunities and damage bonuses from an exploit's text. Damage bonuses are imported as
    optional (unchecked when rolling), since most apply only in some situations. Also whether the exploit is
    repeatable, the secrets it grants, and its SOAK and attribute bonuses (as stat bonuses).
    """
    text = htmlmod.unescape(re.sub(r"<[^>]+>", "", body_html))
    out = {"vulnerabilities": [], "immunities": {"damage": [], "conditions": []}, "damageBonuses": [],
           "repeatable": bool(REPEATABLE.search(text)), "secrets": secret_grants(name, text),
           "statBonuses": soak_grants(name, text) + attribute_grants(name, text)}
    sentences = re.split(r"(?<=[.;])\s+", text)

    def vuln(type_word, dice):
        key = damage_key(type_word)
        if key and not any(v["type"] == key for v in out["vulnerabilities"]):
            out["vulnerabilities"].append({"type": key, "dice": int(dice)})

    for m in re.finditer(r"vulnerab\w*\s*\((\d)d6\)\s*to\s+(\w+)", text, re.I):
        vuln(m.group(2), m.group(1))
    for m in re.finditer(r"vulnerab\w*\s+(\d)d6\s*\((\w+)\)", text, re.I):
        vuln(m.group(2), m.group(1))
    for m in re.finditer(r"vulnerability to (\w+)[^.]*?increases to (\d)d6", text, re.I):
        vuln(m.group(1), m.group(2))

    for sentence in sentences:
        # Upgrades for taking the exploit again ("If you take this a second time...") aren't part of the first pick.
        if not re.search(r"immun", sentence, re.I) or re.search(r"(second|third) time", sentence, re.I):
            continue
        for m in re.finditer(r"immune to (?:all )?([\w ,/]+?) damage", sentence, re.I):
            for word in re.split(r",|/|\bor\b|\band\b", m.group(1)):
                key = damage_key(word.replace("all ", ""))
                if key and key not in out["immunities"]["damage"]:
                    out["immunities"]["damage"].append(key)
        if re.search(r"immun\w* to (?:all )?poisons\b", sentence, re.I):
            for k, field in (("poison", "damage"), ("poisoned", "conditions")):
                if k not in out["immunities"][field]:
                    out["immunities"][field].append(k)
        for m in re.finditer(r"\b(\w+) condition", sentence, re.I):
            key = m.group(1).lower()
            if key in CONDITIONS and key not in out["immunities"]["conditions"]:
                out["immunities"]["conditions"].append(key)

    damage_patterns = [r"\+(\d)d6 damage bonus", r"damage bonus[^.]*?to \+(\d)d6", r"\+(\d)d6 (?:to )?damage",
                       r"\+(\d)d6 to both attack and damage", r"additional \+?(\d)d6 (?:of )?(?:\w+ )?damage",
                       r"(\d)d6 (?:extra|bonus) damage"]
    for sentence in sentences:
        if re.search(r"to yourself|you take|damage to you\b", sentence, re.I):
            continue
        for pattern in damage_patterns:
            m = re.search(pattern, sentence, re.I)
            if m:
                selector = "unarmed" if re.search(r"unarmed", sentence, re.I) else "attack"
                out["damageBonuses"].append({"selector": selector, "dice": int(m.group(1)), "flat": 0, "label": name,
                                             "always": False})
                break
        if out["damageBonuses"]:
            break
    return out


ATTRIBUTE_CODES = {"STR", "AGI", "END", "INT", "LOG", "WIL", "CHA", "LUC", "REP", "MAG", "CHI", "PSI"}


def detect_attack(body_html):
    """Pre-fill the attack an exploit grants, when its text clearly describes one (e.g. Firebolt, Psi-blast)."""
    text = htmlmod.unescape(re.sub(r"<[^>]+>", "", body_html))
    attack = {"enabled": False, "weaponType": "ranged", "attribute": "agi", "skill": "", "defense": "ranged",
              "damage": "1d6", "types": [], "range": "", "damageBonus": False}
    if re.search(r"natural damage|unarmed damage", text, re.I):
        return attack
    # Upgrades for taking the exploit again aren't part of the first pick.
    text = " ".join(t for t in re.split(r"(?<=[.;])\s+", text) if not re.search(r"(second|third) time", t, re.I))
    damage = re.search(r"(?:does|doing|deals|dealing|causes|causing|you do|which does) (\d+d6(?:\s*\+\s*\d+)?)\s*(?:points of )?(\w+)? ?damage",
                       text, re.I)
    using = re.search(r"\(using your (\w{3}) attribute\)", text, re.I)
    versus = re.search(r"\b([A-Z]{3}) vs\.? (?:(MELEE|RANGED|MENTAL|VITAL) )?DEFENSE", text)
    kind = re.search(r"\b(ranged|melee)(?: or (?:ranged|melee))? (?:([A-Z]{3}) )?attack\b", text, re.I)
    targets = re.search(r"targets? (?:their |the target's |its )?(mental|vital|melee|ranged) defense", text, re.I)
    if not damage or not (using or versus or kind):
        return attack
    attack["enabled"] = True
    attack["damage"] = damage.group(1).replace(" ", "")
    key = damage_key(damage.group(2) or "")
    if key:
        attack["types"] = [key]
    ranged = bool(re.search(r"ranged|range increment|blast|bolt|within \d+'", text, re.I)) \
        and not (kind and kind.group(1).lower() == "melee")
    attack["weaponType"] = "ranged" if ranged else "melee"
    code = (using.group(1) if using else versus.group(1) if versus else (kind.group(2) or "") if kind else "").upper()
    if code in ATTRIBUTE_CODES:
        attack["attribute"] = code.lower()
    named = (versus and versus.group(2)) or (targets and targets.group(1))
    attack["defense"] = named.lower() if named else attack["weaponType"]
    rng = re.search(r"range increment (?:of |equal to your )?([\w']+(?: score)?)", text, re.I)
    within = re.search(r"within (\d+')", text)
    if rng:
        attack["range"] = rng.group(1)
    elif within and ranged:
        attack["range"] = within.group(1)
    return attack


class ExploitPack:
    def __init__(self):
        self.folders = {}
        self.docs = []

    def folder(self, key, name, parent=None):
        if key not in self.folders:
            self.folders[key] = folder("exploits", key, name, self.folders[parent]["_id"] if parent else None)
        return self.folders[key]["_id"]

    def add(self, block, *, kind, setting, key, folder_id, age=None, extra_flags=None):
        name, req, body, roll = split_exploit(block)
        id_name = FIRST_IMPORTED_AS.get(f"{key}|{name}", name)
        doc = item("exploits", f"{key}|{id_name}", name, "exploit", {
            "description": body, "source": source(setting), "exploitType": kind, "prerequisites": req,
            "creatureType": "", "attack": detect_attack(body), "poolBonuses": [],
            **detect_automation(name, body)
        }, IMG["exploit"], folder_id)
        if roll:
            doc["flags"] = {SYSTEM: {"d66": roll}}
        if age:
            doc["flags"].setdefault(SYSTEM, {})["age"] = age
        if extra_flags:
            doc["flags"].setdefault(SYSTEM, {}).update(extra_flags)
        self.docs.append(doc)
        return doc

    def export(self):
        return {"folders": list(self.folders.values()), "documents": self.docs}


def is_exploit_block(b):
    if b["tag"] not in ("li", "p"):
        return False
    if b["lead"]:
        return not LEAD_LABEL.match(b["lead"])
    # Non-bold list items written "Name. Text".
    return b["tag"] == "li" and bool(re.match(r"^[A-Z][^.!?,]{0,50}[.!?]\s", b["text"]))


# --------------------------------------------------------------------------------------------------------------------
# Careers and origins
# --------------------------------------------------------------------------------------------------------------------

def import_careers(pages, exploits):
    careers = {"folders": {}, "documents": []}
    root_career = exploits.folder("careers", "Career Exploits")
    root_origin = exploits.folder("origins", "Origin Exploits")
    for genre in ("fantasy", "modern", "future"):
        setting = SETTING_FOR[genre]
        for kind, path in (("career", f"characters_careers_{genre}-careers.html"),
                           ("origin", f"characters_origins_{genre}-origins.html")):
            f = pages / path
            if not f.exists():
                print(f"  missing {path}", file=sys.stderr)
                continue
            blocks = page_blocks(f)
            folder_key = f"{kind}-{genre}"
            label = f"{genre.capitalize()} {'Origins' if kind == 'origin' else 'Careers'}"
            careers["folders"].setdefault(folder_key, folder("careers", folder_key, label,
                                                             sort=(0 if kind == "origin" else 1)))
            career_folder = careers["folders"][folder_key]["_id"]
            exploit_parent = exploits.folder(f"{folder_key}", label, "origins" if kind == "origin" else "careers")

            current = None

            def finish():
                if current:
                    careers["documents"].append(current["doc"])

            for b in blocks:
                if b["tag"] == "h1":
                    continue
                if b["tag"] == "h2":
                    finish()
                    name, time = parse_time(b["text"])
                    doc = item("careers", f"{kind}|{genre}|{name}", name, "career", {
                        "description": "", "source": source(setting),
                        "attributes": {"fixed": {}, "choices": [], "note": "", "chosen": []},
                        "skills": {"options": [], "any": False, "count": 2, "ledger": []},
                        "exploits": {"granted": [], "options": [], "count": 1, "universal": True},
                        "origin": kind == "origin", "grade": 1, "time": time or "1d6", "years": [],
                        "prerequisites": ""
                    }, IMG["origin" if kind == "origin" else "career"], career_folder)
                    current = {"doc": doc, "desc": [], "folder": exploits.folder(f"{folder_key}|{name}", name, folder_key)}
                    continue
                if current is None:
                    continue
                sysd = current["doc"]["system"]
                lead = b["lead"]
                if re.match(r"prerequisites?\s*:", b["text"], re.I):  # not always bold
                    sysd["prerequisites"] = re.sub(r"^Prerequisites?\s*:\s*", "", b["text"], flags=re.I).strip()
                elif lead.lower().startswith("attributes"):
                    sysd["attributes"] = parse_attributes(b["text"])
                elif lead.lower().startswith("skill choices") and looks_like_attributes(b["text"]):
                    # Source errata: the modern Sniper labels its attribute line "Skill choices".
                    print(f"  errata: {current['doc']['name']} attribute line labelled 'Skill choices'", file=sys.stderr)
                    sysd["attributes"] = parse_attributes(re.sub(r"^Skill [Cc]hoices:", "Attributes:", b["text"]))
                elif lead.lower().startswith("skill choices"):
                    sysd["skills"]["options"], sysd["skills"]["any"] = parse_skill_choices(b["text"])
                elif is_exploit_block(b):
                    e = exploits.add(b, kind="career", setting=setting, key=f"{folder_key}|{current['doc']['name']}",
                                     folder_id=current["folder"])
                    sysd["exploits"]["options"].append(uuid("exploits", e["_id"]))
                else:
                    current["desc"].append(para(b))
                    sysd["description"] = "".join(current["desc"])
            finish()
    return {"folders": list(careers["folders"].values()), "documents": careers["documents"]}


# --------------------------------------------------------------------------------------------------------------------
# Heritages
# --------------------------------------------------------------------------------------------------------------------

HERITAGE_PAGES = {
    "universal": ["characters_heritages_human.html"],
    "old": ["clockfolk", "goblin", "grand-elf", "minotaur", "mountain-dwarf", "ogre", "orc", "smallfolk", "sylvan-elf"],
    "now": ["augmented", "chosen", "mutant"],
    "new": ["android", "borian", "felan", "ogron", "spartan", "vendalyrian"]
}
GENRE_OF = {"old": "fantasy", "now": "modern", "new": "future"}


def parse_size(text):
    body = re.sub(r"^Size(/[Tt]ype)?:\s*", "", text).strip()
    if ";" in body:
        size_part, _, type_part = body.partition(";")
    else:
        # "Small humanoid", "Medium fey (humanoid)"
        first, _, rest = body.partition(" ")
        size_part, type_part = (first, rest) if first.lower() in SIZES else (body, "")
    sizes = [s for s in SIZES if re.search(rf"\b{s}\b", size_part, re.I)]
    size = "medium" if (len(sizes) != 1) else sizes[0]
    note = size_part.strip() if len(sizes) != 1 else ""
    return size, note, type_part.strip()


def import_heritages(pages, exploits):
    out = {"folders": {}, "documents": []}
    root = exploits.folder("heritages", "Heritage Exploits")
    for setting, names in HERITAGE_PAGES.items():
        files = names if setting == "universal" else \
            [f"characters_heritages_{GENRE_OF[setting]}-heritages_{n}.html" for n in names]
        flabel = "Human" if setting == "universal" else f"{GENRE_OF[setting].capitalize()} Heritages"
        out["folders"].setdefault(setting, folder("heritages", setting, flabel))
        for file in files:
            f = pages / file
            if not f.exists():
                print(f"  missing {file}", file=sys.stderr)
                continue
            blocks = page_blocks(f)
            name = blocks[0]["text"]
            ef = exploits.folder(f"heritage|{name}", name, "heritages")
            doc = item("heritages", name, name, "heritage", {
                "description": "", "source": source(setting),
                "attributes": {"fixed": {}, "choices": [], "note": "", "chosen": []},
                "skills": {"options": [], "any": False, "count": 3, "ledger": []},
                "exploits": {"granted": [], "options": [], "count": 0, "universal": False},
                "age": {"young": 17, "old": 60},
                "size": "medium", "sizeNote": "", "creatureType": ""
            }, IMG["heritage"], out["folders"][setting]["_id"])
            sysd = doc["system"]
            desc = []
            section = "intro"
            subsection = None
            for b in blocks[1:]:
                lead = b["lead"].lower()
                if b["tag"] in ("h2", "h3", "h4"):
                    t = b["text"].strip().lower()
                    if t == "statistics":
                        section = "stats"
                        continue
                    if t == "exploits":
                        section = "exploits"
                        continue
                    # Any later heading starts a list of optional exploits (Android modifications, mutations).
                    section = "options"
                    subsection = b["text"].strip()
                    desc.append(para(b))
                    continue
                if lead.startswith("size") or lead.startswith("type"):
                    sysd["size"], sysd["sizeNote"], sysd["creatureType"] = parse_size(b["text"])
                    continue
                if lead.startswith("attributes"):
                    sysd["attributes"] = parse_attributes(b["text"])
                    continue
                if lead.startswith("skill choices"):
                    sysd["skills"]["options"], sysd["skills"]["any"] = parse_skill_choices(b["text"])
                    continue
                if is_exploit_block(b) and section in ("exploits", "options"):
                    if section == "exploits":
                        e = exploits.add(b, kind="heritage", setting=setting, key=f"heritage|{name}", folder_id=ef)
                        sysd["exploits"]["granted"].append(uuid("exploits", e["_id"]))
                    else:
                        sf = exploits.folder(f"heritage|{name}|{subsection}", subsection, f"heritage|{name}")
                        e = exploits.add(b, kind="heritage", setting=setting, key=f"heritage|{name}|{subsection}",
                                         folder_id=sf)
                        sysd["exploits"]["options"].append(uuid("exploits", e["_id"]))
                    continue
                desc.append(para(b))
            sysd["description"] = "".join(desc)
            # "Choose two" lists (Android modifications; Mutant: two minor or one major mutation).
            if sysd["exploits"]["options"]:
                sysd["exploits"]["count"] = 2
            out["documents"].append(doc)
    return {"folders": list(out["folders"].values()), "documents": out["documents"]}


# --------------------------------------------------------------------------------------------------------------------
# Universal, age and trait exploits
# --------------------------------------------------------------------------------------------------------------------

def import_general_exploits(pages, exploits):
    f = pages / "characters_universal-exploits.html"
    if f.exists():
        fid = exploits.folder("universal", "Universal Exploits")
        for b in page_blocks(f)[1:]:
            if is_exploit_block(b):
                exploits.add(b, kind="universal", setting="universal", key="universal", folder_id=fid)

    f = pages / "characters_age.html"
    if f.exists():
        age = None
        for b in page_blocks(f)[1:]:
            if b["tag"].startswith("h"):
                t = b["text"].lower()
                age = "young" if t.startswith("young") else ("old" if t.startswith("old") else None)
                continue
            if age and is_exploit_block(b):
                fid = exploits.folder(f"age|{age}", f"Age: {age.capitalize()}", None)
                exploits.add(b, kind="age", setting="universal", key=f"age|{age}", folder_id=fid, age=age)

    f = pages / "characters_traits.html"
    if f.exists():
        band = attr = None
        for b in page_blocks(f)[1:]:
            if b["tag"] == "h2":
                t = b["text"].lower()
                band = "High" if t.startswith("high") else ("Low" if t.startswith("low") else band)
                continue
            if b["tag"] == "h3":
                attr = ATTRIBUTE_NAMES.get(b["text"].strip().upper(), b["text"].strip())
                continue
            if band and attr and is_exploit_block(b):
                exploits.folder("traits", "Traits")
                fid = exploits.folder(f"traits|{band}|{attr}", f"{band} {attr}", "traits")
                exploits.add(b, kind="trait", setting="universal", key=f"traits|{band}|{attr}", folder_id=fid,
                             extra_flags={"trait": {"attribute": ATTRIBUTES.get(attr, ""), "band": band.lower()}})


# --------------------------------------------------------------------------------------------------------------------
# Spell enhancements
# --------------------------------------------------------------------------------------------------------------------

ENHANCEMENT_SKILLS = ["general", "abjuration", "compulsion", "creation", "displacement", "divination", "enchantment",
                      "evocation", "healing", "hex", "illusion", "infliction", "infusion", "movement", "summoning",
                      "transformation"]


def parse_cost(text):
    """Structured cost from an enhancement's "Cost ..." sentence."""
    t = text.strip().rstrip(".").replace("–", "-")
    m = re.match(r"^Cost (\d+) MP; (\d+) MP per \+?1d6 (.+)$", t, re.I)
    if m:
        # Elemental Damage / Cure Wounds: 1 MP for 1d6, 2 MP for 2d6, then +1d6 per further 2 MP.
        return {"type": "dice", "base": int(m.group(1)), "per": int(m.group(2)), "unit": f"d6 {m.group(3)}"}
    m = re.match(r"^Cost (\d+) MP (?:;|\+) (\d+) MP per (.+)$", t, re.I)
    if m:
        return {"type": "basePlus", "base": int(m.group(1)), "per": int(m.group(2)), "unit": m.group(3)}
    m = re.match(r"^Cost (\d+) MP per (.+)$", t, re.I)
    if m:
        return {"type": "perUnit", "base": 0, "per": int(m.group(1)), "unit": m.group(2)}
    m = re.match(r"^Cost (\d+)\s*(?:-|or)\s*(\d+) MP$", t, re.I)
    if m:
        return {"type": "choice", "options": [int(m.group(1)), int(m.group(2))]}
    m = re.match(r"^Cost (\d+) MP$", t, re.I)
    if m:
        return {"type": "fixed", "base": int(m.group(1))}
    return {"type": "varies"}


def import_enhancements(pages):
    out = []
    for skill in ENHANCEMENT_SKILLS:
        f = pages / f"magic-chi-psionics_magic_spell-enhancements_{skill}-enhancements.html"
        if not f.exists():
            print(f"  missing {f.name}", file=sys.stderr)
            continue
        group = ""
        last = None
        intro = []
        for b in page_blocks(f)[1:]:
            if b["tag"].startswith("h"):
                group = b["text"].strip()
                continue
            if not (b["lead"] and b["tag"] in ("p", "li")):
                # Paragraphs before the first enhancement describe the skill; later ones belong to the enhancement.
                if last:
                    last["description"] += f"<p>{b['html']}</p>"
                else:
                    intro.append(b["html"])
                continue
            text = b["text"]
            name = re.split(r"\.\s|\s+Cost\b", b["lead"].strip(), maxsplit=1)[0].rstrip(".").strip()
            cm = re.search(r"Cost [^.]*\.", text)
            if not cm and re.search(r"\(cost varies\)", b["lead"], re.I):
                # A bold sub-heading such as "Chronomancy (cost varies)".
                group = re.sub(r"\s*\(cost varies\)\.?", "", b["lead"], flags=re.I).strip()
                continue
            if not cm and last and skill != "general":
                # Notes without their own cost (Evocation's elements, Creation's element objects, tables) belong to the
                # enhancement before them.
                last["description"] += f"<p>{b['html']}</p>"
                continue
            cost = parse_cost(cm.group(0)) if cm else {"type": "free"}
            # Description: everything after the name and cost sentence, as written.
            h = re.sub(r"^<strong>.*?</strong>", "", b["html"], count=1).strip()
            h = re.sub(r"^\.?\s*Cost [^.]*\.\s*", "", h) if cm else re.sub(r"^\.\s*", "", h)
            entry = {"id": make_id("enhancement", skill, name), "skill": skill, "group": group, "name": name,
                     "costText": cm.group(0).rstrip(".") if cm else "", "cost": cost, "description": f"<p>{h}</p>" if h else ""}
            out.append(entry)
            last = entry
    return out


def main():
    pages, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    exploits = ExploitPack()
    results = {
        "skills": import_skills(pages),
        "careers": import_careers(pages, exploits),
        "heritages": import_heritages(pages, exploits),
    }
    import_general_exploits(pages, exploits)
    results["exploits"] = exploits.export()
    enhancements = import_enhancements(pages)
    data_dir = out.parent.parent / "data" if out.name == "_source" else out
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "spell-enhancements.json").write_text(json.dumps(enhancements, indent=1, ensure_ascii=False))
    print(f"spell enhancements: {len(enhancements)}")
    for name, data in results.items():
        (out / f"{name}.json").write_text(json.dumps(data, indent=1, ensure_ascii=False))
        print(f"{name}: {len(data['documents'])} documents, {len(data['folders'])} folders")


if __name__ == "__main__":
    main()
