/**
 * Convert an attribute score (or skill rank) into a number of d6 using the triangular progression:
 * 1–2 → 1d6, 3–5 → 2d6, 6–9 → 3d6, 10–14 → 4d6, 15–20 → 5d6, ...
 * The n-th die is reached at score n(n+1)/2.
 * @param {number} score
 * @returns {number}
 */
export function scoreToDice(score) {
  const s = Math.floor(Number(score) || 0);
  if (s <= 0) return 0;
  return Math.floor((Math.sqrt((8 * s) + 1) - 1) / 2);
}

/**
 * Maximum dice pool for a total grade (WRRD): grades 1–5 equal their grade, then 6–7 → 6d6, 8–10 → 7d6,
 * 11–14 → 8d6, 15–19 → 9d6, 20–25 → 10d6, 26–32 → 11d6, 33–40 → 12d6, and so on (each band one grade longer).
 * A player character's maximum is never lower than 3d6; NPCs and monsters may be lower.
 * @param {number} grade
 * @param {object} [options]
 * @param {number} [options.minimum=3]  Floor for the result (use 0 for NPCs)
 * @returns {number}
 */
export function maxPoolForGrade(grade, { minimum = 3 } = {}) {
  const g = Math.max(0, Math.floor(Number(grade) || 0));
  let pool = Math.min(g, 5);
  if (g > 5) {
    let start = 6;
    let length = 2;
    pool = 5;
    while (g >= start) {
      pool += 1;
      start += length;
      length += 1;
    }
  }
  return Math.max(minimum, pool);
}

/**
 * Does a pool bonus apply to a roll?
 * @param {string} selector              "all", "attack", "melee", "ranged", "perception", "initiative", "unarmed",
 *                                       "defense:<key>", "skill:<name>", or "attr:<key>"
 * @param {object} context
 * @param {string} [context.skill]       Skill name being rolled (case-insensitive)
 * @param {string} [context.attribute]   Attribute key being rolled
 * @param {string} [context.attackType]  "melee" or "ranged" when this is an attack
 * @param {string} [context.check]       "perception" or "initiative" for those precalculated checks
 * @param {string} [context.defense]     A defense key, when computing that defense's dice pool
 * @param {boolean} [context.unarmed]    Whether this is an unarmed strike
 * @returns {boolean}
 */
export function selectorMatches(selector, { skill, attribute, attackType, check, defense, unarmed } = {}) {
  const sel = String(selector ?? "").trim().toLowerCase();
  if (!sel) return false;
  // Defenses aren't rolls, so only defense-specific bonuses apply to them.
  if (defense) return sel === `defense:${defense}`;
  if (sel.startsWith("defense:")) return false;
  if (sel === "unarmed") return !!unarmed;
  if (sel === "all") return true;
  if ((sel === "perception") || (sel === "initiative")) return check === sel;
  if (sel === "attack") return !!attackType;
  if ((sel === "melee") || (sel === "ranged")) return attackType === sel;
  if (sel.startsWith("skill:")) return !!skill && (sel.slice(6).trim() === skill.trim().toLowerCase());
  if (sel.startsWith("attr:")) return !!attribute && (sel.slice(5).trim() === attribute.toLowerCase());
  return false;
}

/**
 * Assemble a dice pool. Only attribute + skill dice are limited by the maximum pool; bonus dice from exploits,
 * equipment quality, situational modifiers and LUCK may exceed it.
 * @param {object} params
 * @param {number} params.attributeDice
 * @param {number} params.skillDice
 * @param {number} params.maxPool
 * @param {{label: string, dice: number, kind?: string}[]} [params.bonuses]  Exploit/equipment bonuses
 * @param {number} [params.situational=0]   Situational dice (may be negative)
 * @param {number} [params.exchanged=0]     Dice exchanged for damage, removed from the pool
 * @param {number} [params.luck=0]          LUCK dice spent
 * @returns {{base: number, capped: number, wasCapped: boolean, bonusDice: number, total: number}}
 */
export function composePool({ attributeDice, skillDice, maxPool, bonuses = [], situational = 0, exchanged = 0, luck = 0 }) {
  const base = Math.max(0, (Number(attributeDice) || 0) + (Number(skillDice) || 0));
  const cap = Number.isFinite(Number(maxPool)) ? Math.max(0, Number(maxPool)) : Infinity;
  const capped = Math.min(base, cap);
  const bonusDice = bonuses.reduce((sum, b) => sum + (Number(b.dice) || 0), 0);
  const total = Math.max(0, capped + bonusDice + (Number(situational) || 0) + (Number(luck) || 0)
    - (Number(exchanged) || 0));
  return { base, capped, wasCapped: base > capped, bonusDice, total };
}

/**
 * The most dice an attacker may exchange for damage (WRRD "Power attack"): any number, keeping at least one die.
 * @param {object} params
 * @param {number} params.poolBeforeExchange  Attack pool size before any exchange
 * @returns {number}
 */
export function maxExchange({ poolBeforeExchange }) {
  return Math.max(0, (Number(poolBeforeExchange) || 0) - 1);
}

/**
 * Static damage bonus for a weapon attack.
 * Ranged weapons add the skill's dice as a flat bonus; melee weapons add the greater of the STR dice
 * or the skill's dice.
 * @param {object} params
 * @param {"melee"|"ranged"} params.weaponType
 * @param {number} params.skillDice
 * @param {number} params.strDice
 * @returns {{value: number, source: "skill"|"str"}}
 */
export function staticDamageBonus({ weaponType, skillDice, strDice }) {
  const skill = Math.max(0, Number(skillDice) || 0);
  if (weaponType === "ranged") return { value: skill, source: "skill" };
  const str = Math.max(0, Number(strDice) || 0);
  return str > skill ? { value: str, source: "str" } : { value: skill, source: "skill" };
}

/**
 * Classify an age against a heritage's thresholds.
 * @param {number} age
 * @param {{young?: number|null, old?: number|null}} thresholds  Ages at or below `young` are young; at or above `old` are old
 * @returns {"young"|"adult"|"old"}
 */
export function ageCategory(age, { young = null, old = null } = {}) {
  const a = Number(age);
  if (!Number.isFinite(a) || (a <= 0)) return "adult";
  if (Number.isFinite(young) && (young !== null) && (a <= young)) return "young";
  if (Number.isFinite(old) && (old !== null) && (a >= old)) return "old";
  return "adult";
}

/**
 * Jump distances in feet before bonuses: horizontal is twice the AGI score, vertical is the STR score but never more
 * than the horizontal distance.
 * @param {{str: number, agi: number}} scores
 * @returns {{horizontal: number, vertical: number}}
 */
export function jumpDistances({ str, agi }) {
  const horizontal = Math.max(0, 2 * (Number(agi) || 0));
  const vertical = Math.min(Math.max(0, Number(str) || 0), horizontal);
  return { horizontal, vertical };
}

/**
 * Carry weight before bonuses: (STR + END) × multiplier.
 * @param {{str: number, end: number}} scores
 * @param {number} [multiplier=10]
 * @returns {number}
 */
export function carryWeight({ str, end }, multiplier = 10) {
  return Math.max(0, ((Number(str) || 0) + (Number(end) || 0)) * multiplier);
}

/**
 * A DEFENSE score: the dice pool × 3.5 (rounded up), plus flat modifiers, with a minimum of 10.
 * @param {number} dice  Pool size (attribute + skill, capped, plus equipment dice)
 * @param {number} [flat=0]  Size, shield, armor and other flat modifiers
 * @returns {number}
 */
export function defenseScore(dice, flat = 0) {
  return Math.max(10, Math.ceil(Math.max(0, Number(dice) || 0) * 3.5) + (Number(flat) || 0));
}

/**
 * Size category used by size-based modifiers: "small" (small or smaller), "medium", or "large" (large or bigger).
 * @param {string} size
 * @param {string[]} order  Size keys from smallest to largest
 * @returns {"small"|"medium"|"large"}
 */
export function sizeBand(size, order) {
  const i = order.indexOf(size);
  const m = order.indexOf("medium");
  if ((i < 0) || (i === m)) return "medium";
  return i < m ? "small" : "large";
}

/**
 * Unarmed damage dice: 1d6 for medium and smaller, plus 1d6 per size category above medium.
 * @param {string} size
 * @param {string[]} order  Size keys from smallest to largest
 * @returns {number}
 */
export function unarmedDamageDice(size, order) {
  const i = order.indexOf(size);
  const m = order.indexOf("medium");
  return 1 + Math.max(0, i - m);
}

/**
 * How many dice a countdown roll removes.
 * @param {number[]} results  Die results
 * @param {number} min        Lowest result that removes a die (6 slow, 5 medium, 4 fast)
 * @returns {number}
 */
export function countdownRemovals(results, min = 6) {
  return results.filter(r => r >= min).length;
}
