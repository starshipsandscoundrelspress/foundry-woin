export const SOAK_KINDS = ["natural", "armor", "special"];

export const ARMOR_UNSOAKED = ["acid"];

export const GENERAL_UNSOAKED = ["psychic"];

export const DAMAGE_ALIASES = { fire: "heat", death: "necrotic", psionic: "psychic", sound: "sonic", electrical: "electricity" };

/**
 * Damage type keys named in text such as "Crushing, Fire".
 * @param {string} text
 * @param {string[]} known  Valid damage type keys
 * @returns {string[]}
 */
export function parseDamageTypes(text, known) {
  return String(text ?? "").split(/,|\/|;|\band\b|\bor\b/i).map(w => w.trim().toLowerCase())
    .map(w => DAMAGE_ALIASES[w] ?? w).filter(w => known.includes(w));
}

/**
 * Gather a creature's SOAK.
 * @param {{natural: number, armor: number, special: number}} base  Entered on the sheet
 * @param {{kind: string, value: number, damageType?: string, ineffective?: string[]}[]} bonuses
 *   kind is natural, armor, special or stacking; ineffective lists the damage types an armor's SOAK doesn't cover
 * @returns {{general: object, typed: object, stacking: number, armorParts: {value: number, ineffective: string[]}[]}}
 */
export function soakProfile(base, bonuses = []) {
  const general = Object.fromEntries(SOAK_KINDS.map(k => [k, Number(base?.[k]) || 0]));
  const typed = Object.fromEntries([...SOAK_KINDS, "stacking"].map(k => [k, {}]));
  let stacking = 0;
  const armorParts = [];
  for (const b of bonuses) {
    const value = Number(b.value) || 0;
    if (!value || !(b.kind in typed)) continue;
    if (b.damageType) typed[b.kind][b.damageType] = (typed[b.kind][b.damageType] ?? 0) + value;
    else if (b.kind === "stacking") stacking += value;
    else {
      general[b.kind] += value;
      if ((b.kind === "armor") && b.ineffective?.length) armorParts.push({ value, ineffective: b.ineffective });
    }
  }
  for (const k of SOAK_KINDS) general[k] = Math.max(0, general[k]);
  return { general, typed, stacking, armorParts };
}

/**
 * SOAK against one damage type, or against untyped damage (null).
 * @returns {{value: number, kind: string|null}}  kind: the SOAK used (natural, armor, special) or null for none
 */
function soakAgainstType(profile, type) {
  const typed = kind => (type ? (profile.typed[kind]?.[type] ?? 0) : 0);
  const generalApplies = !GENERAL_UNSOAKED.includes(type);
  let armor = profile.general.armor;
  if (ARMOR_UNSOAKED.includes(type)) armor = 0;
  else if (type) {
    for (const part of profile.armorParts) if (part.ineffective.includes(type)) armor -= part.value;
  }
  const general = generalApplies ? { ...profile.general, armor: Math.max(0, armor) } : {};
  let best = { value: 0, kind: null };
  for (const kind of SOAK_KINDS) {
    const value = Math.max(general[kind] ?? 0, typed(kind));
    if (value > best.value) best = { value, kind };
  }
  const stacking = (generalApplies ? profile.stacking : 0) + typed("stacking");
  return { value: Math.max(0, best.value + stacking), kind: best.kind };
}

/**
 * SOAK against a hit. With several damage types (e.g. slashing/fire) the SOAK has to cover all of them, so the lowest
 * applies. Exposed halves SOAK (rounding up) at its first stage and removes it after that.
 * @param {object} profile  From soakProfile
 * @param {string[]} [types]  Damage type keys of the hit; empty for untyped damage
 * @param {object} [options]
 * @param {number} [options.exposed]  Exposed condition stage
 * @returns {{value: number, kind: string|null}}
 */
export function soakAgainst(profile, types = [], { exposed = 0 } = {}) {
  const results = (types.length ? types : [null]).map(t => soakAgainstType(profile, t));
  const result = results.reduce((low, r) => (r.value < low.value ? r : low));
  let value = result.value;
  if (exposed === 1) value = Math.ceil(value / 2);
  else if (exposed >= 2) value = 0;
  return { value, kind: value ? result.kind : null };
}

/**
 * Damage taken after SOAK: "Even if all damage is SOAKED, each 6 rolled for damage does 1 point of damage anyway."
 * @param {number} total  Damage rolled
 * @param {number} soak
 * @param {number} [sixes]  Sixes rolled on the damage dice
 */
export function damageAfterSoak(total, soak, sixes = 0) {
  return Math.max(0, total - soak, Math.min(sixes, total));
}
