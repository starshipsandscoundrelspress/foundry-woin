import { WOIN } from "./config.mjs";
import { spellCost } from "./spell-cost.mjs";
import { parseDamageTypes, soakAgainst, soakProfile } from "./soak.mjs";
import {
  scoreToDice, maxPoolForGrade, ageCategory, composePool, jumpDistances, carryWeight, defenseScore,
  sizeBand, unarmedDamageDice
} from "./dice-pool.mjs";

const fields = foundry.data.fields;

const int = (initial = 0, options = {}) => new fields.NumberField({
  required: true, nullable: false, integer: true, initial, ...options
});

const attributeMap = (factory) => new fields.SchemaField(
  Object.fromEntries(Object.keys(WOIN.attributes).map(k => [k, factory(k)]))
);

const sourceField = () => new fields.SchemaField({
  setting: new fields.StringField({ required: true, blank: false, initial: "universal", choices: () => WOIN.settings }),
  book: new fields.StringField({ required: true, blank: true })
});

const poolBonusesField = () => new fields.ArrayField(new fields.SchemaField({
  selector: new fields.StringField({ required: true, blank: true, initial: "all" }),
  dice: int(1),
  label: new fields.StringField({ required: true, blank: true }),
  always: new fields.BooleanField()
}));

const damageBonusesField = () => new fields.ArrayField(new fields.SchemaField({
  selector: new fields.StringField({ required: true, blank: true, initial: "attack" }),
  dice: int(1),
  flat: int(0),
  label: new fields.StringField({ required: true, blank: true }),
  always: new fields.BooleanField()
}));

const vulnerabilitiesField = () => new fields.ArrayField(new fields.SchemaField({
  type: new fields.StringField({ required: true, initial: "heat", choices: () => WOIN.damageTypes }),
  dice: int(1, { min: 0 })
}));

const immunitiesField = () => new fields.SchemaField({
  damage: new fields.ArrayField(new fields.StringField({ required: true, choices: () => WOIN.damageTypes })),
  conditions: new fields.ArrayField(new fields.StringField({ required: true, choices: () => WOIN.conditions }))
});

const statBonusesField = () => new fields.ArrayField(new fields.SchemaField({
  stat: new fields.StringField({ required: true, initial: "carry", choices: () => WOIN.statBonusTargets }),
  value: int(0),
  damageType: new fields.StringField({ required: true, blank: true, choices: () => WOIN.damageTypes }),
  label: new fields.StringField({ required: true, blank: true })
}));

const attributeGrantsField = () => new fields.SchemaField({
  fixed: attributeMap(() => int(0)),
  choices: new fields.ArrayField(new fields.SchemaField({
    count: int(1, { min: 0 }),
    amount: int(1),
    options: new fields.SetField(new fields.StringField({ choices: () => WOIN.attributes })),
    distinct: new fields.BooleanField({ initial: true })
  })),
  note: new fields.StringField({ required: true, blank: true }),
  chosen: new fields.ArrayField(new fields.SchemaField({
    key: new fields.StringField({ required: true, choices: () => WOIN.attributes }),
    amount: int(1)
  }))
});

export const countdownField = () => new fields.SchemaField({
  id: new fields.StringField({ required: true, blank: false, initial: () => foundry.utils.randomID() }),
  label: new fields.StringField({ required: true, blank: true }),
  kind: new fields.StringField({ required: true, initial: "custom", choices: ["custom", "dying"] }),
  dice: int(1, { min: 0 }),
  // Pool size when formed, for reference and replenishing.
  initial: int(1, { min: 0 }),
  speed: new fields.StringField({ required: true, initial: "slow", choices: () => WOIN.countdownSpeeds }),
  stabilized: new fields.BooleanField(),
  // A dying countdown formed while still conscious (extreme Bleeding); regaining HEALTH doesn't stop it.
  conscious: new fields.BooleanField(),
  // Prompt a roll at the start of the creature's turn in combat.
  rollOnTurn: new fields.BooleanField({ initial: true }),
  // Effects that happen when the pool shrinks to a given size, e.g. "blind at 2 dice".
  stages: new fields.ArrayField(new fields.SchemaField({
    at: int(0, { min: 0 }),
    label: new fields.StringField({ required: true, blank: true })
  }))
});

export class CharacterData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      attributes: attributeMap(key => new fields.SchemaField({
        base: int(WOIN.zeroDefaultAttributes.includes(key) ? 0 : 3, { min: 0 })
      })),
      health: new fields.SchemaField({
        value: int(0),
        max: int(0, { min: 0 })
      }),
      luck: new fields.SchemaField({
        value: int(3, { min: 0 })
      }),
      size: new fields.StringField({ required: true, blank: true, choices: () => WOIN.sizes }),
      creatureType: new fields.StringField({ required: true, blank: true }),
      sentience: new fields.StringField({ required: true, blank: false, initial: "sentient", choices: () => WOIN.sentience }),
      defenses: new fields.SchemaField(Object.fromEntries(Object.keys(WOIN.defenses).map(k => [k,
        new fields.SchemaField({
          skill: new fields.StringField({ required: true, blank: true }),
          misc: int(0)
        })
      ]))),
      soak: new fields.SchemaField(Object.fromEntries(Object.keys(WOIN.soakTypes).map(k => [k,
        new fields.SchemaField({ base: int(0, { min: 0 }) })
      ]))),
      speed: int(5),
      actions: int(2, { min: 0 }),
      experience: int(0, { min: 0 }),
      vulnerabilities: vulnerabilitiesField(),
      immunities: immunitiesField(),
      unarmed: new fields.SchemaField({
        damageType: new fields.StringField({ required: true, blank: true, initial: "blunt", choices: () => WOIN.damageTypes })
      }),
      countdowns: new fields.ArrayField(countdownField()),
      maxPool: new fields.SchemaField({
        override: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null })
      }),
      age: new fields.SchemaField({
        extra: int(0, { min: 0 })
      }),
      healing: new fields.SchemaField(Object.fromEntries(Object.keys(WOIN.healingTypes).map(k => [k,
        new fields.SchemaField({
          used: new fields.BooleanField(),
          amount: int(0, { min: 0 })
        })
      ]))),
      currency: new fields.NumberField({ required: true, nullable: false, min: 0, initial: 0 }),
      power: new fields.SchemaField({
        mp: new fields.SchemaField({ value: int(0, { min: 0 }), recovered: new fields.BooleanField() }),
        cp: new fields.SchemaField({ value: int(0, { min: 0 }), recovered: new fields.BooleanField() }),
        pp: new fields.SchemaField({ value: int(0, { min: 0 }), max: int(0, { min: 0 }) })
      }),
      secrets: new fields.ArrayField(new fields.SchemaField({
        name: new fields.StringField({ required: true, blank: false }),
        category: new fields.StringField({ required: true, initial: "element", choices: () => WOIN.secretCategories }),
        grantedBy: new fields.StringField({ required: true, blank: true })
      })),
      display: new fields.SchemaField({
        mp: new fields.BooleanField(),
        cp: new fields.BooleanField(),
        pp: new fields.BooleanField(),
        secrets: new fields.BooleanField()
      }),
      biography: new fields.HTMLField()
    };
  }

  /** @override */
  static migrateData(source) {
    if (source.age) {
      delete source.age.value;
      delete source.age.category;
      delete source.age.base;
    }
    for (const [key, value] of Object.entries(source.defenses ?? {})) {
      if (typeof value === "number") source.defenses[key] = { skill: "", misc: 0 };
    }
    return super.migrateData(source);
  }

  /** @override */
  prepareBaseData() {
    for (const attr of Object.values(this.attributes)) {
      attr.bonus = 0;
      attr.sources = [];
    }
  }

  /** @override */
  prepareDerivedData() {
    const actor = this.parent;

    for (const item of actor.items) {
      if (!["heritage", "career"].includes(item.type)) continue;
      const multiplier = item.type === "career" ? Math.max(0, item.system.grade) : 1;
      for (const [key, amount] of item.system.attributeTotals()) {
        const attr = this.attributes[key];
        if (!attr || !amount) continue;
        attr.bonus += amount * multiplier;
        attr.sources.push({ label: item.name, value: amount * multiplier });
      }
    }
    for (const item of actor.items) {
      if (!item.system.statBonuses || ((item.type !== "exploit") && !item.system.equipped)) continue;
      for (const b of item.system.statBonuses) {
        const attr = b.value && b.stat.startsWith("attr") && this.attributes[b.stat.slice(4).toLowerCase()];
        if (!attr) continue;
        attr.bonus += b.value;
        attr.sources.push({ label: item.name, value: b.value });
      }
    }
    for (const attr of Object.values(this.attributes)) {
      attr.value = Math.max(0, attr.base + attr.bonus);
      attr.dice = scoreToDice(attr.value);
    }

    this.luck.max = this.attributes.luc.dice;
    this.luck.value = Math.min(this.luck.value, this.luck.max);

    this.grade = actor.itemTypes.career.reduce((sum, c) => sum + Math.max(0, c.system.grade), 0);
    this.maxPool.auto = maxPoolForGrade(this.grade, { minimum: actor.type === "npc" ? 0 : 3 });
    this.maxPool.value = this.maxPool.override ?? this.maxPool.auto;

    for (const skill of actor.itemTypes.skill) {
      skill.system.dice = scoreToDice(skill.system.rank);
      const attr = this.attributes[skill.system.attribute];
      skill.system.attributeDice = attr?.dice ?? 0;
      skill.system.poolBase = skill.system.dice + skill.system.attributeDice;
      skill.system.pool = Math.min(skill.system.poolBase, this.maxPool.value);
    }

    this.heritage = actor.itemTypes.heritage[0] ?? null;

    const types = [this.heritage?.system.creatureType, ...actor.itemTypes.exploit.map(e => e.system.creatureType),
    this.creatureType].flatMap(t => String(t ?? "").split(",")).map(t => t.trim()).filter(t => t);
    this.creatureTypes = [...new Set(types)];
    const heritageSize = this.heritage?.system.size;
    this.sizeValue = this.size || ((heritageSize in WOIN.sizes) ? heritageSize : "medium");

    this.conditions = {};
    for (const effect of actor.effects) {
      const key = effect.getFlag("woin", "condition");
      if (!key || effect.disabled) continue;
      this.conditions[key] = Math.max(this.conditions[key] ?? 0, Number(effect.getFlag("woin", "stage")) || 1);
    }
    this.luckBlocked = (this.conditions.cursed ?? 0) >= 1;

    this.vulnerable = {};
    this.immune = { damage: new Set(this.immunities.damage), conditions: new Set(this.immunities.conditions), sources: {} };
    const addVulnerability = (v, source) => {
      const entry = this.vulnerable[v.type] ??= { dice: 0, sources: [] };
      // Several vulnerabilities to the same type don't stack; the largest applies (e.g. Fire immunity raises it to 2d6).
      entry.dice = Math.max(entry.dice, v.dice);
      entry.sources.push(source);
    };
    for (const v of this.vulnerabilities) addVulnerability(v, game.i18n.localize("WOIN.Resist.Manual"));
    for (const item of actor.items) {
      if (!item.system.immunities) continue;
      if ((item.type !== "exploit") && !item.system.equipped) continue;
      for (const v of item.system.vulnerabilities) addVulnerability(v, item.name);
      for (const k of item.system.immunities.damage) {
        this.immune.damage.add(k);
        (this.immune.sources[k] ??= []).push(item.name);
      }
      for (const k of item.system.immunities.conditions) {
        this.immune.conditions.add(k);
        (this.immune.sources[k] ??= []).push(item.name);
      }
    }
    for (const k of this.immune.damage) delete this.vulnerable[k];

    this.#prepareDerivedStats(actor);

    this.age.careers = actor.itemTypes.career.reduce((sum, c) => sum + c.system.totalYears, 0);
    this.age.value = this.age.extra + this.age.careers;
    const thresholds = this.heritage?.system.age ?? {};
    this.age.expected = ageCategory(this.age.value, { young: thresholds.young, old: thresholds.old });

    this.dying = this.countdowns.find(c => c.kind === "dying") ?? null;
  }

  /**
   * Defenses, SOAK, jump, carry weight, lift, speed, the precalculated perception and initiative pools,
   * and the unarmed strike.
   * @param {Actor} actor
   */
  /**
   * SOAK against a hit (WRRD: the best SOAK that applies to the damage type; reduced by the exposed condition).
   * @param {string[]} [types]  Damage type keys
   * @returns {{value: number, kind: string|null}}
   */
  soakAgainst(types = []) {
    return soakAgainst(this.soak.profile, types, { exposed: this.conditions?.exposed ?? 0 });
  }

  #prepareDerivedStats(actor) {
    const scores = Object.fromEntries(Object.entries(this.attributes).map(([k, a]) => [k, a.value]));
    const condition = key => this.conditions[key] ?? 0;
    const sizes = Object.keys(WOIN.sizes);
    const band = sizeBand(this.sizeValue, sizes);

    const statBonuses = Object.fromEntries(Object.keys(WOIN.statBonusTargets).map(k => [k, 0]));
    const soakBonuses = [];
    for (const item of actor.items) {
      if (!item.system.statBonuses) continue;
      if ((item.type !== "exploit") && !item.system.equipped) continue;
      const armorSkill = item.system.armorType ? actor.getSkill?.(`${item.system.armorType} armor`) : null;
      const reduction = armorSkill?.system.dice ?? 0;
      const ineffective = parseDamageTypes(item.system.ineffective, Object.keys(WOIN.damageTypes));
      for (const b of item.system.statBonuses) {
        if (!(b.stat in statBonuses)) continue;
        if (b.stat.startsWith("soak")) {
          soakBonuses.push({
            kind: b.stat.slice(4).toLowerCase(), value: b.value, damageType: b.damageType, ineffective,
            source: item.name
          });
          if (b.damageType) continue;
        }
        const isDefense = b.stat.startsWith("defense");
        statBonuses[b.stat] += (isDefense && (b.value < 0) && reduction) ? Math.min(0, b.value + reduction) : b.value;
      }
    }

    for (const w of actor.itemTypes.weapon) {
      if (w.system.equipped) statBonuses.defenseMelee += Number(w.system.traitValue("meleeDefense")) || 0;
    }

    for (const [key, soak] of Object.entries(this.soak)) {
      soak.bonus = statBonuses[`soak${key.capitalize()}`];
      soak.value = Math.max(0, soak.base + soak.bonus);
    }
    this.soak.bonuses = soakBonuses;
    this.soak.profile = soakProfile(Object.fromEntries(Object.keys(WOIN.soakTypes).map(k => [k, this.soak[k].base])),
      soakBonuses);
    this.soak.total = this.soakAgainst().value;

    const physicalTen = (condition("angry") >= 3) || (condition("blind") >= 3) || (condition("downed") >= 2)
      || (condition("manic") >= 3) || (condition("slowed") >= 2) || (condition("restrained") >= 2);
    this.defense = {};
    for (const [key, config] of Object.entries(WOIN.defenses)) {
      const source = this.defenses[key];
      const attribute = config.attributes.reduce((best, k) => (this.attributes[k].dice > this.attributes[best].dice ? k : best));
      const attributeDice = this.attributes[attribute].dice;
      const skill = source.skill ? (actor.getSkill?.(source.skill) ?? null) : null;
      const skillDice = skill?.system.dice ?? 0;
      const equipment = actor.getPoolBonuses?.({ defense: key }) ?? [];
      const pool = composePool({ attributeDice, skillDice, maxPool: this.maxPool.value, bonuses: equipment });
      const sizeMod = config.size[band] ?? 0;
      const bonus = statBonuses[`defense${key.capitalize()}`] + source.misc;
      let value = defenseScore(pool.total, sizeMod + bonus);
      const physical = (key === "melee") || (key === "ranged");
      let note = null;
      if (physical && physicalTen) {
        value = 10;
        note = "WOIN.Defense.ConditionTen";
      }
      else if (physical && (condition("slowed") === 1)) value = Math.max(0, value - 4);
      this.defense[key] = {
        value, attribute, attributeDice, skill: skill?.name ?? "", skillMissing: !!source.skill && !skill,
        skillDice, equipment, dice: pool.total, sizeMod, bonus, note
      };
    }

    const jump = jumpDistances(scores);
    const cannotJump = condition("sick") >= 1;
    this.jump = {
      horizontal: cannotJump ? 0 : Math.max(0, jump.horizontal + statBonuses.jumpHorizontal),
      vertical: cannotJump ? 0 : Math.max(0, jump.vertical + statBonuses.jumpVertical)
    };

    const carrySkill = actor.getSkill?.("carry");
    let carryMax = carryWeight({ str: scores.str + (carrySkill?.system.rank ?? 0), end: scores.end });
    if (band === "large") carryMax = Math.floor(carryMax * 1.5);
    carryMax = Math.max(0, carryMax + statBonuses.carry);
    const lift = Math.max(0, (2 * carryMax) + statBonuses.lift);
    if (condition("fatigued") >= 3) carryMax = 0;
    else if (condition("fatigued") >= 1) carryMax = Math.floor(carryMax / 2);
    const carried = actor.items.reduce((sum, i) => {
      if (!["weapon", "equipment"].includes(i.type) || !i.system.carried) return sum;
      return sum + (i.system.weight * i.system.quantity);
    }, 0);
    this.carry = {
      value: Math.round(carried * 100) / 100,
      max: carryMax,
      lift,
      encumbered: carried > carryMax,
      pct: carryMax ? Math.min(100, Math.round((carried / carryMax) * 100)) : 100
    };

    if (condition("fatigued") >= 2) this.health.max = Math.ceil(this.health.max / 2);

    this.speedBase = this.speed;
    if ((condition("slowed") >= 1) || (condition("fatigued") >= 3) || (condition("pained") >= 3) || (condition("sick") >= 3)) {
      this.speed = Math.floor(this.speed / 2);
    }
    if (condition("slowed") >= 3) this.speed = Math.min(this.speed, 1);

    this.power.mp.max = Math.max(0, (3 * this.attributes.mag.value) + statBonuses.mpMax);
    this.power.mp.spellLimit = this.attributes.mag.value;
    this.power.cp.max = Math.max(0, this.attributes.chi.dice + statBonuses.cpMax);
    this.power.pp.turnLimit = this.attributes.psi.value;
    for (const pool of Object.values(this.power)) pool.value = Math.min(pool.value, pool.max);
    this.secretLimit = this.attributes.log.value;

    this.checkAdjustment = {};
    this.perception = this.#checkPool(actor, "perception");
    this.initiative = this.#checkPool(actor, "initiative");

    const unarmedSkill = bestSkill(actor, game.settings.get("woin", "unarmedSkill"));
    this.unarmedStrike = {
      skill: unarmedSkill?.name ?? "",
      attribute: unarmedSkill?.system.attribute || "str",
      damageDice: Math.max(0, unarmedDamageDice(this.sizeValue, sizes) + statBonuses.unarmedDice),
      damageBonus: statBonuses.unarmedDamage,
      damageType: this.unarmed.damageType
    };
  }

  /**
   * The pool for a precalculated check, using the attribute and best skill from WOIN.checks.
   * @param {Actor} actor
   * @param {"perception"|"initiative"} check
   */
  #checkPool(actor, check) {
    const { attribute: attributeKey, skills: skillNames } = WOIN.checks[check];
    const skill = bestSkill(actor, skillNames);
    const attributeDice = this.attributes[attributeKey]?.dice ?? 0;
    const skillDice = skill?.system.dice ?? 0;
    const printed = this.checks?.[check].override ?? null;
    this.checkAdjustment[check] = (printed === null) ? 0
      : printed - composePool({ attributeDice, skillDice, maxPool: this.maxPool.value }).capped;
    const bonuses = (actor.getPoolBonuses?.({ skill: skill?.name, attribute: attributeKey, check }) ?? []).filter(b => !b.optional);
    const pool = composePool({ attributeDice, skillDice, maxPool: this.maxPool.value, bonuses });
    return { attribute: attributeKey, skill: skill?.name ?? skillNames, trained: !!skill, dice: pool.total, bonuses };
  }
}

/**
 * The actor's best skill from a comma-separated list of names (e.g. "tactics, reactions").
 * @param {Actor} actor
 * @param {string} names
 * @returns {Item|null}
 */
export function bestSkill(actor, names) {
  let best = null;
  for (const name of String(names ?? "").split(",")) {
    const skill = actor.getSkill?.(name.trim());
    if (skill && (!best || (skill.system.dice > best.system.dice))) best = skill;
  }
  return best;
}

export class NPCData extends CharacterData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      // A statblock's printed INITIATIVE and PERCEPTION pools. Blank derives them, as for a character.
      checks: new fields.SchemaField(Object.fromEntries(["perception", "initiative"].map(k => [k, new fields.SchemaField({
        override: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null })
      })])))
    };
  }
}

class BaseItemData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      description: new fields.HTMLField(),
      source: sourceField()
    };
  }
}

export class SkillData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      attribute: new fields.StringField({ required: true, blank: true, initial: "", choices: () => WOIN.attributes }),
      rank: int(0, { min: 0 }),
      categories: new fields.ArrayField(new fields.StringField({ required: true, blank: false }))
    };
  }

  get categoriesLabel() {
    return this.categories.map(c => `[${c}]`).join(", ");
  }
}

export class ExploitData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      exploitType: new fields.StringField({ required: true, initial: "general", choices: () => WOIN.exploitTypes }),
      prerequisites: new fields.StringField({ required: true, blank: true }),
      repeatable: new fields.BooleanField(),
      secrets: new fields.SchemaField({
        granted: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
        options: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
        count: new fields.NumberField({ required: true, integer: true, min: 0, initial: 0 }),
        categories: new fields.SetField(new fields.StringField({ required: true, choices: () => WOIN.secretCategories }))
      }),
      creatureType: new fields.StringField({ required: true, blank: true }),
      attack: new fields.SchemaField({
        enabled: new fields.BooleanField(),
        weaponType: new fields.StringField({ required: true, initial: "ranged", choices: () => WOIN.weaponTypes }),
        attribute: new fields.StringField({ required: true, initial: "agi", choices: () => WOIN.attributes }),
        skill: new fields.StringField({ required: true, blank: true }),
        dice: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null }),
        defense: new fields.StringField({
          required: true, initial: "ranged", choices: () => Object.fromEntries(
            Object.keys(WOIN.defenses).map(k => [k, `WOIN.Defense.${k}`]))
        }),
        damage: new fields.StringField({ required: true, blank: true, initial: "1d6" }),
        types: new fields.ArrayField(new fields.StringField({ required: true, choices: () => WOIN.damageTypes })),
        range: new fields.StringField({ required: true, blank: true }),
        damageBonus: new fields.BooleanField()
      }),
      poolBonuses: poolBonusesField(),
      statBonuses: statBonusesField(),
      damageBonuses: damageBonusesField(),
      vulnerabilities: vulnerabilitiesField(),
      immunities: immunitiesField()
    };
  }
}

class GrantingItemData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      attributes: attributeGrantsField(),
      skills: new fields.SchemaField({
        options: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
        any: new fields.BooleanField(),
        count: int(2, { min: 0 }),
        ledger: new fields.ArrayField(new fields.SchemaField({
          grade: int(1),
          name: new fields.StringField({ required: true }),
          created: new fields.BooleanField()
        }))
      }),
      exploits: new fields.SchemaField({
        granted: new fields.SetField(new fields.DocumentUUIDField({ type: "Item" })),
        options: new fields.SetField(new fields.DocumentUUIDField({ type: "Item" })),
        count: int(1, { min: 0 }),
        universal: new fields.BooleanField()
      })
    };
  }

  /** @override */
  static migrateData(source) {
    const attributes = source.attributes;
    if (attributes?.choice) {
      const { count, amount, options } = attributes.choice;
      attributes.choices ??= count ? [{ count, amount: amount ?? 1, options: options ?? [], distinct: true }] : [];
      if (Array.isArray(attributes.chosen)) {
        attributes.chosen = attributes.chosen.map(c => (typeof c === "string" ? { key: c, amount: amount ?? 1 } : c));
      }
      delete attributes.choice;
    }
    if (typeof source.skills === "string") source.skills = { options: source.skills.split(",").map(s => s.trim()).filter(s => s) };
    return super.migrateData(source);
  }

  /**
   * Total attribute bonus per key, combining fixed values and the chosen picks.
   * @returns {Map<string, number>}
   */
  attributeTotals() {
    const totals = new Map();
    for (const [k, v] of Object.entries(this.attributes.fixed)) if (v) totals.set(k, v);
    for (const { key, amount } of this.attributes.chosen) totals.set(key, (totals.get(key) ?? 0) + amount);
    return totals;
  }

  get attributesLabel() {
    const parts = Object.entries(this.attributes.fixed).filter(([, v]) => v)
      .map(([k, v]) => `${game.i18n.localize(WOIN.attributeAbbreviations[k])} ${v > 0 ? "+" : ""}${v}`);
    if (this.attributes.note) parts.push(this.attributes.note);
    return parts.join(", ");
  }
}

export class HeritageData extends GrantingItemData {
  static defineSchema() {
    const schema = super.defineSchema();
    schema.skills.fields.count.initial = 3;
    return {
      ...schema,
      age: new fields.SchemaField({
        young: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: 17 }),
        old: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: 60 })
      }),
      size: new fields.StringField({ required: true, initial: "medium", choices: () => WOIN.sizes }),
      sizeNote: new fields.StringField({ required: true, blank: true }),
      creatureType: new fields.StringField({ required: true, blank: true, initial: "humanoid" })
    };
  }

  /** @override */
  static migrateData(source) {
    if ((typeof source.size === "string") && !(source.size in WOIN.sizes)) {
      const s = source.size.trim().toLowerCase();
      source.size = s in WOIN.sizes ? s : "medium";
    }
    return super.migrateData(source);
  }
}

export class CareerData extends GrantingItemData {
  static defineSchema() {
    const schema = super.defineSchema();
    schema.exploits.fields.universal.initial = true;
    return {
      ...schema,
      origin: new fields.BooleanField(),
      grade: int(1, { min: 0 }),
      time: new fields.StringField({ required: true, blank: true, initial: "1d6" }),
      years: new fields.ArrayField(int(0, { min: 0 })),
      yearsManual: new fields.BooleanField(),
      prerequisites: new fields.StringField({ required: true, blank: true })
    };
  }

  get totalYears() {
    return this.years.reduce((a, b) => a + b, 0);
  }
}

const alField = () => new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null });

const physicalFields = () => ({
  al: alField(),
  equipped: new fields.BooleanField({ initial: true }),
  carried: new fields.BooleanField({ initial: true }),
  quantity: int(1, { min: 0 }),
  weight: new fields.NumberField({ required: true, nullable: false, min: 0, initial: 0 }),
  cost: new fields.StringField({ required: true, blank: true })
});

export class WeaponData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      ...physicalFields(),
      weaponType: new fields.StringField({ required: true, initial: "melee", choices: () => WOIN.weaponTypes }),
      size: new fields.StringField({ required: true, blank: true, initial: "", choices: () => WOIN.weaponSizes }),
      skill: new fields.StringField({ required: true, blank: true }),
      damage: new fields.ArrayField(new fields.SchemaField({
        label: new fields.StringField({ required: true, blank: true }),
        formula: new fields.StringField({ required: true, blank: true, initial: "1d6" }),
        types: new fields.ArrayField(new fields.StringField({ required: true, choices: () => WOIN.damageTypes }))
      }), { initial: [{ label: "", formula: "1d6", types: [] }] }),
      traits: new fields.ArrayField(new fields.SchemaField({
        key: new fields.StringField({ required: true, choices: () => WOIN.weaponTraits }),
        value: new fields.StringField({ required: true, blank: true })
      })),
      special: new fields.StringField({ required: true, blank: true }),
      qualityDice: int(0),
      range: new fields.StringField({ required: true, blank: true })
    };
  }

  /** @override */
  static migrateData(source) {
    if (typeof source.damage === "string") {
      const typed = String(source.damageType ?? "").trim().toLowerCase();
      const type = Object.keys(WOIN.damageTypes).find(k => k === typed);
      source.damage = [{ label: "", formula: source.damage, types: type ? [type] : [] }];
    }
    if (Array.isArray(source.damage)) {
      for (const d of source.damage) {
        if (("type" in d) && !d.types) {
          d.types = d.type ? [d.type] : [];
          delete d.type;
        }
      }
    }
    if (source.weaponType === "versatile") {
      source.weaponType = "melee";
      source.traits ??= [];
      if (!source.traits.some(t => t.key === "versatile")) source.traits.push({ key: "versatile", value: "" });
    }
    return super.migrateData(source);
  }

  /** @param {string} key */
  hasTrait(key) {
    return this.traits.some(t => t.key === key);
  }

  /** @param {string} key */
  traitValue(key) {
    return this.traits.find(t => t.key === key)?.value ?? null;
  }

  get traitsLabel() {
    if (!this.traits.length) return this.special;
    return this.traits.map(t => {
      const label = game.i18n.localize(WOIN.weaponTraits[t.key]?.label ?? t.key);
      return t.value ? `${label} (${t.value})` : label;
    }).join(", ");
  }

  get damageLabel() {
    return this.damage.map(d => [d.formula, d.types.map(t => game.i18n.localize(WOIN.damageTypes[t])).join("/")]
      .filterJoin(" ")).join(" / ");
  }
}

export class EquipmentData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      ...physicalFields(),
      category: new fields.StringField({ required: true, initial: "gear", choices: () => WOIN.equipmentCategories }),
      armorType: new fields.StringField({ required: true, blank: true, initial: "", choices: () => WOIN.armorTypes }),
      ineffective: new fields.StringField({ required: true, blank: true }),
      poolBonuses: poolBonusesField(),
      statBonuses: statBonusesField(),
      damageBonuses: damageBonusesField(),
      vulnerabilities: vulnerabilitiesField(),
      immunities: immunitiesField()
    };
  }
}

export class SpellData extends BaseItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      skills: new fields.ArrayField(new fields.StringField({ required: true, choices: () => WOIN.magicSkills })),
      secrets: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
      duration: int(0, { min: 0 }),
      range: int(0, { min: 0 }),
      area: int(0, { min: 0 }),
      castingTime: int(0, { min: 0 }),
      contingency: new fields.BooleanField(),
      contingencyTrigger: new fields.StringField({ required: true, blank: true }),
      discerning: new fields.BooleanField(),
      conditions: new fields.ArrayField(new fields.SchemaField({
        key: new fields.StringField({ required: true, choices: () => WOIN.conditions }),
        severe: new fields.BooleanField(),
        persistent: new fields.BooleanField()
      })),
      enhancements: new fields.ArrayField(new fields.SchemaField({
        id: new fields.StringField({ required: true }),
        name: new fields.StringField({ required: true }),
        skill: new fields.StringField({ required: true, blank: true }),
        cost: new fields.ObjectField(),
        units: int(1, { min: 0 }),
        choice: int(0, { min: 0 }),
        manual: int(0, { min: 0 }),
        damageType: new fields.StringField({ required: true, blank: true, choices: () => WOIN.damageTypes }),
        note: new fields.StringField({ required: true, blank: true })
      })),
      target: new fields.SchemaField({
        unwilling: new fields.BooleanField(),
        defense: new fields.StringField({
          required: true, initial: "ranged", choices: () => Object.fromEntries(
            Object.keys(WOIN.defenses).map(k => [k, `WOIN.Defense.${k}`]))
        })
      })
    };
  }

  /** @override */
  prepareDerivedData() {
    this.cost = spellCost(this);
  }
}
