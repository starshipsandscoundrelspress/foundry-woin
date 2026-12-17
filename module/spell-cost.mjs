export const SPELL_TABLE = {
  duration: ["instantaneous", "1 round", "concentration", "1 minute", null, "1 hour", null, "8 hours", null, "1 day",
    null, null, null, null, "1 week", null, null, "1 month", null, null, null, null, "1 year", "99 years", null,
    "permanent", null, null],
  range: ["touch (5') or self", "10'", "30'", "50'", "100'", "150'", "200'", "300'", "400'", "500'", "600'", "700'",
    "800'", "900'", "1,000'", "1,200'", "1,300' (approx. ¼ mile)", "1,500'", "2,000'", "2,500' (approx. ½ mile)",
    "3,000'", "3,500'", "4,000'", "4,500'", "5,000' (approx 1 mile)", "6,000'", "7,000'", "8,000'"],
  area: ["5' or one creature or object", "10'", "20'", "30'", "50'", "75'", "100'", "150'", "200'", "250'", "300'",
    "350'", "400'", "500'", "600'", "700'", "800'", "900'", "1,000'", "1,300' (approx. ¼ mile)", "1,600'", "2,000'",
    "2,500' (approx. ½ mile)", "3,000'", "3,500'", "4,000'", "4,500'", "5,000' (approx. 1 mile)"],
  castingTime: ["1 action (default)", "1 minute", "1 hour", "8 hours", "1 day", "1 week", "1 month"]
};

export const SKILL_CONDITIONS = {
  compulsion: ["charmed"],
  creation: ["restrained"],
  displacement: ["slowed"],
  enchantment: ["afraid", "angry", "charmed", "confused", "manic", "sleeping"],
  hex: ["cursed"],
  infliction: ["blind", "deaf", "fatigued", "pained", "poisoned", "sick"]
};

export const DAMAGING_ENHANCEMENTS = new Set(["Elemental Damage", "Elemental Touch", "Elemental Object"]);

/**
 * MP for one enhancement, given its cost definition and the player's input.
 * @param {object} cost  {type, base, per, options}
 * @param {object} input {units, choice, manual}
 * @returns {number}
 */
export function enhancementCost(cost, { units = 0, choice = 0, manual = 0 } = {}) {
  const n = Math.max(0, Math.floor(Number(units) || 0));
  switch (cost?.type) {
    case "fixed": return cost.base;
    case "perUnit": return cost.per * n;
    case "basePlus": return cost.base + (cost.per * n);
    // Elemental Damage / Cure Wounds: 1 MP for 1d6, 2 MP for 2d6, then +1d6 per further 2 MP.
    case "dice": return n <= 0 ? 0 : (n === 1 ? cost.base : cost.per * (n - 1));
    case "choice": return cost.options[Math.min(Math.max(0, choice), cost.options.length - 1)] ?? 0;
    case "varies": return Math.max(0, Math.floor(Number(manual) || 0));
    default: return 0;
  }
}

/**
 * Total MP of a spell.
 * @param {object} spell
 * @param {number} spell.duration     Row of the duration column
 * @param {number} spell.range
 * @param {number} spell.area
 * @param {number} spell.castingTime  Row of the casting time column (MP reduction)
 * @param {boolean} [spell.contingency]  Contingencies cost half the duration cost (rounded up)
 * @param {boolean} [spell.discerning]   1 MP
 * @param {{severe?: boolean, persistent?: boolean}[]} [spell.conditions]  2 MP, 4 if severe; doubled if persistent
 * @param {{name: string, cost: object, units?: number, choice?: number, manual?: number}[]} [spell.enhancements]
 * @returns {{lines: {key: string, label: string, mp: number}[], subtotal: number, reduction: number, total: number,
 *   difficulty: number}}
 */
export function spellCost(spell) {
  const lines = [];
  const add = (key, label, mp) => {
    if (mp) lines.push({ key, label, mp });
  };
  const duration = Number(spell.duration) || 0;
  add("duration", SPELL_TABLE.duration[duration], spell.contingency ? Math.ceil(duration / 2) : duration);
  add("range", SPELL_TABLE.range[Number(spell.range) || 0], Number(spell.range) || 0);
  add("area", SPELL_TABLE.area[Number(spell.area) || 0], Number(spell.area) || 0);
  if (spell.discerning) add("discerning", "Discerning", 1);
  for (const c of spell.conditions ?? []) {
    add("condition", c.key, (c.severe ? 4 : 2) * (c.persistent ? 2 : 1));
  }
  for (const e of spell.enhancements ?? []) add("enhancement", e.name, enhancementCost(e.cost, e));
  const subtotal = lines.reduce((sum, l) => sum + l.mp, 0);
  const reduction = Math.min(Number(spell.castingTime) || 0, SPELL_TABLE.castingTime.length - 1);
  const total = Math.max(0, subtotal - reduction);
  return { lines, subtotal, reduction, total, difficulty: 10 + total };
}

/**
 * The damage types a spell's rolled damage uses: the type chosen on its damage enhancement, otherwise its secrets' types.
 * @param {object} spell
 * @param {object[]} [spell.enhancements]
 * @param {string[]} [spell.secrets]
 * @param {Record<string, string>} secretTypes  Damage type for each secret, keyed in lower case
 * @returns {string[]}
 */
export function spellDamageTypes({ enhancements, secrets }, secretTypes) {
  const rolled = (enhancements ?? []).find(x => (x.cost?.type === "dice") && /damage/i.test(x.cost.unit ?? ""));
  if (rolled?.damageType) return [rolled.damageType];
  return secretDamageTypes(secrets, secretTypes);
}

export function secretDamageTypes(secrets, secretTypes) {
  return [...new Set((secrets ?? []).map(x => secretTypes[x.toLowerCase()]).filter(t => t))];
}

/**
 * Dice from a "dice" enhancement (e.g. Elemental Damage 3 → "3d6").
 * @param {object[]} enhancements
 * @param {RegExp} unit  Matches the cost unit, e.g. /damage/ or /health/
 */
export function enhancementDice(enhancements, unit) {
  const e = (enhancements ?? []).find(x => (x.cost?.type === "dice") && unit.test(x.cost.unit ?? ""));
  const n = Math.max(0, Math.floor(Number(e?.units) || 0));
  return n ? `${n}d6` : "";
}
