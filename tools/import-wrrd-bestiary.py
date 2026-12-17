#!/usr/bin/env python3
"""
Build packs/_source/npcs.json from the statblocks in the WOIN Rules Reference Document's bestiary (woinrules.com).

The WRRD is Open Game Content under the OGL 1.0a (see LICENSE-OGL.txt). Exploits and the printed statblock are copied
exactly as written, typos included; numbers are split out into sheet fields so they roll as printed.

Usage:
    python3 -I tools/import-wrrd-bestiary.py fetch PAGES_DIR     Save every /bestiary page (skips pages already saved)
    python3 -I tools/import-wrrd-bestiary.py build PAGES_DIR     Parse the saved pages and write npcs.json
    python3 -I tools/import-wrrd-bestiary.py report PAGES_DIR    Parse and print problems, without writing

Re-running build replaces the pack, so hand edits belong in the world, not in npcs.json. Document ids come from the
page and statblock names, so they stay the same between runs.

A statblock's sheet fields:
- Attributes, HEALTH, SOAK (all natural, since the WRRD gives one total), SPEED and ACTIONS are entered directly.
- MDP goes in the maximum pool override; INITIATIVE and PERCEPTION in the NPC check overrides.
- DEFENSE: the sheet derives these, so the difference from the printed value goes in each defense's adjustment.
- Each attack becomes an exploit with a fixed pool and the printed damage, as weapons can't target MENTAL or VITAL.
- Everything else (movement modes, reach, gear, anything unparsed) stays readable in the biography's printed statblock.
"""
import hashlib
import html as htmlmod
import json
import math
import re
import sys
import time
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "packs/_source/npcs.json"
SKILLS = ROOT / "packs/_source/skills.json"
BOOK = "WOIN Rules Reference Document"
SITE = "https://www.woinrules.com"

SIZES = ["tiny", "small", "medium", "large", "enormous", "gigantic", "colossal", "titanic"]
# Grid squares per side. The WRRD doesn't say how much space a size takes up; this is only the token's starting size.
TOKEN_SIZE = {"tiny": 0.5, "small": 1, "medium": 1, "large": 2, "enormous": 3, "gigantic": 4, "colossal": 6, "titanic": 8}
ATTRIBUTES = ["STR", "AGI", "END", "INT", "LOG", "WIL", "CHA", "LUC", "REP", "MAG", "PSI", "CHI"]
# Must match WOIN.defenses in module/config.mjs.
DEFENSES = {
    "melee": (["str", "agi"], {"small": 2, "large": -4}),
    "ranged": (["agi"], {"small": 2, "large": -4}),
    "mental": (["cha", "wil"], {}),
    "vital": (["end"], {"small": -2, "large": 2})
}
SENTIENCE = {"non-sentient": "non", "non-sentinet": "non", "nonsentient": "non", "semi-sentient": "semi",
             "semisentient": "semi", "sentient": "sentient", "super-sentient": "super", "supersentient": "super"}
# Words in a descriptor that describe how common a creature is, not its type.
NOT_TYPES = {"rare", "unique", "common", "uncommon"}
DAMAGE_TYPES = {"acid", "ballistic", "blunt", "crushing", "cold", "necrotic", "electricity", "force", "holy", "unholy",
                "heat", "ion", "light", "piercing", "poison", "psychic", "radiation", "slashing", "sonic"}
# The WRRD's other names and misspellings for damage types.
DAMAGE_ALIASES = {"fire": "heat", "lightning": "electricity", "electrical": "electricity", "electric": "electricity",
                  "ice": "cold", "psionic": "psychic", "slahing": "slashing", "piercig": "piercing", "percing": "piercing",
                  "elecricity": "electricity", "unholoy": "unholy", "heat heat": "heat", "bludgeoning": "blunt"}
# Not damage types, so they stay in the printed statblock: fey's "VULN 1d6 cold iron" is a material.
NOT_DAMAGE = {"cold iron"}
CONDITIONS = {"afraid", "angry", "bleeding", "blind", "burning", "charmed", "confused", "cursed", "dazed", "deaf",
              "disarmed", "downed", "exposed", "fatigued", "forgetful", "manic", "pained", "placid", "poisoned",
              "restrained", "sick", "sleeping", "slowed", "staggered"}
MARKERS = {"🅜": "melee", "🅡": "ranged", "🅞": "mental", "🅥": "vital"}
ATTACK_IMG = {"melee": "icons/svg/sword.svg", "ranged": "icons/svg/target.svg", "mental": "icons/svg/daze.svg",
              "vital": "icons/svg/poison.svg"}
FOLDERS = {"alien-monsters": "Alien Monsters", "animals": "Animals", "demons": "Demons", "mechanoids": "Mechanoids",
           "monsters": "Monsters", "mythological-figures": "Mythological Figures", "npcs-fantasy": "NPCs (Fantasy)",
           "npcs-sci-fi-modern": "NPCs (Modern & Future)", "undead": "Undead", "customizing-monsters": "Monsters"}
STATS = {"coreVersion": "13.351", "systemId": "woin", "systemVersion": "0.4.0", "createdTime": None, "modifiedTime": None,
         "lastModifiedBy": None, "compendiumSource": None, "duplicateSource": None, "exportSource": None}


# --------------------------------------------------------------------------------------------------------------------
# Fetching
# --------------------------------------------------------------------------------------------------------------------

def fetch(pages):
    pages.mkdir(parents=True, exist_ok=True)

    def get(path):
        request = urllib.request.Request(f"{SITE}/{path}", headers={"User-Agent": "woin-foundry-importer"})
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read().decode("utf-8", "ignore")

    links = sorted({m for m in re.findall(r'href="/(bestiary[^"#?]*)"', get(""))})
    saved = 0
    for link in links:
        target = pages / (link.replace("/", "_") + ".html")
        if target.exists() and target.stat().st_size:
            continue
        target.write_text(get(link))
        saved += 1
        time.sleep(0.3)
    print(f"{len(links)} pages listed, {saved} newly saved in {pages}")


# --------------------------------------------------------------------------------------------------------------------
# Page parsing
# --------------------------------------------------------------------------------------------------------------------

class Lines(HTMLParser):
    """Google Sites puts each statblock row in <small> or <p>, so these and <br> end a line. Bold runs are kept."""
    BREAK = {"p", "small", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "div"}
    HEADING = {"h1", "h2", "h3", "h4", "h5", "h6"}
    SKIP = {"script", "style", "noscript", "svg"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lines, self.runs, self.heading, self.skip, self.spans = [], [], 0, 0, []

    def flush(self):
        text = re.sub(r"\s+", " ", "".join(t for t, _ in self.runs)).strip()
        if text:
            self.lines.append({"text": text, "heading": bool(self.heading), "runs": self.runs})
        self.runs = []

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skip += 1
        elif tag in self.BREAK:
            self.flush()
            if tag in self.HEADING:
                self.heading += 1
        elif tag == "span":
            style = dict(attrs).get("style") or ""
            self.spans.append("font-weight: 700" in style or "font-weight:700" in style)
        elif tag in ("b", "strong"):
            self.spans.append(True)

    def handle_endtag(self, tag):
        if tag in self.SKIP:
            self.skip = max(0, self.skip - 1)
        elif tag in self.BREAK:
            self.flush()
            if tag in self.HEADING:
                self.heading = max(0, self.heading - 1)
        elif (tag in ("span", "b", "strong")) and self.spans:
            self.spans.pop()

    def handle_data(self, data):
        if not self.skip:
            self.runs.append((data, any(self.spans)))


def page_lines(path):
    source = path.read_text(errors="ignore")
    start = source.find('role="main"')
    parser = Lines()
    parser.feed(source[source.index(">", start) + 1:])
    parser.flush()
    lines = parser.lines
    for i, line in enumerate(lines):
        if line["text"] == "Google Sites":
            return lines[:i]
    return lines


DESCRIPTOR = re.compile(r"^(?:\S+\s+)?(" + "|".join(SIZES) + r")\b(.*?)\(\s*(\d+)d6\s*\)", re.I)
SEPARATOR = re.compile(r"^[─—_-]{3,}$")


def is_descriptor(text):
    match = DESCRIPTOR.match(text)
    return bool(match) and any(w in SENTIENCE for w in match.group(2).lower().split())


def split_page(lines):
    """A page's statblocks, each with its heading, and the lines before the first (the page's introduction)."""
    # The first heading is the page title.
    body = lines[1:] if lines and lines[0]["heading"] else lines
    # A descriptor counts only if statistics follow: Sylvan Elf Hunter's page repeats one on its own.
    candidates = [i for i, line in enumerate(body) if is_descriptor(line["text"])]
    starts = [i for n, i in enumerate(candidates) if any("DEFEN" in x["text"] for x in
              body[i:candidates[n + 1] if n + 1 < len(candidates) else len(body)])]
    blocks, intro, notes = [], body[:max(0, starts[0] - 1)] if starts else body, []
    for n, start in enumerate(starts):
        end = starts[n + 1] - 1 if n + 1 < len(starts) else len(body)
        heading = body[start - 1]["text"] if start and body[start - 1]["heading"] else ""
        section = body[start:end]
        # Text under a heading of its own, after the block, isn't part of this creature.
        cut = len(section)
        for i, line in enumerate(section):
            if line["heading"] and not SEPARATOR.match(line["text"]):
                cut = i
                break
        notes.extend(x["text"] for x in section[cut:])
        blocks.append({"name": heading, "lines": [x for x in section[:cut] if x is section[0] or not is_descriptor(x["text"])]})
    return blocks, [x["text"] for x in intro], notes


# --------------------------------------------------------------------------------------------------------------------
# Statblock parsing
# --------------------------------------------------------------------------------------------------------------------

def split_stat_lines(lines):
    """Divide a block's lines into printed statistics and exploits. Exploits follow the "──────" rule, if it has one."""
    separator = next((i for i, x in enumerate(lines) if SEPARATOR.match(x["text"])), None)
    if separator is not None:
        return lines[:separator], lines[separator + 1:]
    # Without a rule, statistics end after the last Skills or Gear line, or else the ACTIONS or attack lines.
    last = 0
    for i, line in enumerate(lines):
        if re.match(r"^(Skills|Gear)\b", line["text"]) or re.search(r"\b(ACTIONS|REACH)\b|[🅜🅡🅞🅥🅧]", line["text"]):
            last = i
    return lines[:last + 1], lines[last + 1:]


def split_paragraph(line):
    """A paragraph can hold several exploits ("Fey. ... Unimpeded. ..."): each starts at a bold run ending in a stop."""
    pieces, current = [], ""
    for text, bold in line["runs"]:
        if bold and text.strip().endswith((".", ":")) and current.strip():
            pieces.append(current)
            current = ""
        current += text
    pieces.append(current)
    return [re.sub(r"\s+", " ", x).strip() for x in pieces if x.strip()]


LEAD = re.compile(r"^(?:[🅜🅡🅞🅥🅐🅧]\s*)?([A-Z\[][\w'’/,\[\]-]*(?: [\w'’/,()\[\]-]+){0,6}?)[.:!]\s*(.*)$", re.S)


def parse_exploits(lines):
    """Exploit paragraphs as printed. One without a "Name." opening continues the exploit before it."""
    pieces = []
    for line in lines:
        for text in split_paragraph(line):
            # "Hunker down" and ". Marines take half damage" are separate paragraphs on the page.
            if text.startswith(".") and pieces:
                pieces[-1] += text
            else:
                pieces.append(text)
    exploits = []
    for text in pieces:
        match = LEAD.match(text)
        if match:
            exploits.append({"name": match.group(1), "text": text})
        elif exploits:
            exploits[-1]["text"] += "\n" + text
        else:
            exploits.append({"name": "Notes", "text": text})
    return exploits


def number(text, default=None):
    match = re.search(r"\d+", text or "")
    return int(match.group()) if match else default


def to_damage_types(text, problems):
    types = []
    for word in re.split(r"[/,]| and | or ", text.lower()):
        word = word.strip()
        if not word:
            continue
        word = DAMAGE_ALIASES.get(word, word)
        if word in DAMAGE_TYPES:
            types.append(word)
        elif word not in NOT_DAMAGE:
            problems.append(f"damage type {word!r}")
    return list(dict.fromkeys(types))


def parse_attack(marker, body, problems):
    """"Battleaxe 7d6 melee (4d6+4 slashing damage; restrains)", from the text following the attack's marker."""
    body = body.strip()
    match = re.match(r"^(.+?)\s+(\d+)d[6y]\s*(?:(melee|ranged|mental|vital)(?:/(melee|ranged|mental|vital))?)?\s*", body, re.I)
    if not match:
        problems.append(f"attack without a pool: {body!r}")
        return None, None
    name, dice, first, second = match.groups()
    inner, trailing = "", body[match.end():]
    if trailing.startswith("("):
        depth, end = 0, len(trailing)
        for i, char in enumerate(trailing):
            depth += (char == "(") - (char == ")")
            if not depth:
                end = i
                break
        inner, trailing = trailing[1:end], trailing[end + 1:]
    # "melee/vital": a melee attack against VITAL.
    defense = (second or first or MARKERS[marker]).lower()
    formula, types, effects = "", [], []
    for part in (p.strip() for p in inner.split(";")):
        damage = re.match(r"^(\d+d6(?:\s*[+-]\s*\d+)?|\d+)\s*([a-z/, -]*?)\s*dam\w*\b(.*)$", part, re.I) if not formula else None
        if damage:
            formula = damage.group(1).replace(" ", "")
            types = to_damage_types(damage.group(2), problems)
            if damage.group(3).strip():
                effects.append(damage.group(3).strip(" ,"))
        elif part:
            effects.append(part)
    # Some blocks run an exploit straight on from the attack's closing bracket.
    trailing = trailing.strip(" .")
    text = f"{marker} {body[:len(body) - len(trailing)].strip() if trailing else body}"
    return ({"name": name.strip(), "dice": int(dice), "defense": defense, "melee_type": (first or "").lower() == "melee",
             "formula": formula, "types": types, "effects": "; ".join(effects), "text": text}, trailing)


def parse_skills(text, problems):
    skills = {}
    for part in re.split(r",\s*(?![^()\[\]]*[)\]])", text):
        part = part.strip(" .")
        if not part or part == "-":
            continue
        # Tolerates the WRRD's "rifles1 (1d6)", "charm*10 (4d6)", "combat 6 (3d6" and "reactions 3 (2s6)".
        match = re.match(r"^(.+?)[\s*]*(\d+)(?:\.\d+)?\s*(?:\(.*)?$", part)
        # "running (3d6)" gives only the dice, so its rank is the lowest that gives them.
        dice_only = re.match(r"^(.*[^\s\d*])\s*\(\s*(\d+)d6\s*\)$", part)
        if match and not dice_only:
            names, rank = match.group(1), int(match.group(2))
        elif dice_only:
            names, dice = dice_only.group(1), int(dice_only.group(2))
            rank = (dice * (dice + 1)) // 2
        else:
            problems.append(f"skill not parsed: {part!r}")
            continue
        if not rank:
            continue
        # "tactics/reactions" means either: the sheet looks each up by name, and uses the better.
        for name in names.split("/"):
            name = name.strip().lower()
            skills[name] = max(skills.get(name, 0), rank)
    return skills


def parse_resistances(vuln, immune, problems):
    vulnerabilities = []
    for dice, words in re.findall(r"(\d+)d6\s+([a-z/, ]+)", vuln or "", re.I):
        for t in to_damage_types(words, problems):
            vulnerabilities.append({"type": t, "dice": int(dice)})
    damage, conditions = [], []
    # Text like "all poisons and diseases" stays in the printed statblock.
    for word in re.split(r",|\band\b", (immune or "").lower()):
        word = word.strip(" .")
        word = DAMAGE_ALIASES.get(word, word)
        if word in DAMAGE_TYPES:
            damage.append(word)
        elif word in CONDITIONS:
            conditions.append(word)
    return vulnerabilities, {"damage": damage, "conditions": conditions}


def score_to_dice(score):
    return int((math.sqrt(8 * score + 1) - 1) / 2) if score > 0 else 0


def size_band(size):
    index = SIZES.index(size)
    return "small" if index <= 1 else ("medium" if index == 2 else "large")


def parse_block(block):
    """One statblock as plain values, plus a list of what couldn't be understood."""
    problems = []
    stat_lines, exploit_lines = split_stat_lines(block["lines"])
    joined = " ".join(x["text"] for x in stat_lines)
    descriptor = DESCRIPTOR.match(joined)
    words = re.sub(r"\b(non|semi|super) sentient", r"\1-sentient", descriptor.group(2).lower()).split()
    sentience = next((SENTIENCE[w] for w in words if w in SENTIENCE), None)
    if not sentience:
        problems.append(f"sentience {descriptor.group(2)!r}")
    types = [w for w in words if w not in SENTIENCE and w not in NOT_TYPES]
    rest = joined[descriptor.end():]

    def after(pattern):
        match = re.search(pattern, rest)
        return match.group(1).strip() if match else None

    attributes, printed_dice = {}, {}
    for key in ATTRIBUTES:
        match = re.search(rf"\b{key}\s*(\d+|[-–—])?\s*(?:\(\s*b?(\d+)d6\s*\))?", rest)
        score = int(match.group(1)) if match and match.group(1) and match.group(1).isdigit() else 0
        attributes[key.lower()] = score
        if match and match.group(2):
            printed_dice[key] = int(match.group(2))
            if printed_dice[key] != score_to_dice(score):
                problems.append(f"{key} {score} prints {printed_dice[key]}d6, the score gives {score_to_dice(score)}d6")
    for key in ("STR", "AGI", "END", "INT", "LOG", "WIL", "CHA"):
        if not re.search(rf"\b{key}\b", rest):
            problems.append(f"no {key}")

    defenses = {}
    for key in DEFENSES:
        value = after(rf"{key.upper()} DEFEN[CS]E\s*(\d+)")
        if value is None:
            problems.append(f"no {key} defense")
        defenses[key] = int(value or 10)
    health = after(r"HEALTH\s*(\d+)")
    if health is None:
        problems.append("no HEALTH")
    soak = after(r"SOAK\s*(\d+)")
    vuln = after(r"VULN\s*(.*?)\s*(?=IMMUNE|INIT)")
    immune = after(r"IMMUNE\s*(.*?)\s*(?=INIT)")
    # Half dice appear ("PERCEPTION 3.5d6", from halving); the WRRD's monster rules round up.
    initiative = after(r"INIT(?:IATIVE)?\s*([\d.]+)d")
    perception = after(r"PERCEPTION\s*([\d.]+)d")
    for label, value in (("INITIATIVE", initiative), ("PERCEPTION", perception), ("SOAK", soak)):
        if value is None:
            problems.append(f"no {label}")
    # The first movement listed is the primary one.
    movement = re.search(r"\b(SPEED|FLY|SWIM|CLIMB|BURROW|EARTHGLIDE|ZERO-G|LOW-G)\+?\s*(\d+|-)", rest)
    actions = after(r"ACTIONS\s*(\d+)")
    if not movement:
        problems.append("no SPEED")
    if actions is None:
        problems.append("no ACTIONS")

    # Attacks sit between their markers, ending at the next marker or the Skills and Gear lines.
    attacks, auras = [], []
    for marker, body in re.findall(r"([🅜🅡🅞🅥🅐🅧])\s*(.*?)(?=[🅜🅡🅞🅥🅐🅧]|\bSkills\b|\bGear\b|\bMELEE DEFEN[CS]E|$)", rest):
        if marker == "🅐":
            name = re.match(r"^(.+?)[.:]\s", body + " ")
            auras.append({"name": name.group(1) if name else "Aura", "text": f"{marker} {body.strip()}"})
        elif marker == "🅧":
            continue
        elif body.strip():
            attack, trailing = parse_attack(marker, body, problems)
            if attack:
                attacks.append(attack)
                if trailing:
                    auras.extend(parse_exploits([{"runs": [(trailing, False)]}]))
            else:
                # Printed text without a pool to roll, kept as an exploit so it's still on the sheet.
                auras.append({"name": body.split("(")[0].strip()[:60] or "Attack", "text": f"{marker} {body.strip()}"})

    skills = parse_skills(after(r"\bSkills\s*(.*?)(?=\bGear\b|$)") or "", problems)
    size = descriptor.group(1).lower()
    return {
        "name": block["name"], "problems": problems, "size": size, "sentience": sentience or "sentient", "types": types,
        "mdp": int(descriptor.group(3)), "attributes": attributes, "defenses": defenses, "health": int(health or 0),
        "soak": int(soak or 0), "initiative": math.ceil(float(initiative or 0)), "perception": math.ceil(float(perception or 0)),
        "speed": int(movement.group(2)) if movement and movement.group(2).isdigit() else 0, "actions": int(actions or 2),
        "resist": parse_resistances(vuln, immune, problems), "attacks": attacks, "skills": skills,
        "exploits": auras + parse_exploits(exploit_lines),
        "printed": [x["text"] for x in stat_lines]
    }


# --------------------------------------------------------------------------------------------------------------------
# Documents
# --------------------------------------------------------------------------------------------------------------------

def make_id(*key):
    n = int.from_bytes(hashlib.sha1("|".join(key).encode()).digest(), "big")
    alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    out = ""
    for _ in range(16):
        n, r = divmod(n, 62)
        out += alphabet[r]
    return out


def esc(text):
    return htmlmod.escape(text, quote=False)


def paragraphs(text):
    return "".join(f"<p>{esc(x)}</p>" for x in text.split("\n"))


def item(actor_id, kind, name, img, system, index):
    return {"_id": make_id(actor_id, kind, name, str(index)), "name": name, "type": kind, "img": img, "system": system,
            "effects": [], "folder": None, "sort": index * 100, "ownership": {"default": 0}, "flags": {}, "_stats": dict(STATS)}


def defense_adjustment(key, printed, block):
    """What each defense's adjustment must be for the sheet (see #prepareDerivedStats) to show the printed value."""
    attributes, sizes = DEFENSES[key]
    dice = min(max(score_to_dice(block["attributes"][a]) for a in attributes), block["mdp"])
    return printed - (math.ceil(dice * 3.5) + sizes.get(size_band(block["size"]), 0))


def build_actor(block, actor_id, folder, skill_data, intro):
    source = {"setting": "universal", "book": BOOK}
    items = []
    for name, rank in sorted(block["skills"].items()):
        known = skill_data.get(name)
        items.append(item(actor_id, "skill", name, "icons/svg/book.svg", {
            "description": known["description"] if known else "", "source": source,
            "attribute": known["attribute"] if known else "", "rank": rank,
            "categories": known["categories"] if known else []
        }, len(items)))
    has_combat = "combat" in block["skills"]
    for attack in block["attacks"]:
        defense = attack["defense"]
        # Attacks without a range are in reach; the type only decides which attack bonuses apply.
        ranged = not attack["melee_type"] and ((defense == "ranged") or bool(re.search(r"\b(range|burst|cone|line)\b", attack["effects"], re.I)))
        items.append(item(actor_id, "exploit", attack["name"], ATTACK_IMG[defense], {
            "description": paragraphs(attack["text"]), "source": source, "exploitType": "trait",
            "attack": {
                "enabled": True, "weaponType": "ranged" if ranged else "melee", "attribute": "agi" if ranged else "str",
                "skill": "combat" if has_combat and defense in ("melee", "ranged") else "", "dice": attack["dice"],
                "defense": defense, "damage": attack["formula"], "types": attack["types"], "range": attack["effects"],
                "damageBonus": False
            }
        }, len(items)))
    for exploit in block["exploits"]:
        items.append(item(actor_id, "exploit", exploit["name"], "icons/svg/upgrade.svg", {
            "description": paragraphs(exploit["text"]), "source": source, "exploitType": "trait"
        }, len(items)))

    attributes = block["attributes"]
    biography = "".join(f"<p>{esc(x)}</p>" for x in block["printed"])
    if intro:
        biography += "".join(f"<p>{esc(x)}</p>" for x in intro)
    biography += f"<p><em>{esc(BOOK)}</em></p>"
    tokens = TOKEN_SIZE[block["size"]]
    return {
        "_id": actor_id, "name": block["name"], "type": "npc", "img": "icons/svg/mystery-man.svg", "folder": folder,
        "system": {
            "attributes": {k: {"base": v} for k, v in attributes.items()},
            "health": {"value": block["health"], "max": block["health"]},
            "luck": {"value": score_to_dice(attributes["luc"])},
            "size": block["size"], "creatureType": ", ".join(block["types"]), "sentience": block["sentience"],
            "defenses": {k: {"skill": "", "misc": defense_adjustment(k, v, block)} for k, v in block["defenses"].items()},
            "soak": {"natural": {"base": block["soak"]}, "armor": {"base": 0}, "special": {"base": 0}},
            "speed": block["speed"], "actions": block["actions"], "maxPool": {"override": block["mdp"]},
            "checks": {"perception": {"override": block["perception"]}, "initiative": {"override": block["initiative"]}},
            "vulnerabilities": block["resist"][0], "immunities": block["resist"][1],
            "power": {"mp": {"value": 3 * attributes["mag"]}, "cp": {"value": score_to_dice(attributes["chi"])},
                      "pp": {"value": 0, "max": 0}},
            "display": {"mp": attributes["mag"] > 0, "cp": attributes["chi"] > 0, "pp": attributes["psi"] > 0, "secrets": False},
            "biography": biography
        },
        "prototypeToken": {
            "name": block["name"], "actorLink": False, "disposition": -1, "width": tokens, "height": tokens,
            "displayBars": 40, "bar1": {"attribute": "health"}
        },
        "items": items, "effects": [], "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": dict(STATS)
    }


def folder_doc(name, parent=None):
    return {"_id": make_id("folder", parent or "", name), "name": name, "type": "Actor", "folder": parent, "sorting": "a",
            "sort": 0, "color": None, "flags": {}, "_stats": dict(STATS)}


def parse_pages(pages):
    """Every statblock, grouped as (page name, category, blocks, notes)."""
    parents, results = {}, []
    files = sorted(pages.glob("bestiary_*.html"))
    for path in files:
        parts = path.stem.split("_")
        lines = page_lines(path)
        blocks, intro, notes = split_page(lines)
        if len(parts) == 2 and not blocks:
            # A category's own page: traits shared by everything in it, such as "Demonic traits".
            parents[parts[1]] = [x["text"] for x in lines[1:]]
    for path in files:
        parts = path.stem.split("_")
        if parts[1] == "creating-monsters":
            continue
        lines = page_lines(path)
        blocks, intro, notes = split_page(lines)
        if not blocks and intro and len(parts) > 2:
            results.append({"page": path.stem, "category": parts[1], "title": lines[0]["text"], "blocks": [], "intro": intro})
        if not blocks:
            continue
        # Text around the statblocks goes with each of them, except pointers like "Fox: See Woodland Creature."
        extra = [x for i, x in enumerate(notes) if not (x.startswith("See ") or notes[i + 1:i + 2] and notes[i + 1].startswith("See "))]
        results.append({"page": path.stem, "category": parts[1], "title": lines[0]["text"], "blocks": [parse_block(b) for b in blocks],
                        "intro": list(dict.fromkeys(intro + extra + parents.get(parts[1], [])))})
    return results


def build(pages, write=True):
    skill_data = {d["name"].lower(): d["system"] for d in json.loads(SKILLS.read_text())["documents"]}
    results = parse_pages(pages)
    folders, documents, problems, seen = {}, [], [], {}

    def folder_for(name, parent=None):
        doc = folder_doc(name, parent)
        return folders.setdefault(doc["_id"], doc)["_id"]

    for page in results:
        category = FOLDERS.get(page["category"], page["category"])
        if not page["blocks"]:
            problems.append((page["page"], "no statblock on this page", " ".join(page["intro"])[:100]))
            continue
        top = folder_for(category)
        multiple = len(page["blocks"]) > 1 and len(page["page"].split("_")) > 2
        target = folder_for(page["title"], top) if multiple else top
        if len(page["page"].split("_")) == 2 and page["category"] == "npcs-fantasy":
            target = folder_for("Generic NPCs", top)
        for block in page["blocks"]:
            if not block["name"]:
                problems.append((page["page"], "statblock without a name", block["printed"][0][:80]))
                block["name"] = page["title"]
            key = (page["page"], block["name"])
            seen[key] = seen.get(key, 0) + 1
            actor_id = make_id("npc", page["page"], block["name"], str(seen[key]))
            actor = build_actor(block, actor_id, target, skill_data, page["intro"])
            # The WRRD's Demonic traits apply to every demon: "Demons are immune to fire and heat damage."
            if page["category"] == "demons":
                actor["system"]["immunities"]["damage"] = sorted({*actor["system"]["immunities"]["damage"], "heat"})
            documents.append(actor)
            problems.extend((page["page"], block["name"], p) for p in block["problems"])

    documents.sort(key=lambda d: d["name"].lower())
    if write:
        OUT.write_text(json.dumps({"folders": list(folders.values()), "documents": documents}, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(documents)} statblocks, {len(folders)} folders, {len(problems)} notes")
    return documents, problems


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("fetch", "build", "report"):
        sys.exit(__doc__)
    command, pages = sys.argv[1], Path(sys.argv[2])
    if command == "fetch":
        return fetch(pages)
    _, problems = build(pages, write=command == "build")
    for page, name, problem in problems:
        print(f"{page.removeprefix('bestiary_')} | {name} | {problem}")


if __name__ == "__main__":
    main()
