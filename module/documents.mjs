import { WOIN } from "./config.mjs";
import { selectorMatches } from "./dice-pool.mjs";
import { applyGrants, queueSecretGrants, removeGrants, revokeGrades, revokeSecrets, rollGradeYears } from "./grants.mjs";
import { rollPool } from "./rolls.mjs";
import { DAMAGING_ENHANCEMENTS, enhancementDice, secretDamageTypes, spellDamageTypes } from "./spell-cost.mjs";

export class WoinActor extends Actor {

  /**
   * Find a skill item by name, case-insensitively.
   * @param {string} name
   * @returns {Item|undefined}
   */
  getSkill(name) {
    const n = String(name ?? "").trim().toLowerCase();
    if (!n) return undefined;
    return this.itemTypes.skill.find(s => s.name.trim().toLowerCase() === n);
  }

  /**
   * Gather bonus dice that apply above the maximum pool: exploits always, equipment only while equipped.
   * @param {object} context  See selectorMatches
   * @returns {{label: string, dice: number, kind: string, itemId: string}[]}
   */
  getPoolBonuses(context) {
    const bonuses = [];
    for (const item of this.items) {
      const isExploit = item.type === "exploit";
      const isGear = (item.type === "equipment") && item.system.equipped;
      if (!isExploit && !isGear) continue;
      for (const b of item.system.poolBonuses) {
        if (!b.dice || !selectorMatches(b.selector, context)) continue;
        bonuses.push({
          label: b.label || item.name, dice: b.dice, kind: isExploit ? "exploit" : "equipment", itemId: item.id,
          optional: !b.always && !context.defense
        });
      }
    }
    if (!context.defense) {
      const conditions = this.system.conditions ?? {};
      if ((conditions.sick ?? 0) >= 2) {
        bonuses.push({ label: game.i18n.localize("WOIN.Condition.sick.name"), dice: -2, kind: "penalty" });
      }
      if (conditions.deaf && ["perception", "initiative"].includes(context.check)) {
        bonuses.push({ label: game.i18n.localize("WOIN.Condition.deaf.name"), dice: -conditions.deaf, kind: "penalty" });
      }
    }
    const printed = context.check ? this.system.checkAdjustment?.[context.check] : 0;
    if (printed) bonuses.push({ label: game.i18n.localize("WOIN.Roll.Statblock"), dice: printed, kind: "statblock" });
    if (context.check === "initiative") {
      for (const w of this.itemTypes.weapon) {
        const dice = Number(w.system.traitValue("initiative")) || 0;
        if (w.system.equipped && dice) bonuses.push({ label: w.name, dice, kind: "equipment", itemId: w.id });
      }
    }
    return bonuses;
  }

  /**
   * Extra damage from exploits and equipped gear that applies to an attack, e.g. Surprise attack's +2d6.
   * @param {object} context  See selectorMatches
   * @returns {{label: string, dice: number, flat: number, always: boolean, itemId: string}[]}
   */
  getDamageBonuses(context) {
    const bonuses = [];
    for (const item of this.items) {
      const applies = (item.type === "exploit") || ((item.type === "equipment") && item.system.equipped);
      if (!applies || !item.system.damageBonuses) continue;
      for (const b of item.system.damageBonuses) {
        if ((!b.dice && !b.flat) || !selectorMatches(b.selector, context)) continue;
        bonuses.push({ label: b.label || item.name, dice: b.dice, flat: b.flat, always: b.always, itemId: item.id });
      }
    }
    return bonuses;
  }

  async rollAttribute(key, options = {}) {
    const attr = this.system.attributes[key];
    if (!attr) return null;
    return rollPool({
      actor: this,
      label: game.i18n.localize(WOIN.attributes[key]),
      attributeKey: key,
      ...options
    });
  }

  async rollSkill(skillOrName, options = {}) {
    const skill = typeof skillOrName === "string" ? this.getSkill(skillOrName) : skillOrName;
    if (!skill) {
      ui.notifications.warn(game.i18n.format("WOIN.Warning.NoSkill", { name: skillOrName }));
      return null;
    }
    return rollPool({
      actor: this, label: skill.name, attributeKey: skill.system.attribute || this.#bestAttribute(), skill,
      ...options
    });
  }

  /**
   * Roll a precalculated check (perception or initiative) using the attribute and skill from WOIN.checks.
   * @param {"perception"|"initiative"} check
   */
  async rollCheck(check, options = {}) {
    const { attribute, skill: skillName } = this.system[check];
    return rollPool({
      actor: this,
      label: game.i18n.localize(`WOIN.Stat.${check}`),
      attributeKey: attribute,
      skill: this.getSkill(skillName) ?? null,
      check,
      ...options
    });
  }

  /**
   * The unarmed strike every creature has: 1d6 (+1d6 per size above medium) blunt damage, adding the greater of the
   * unarmed skill's dice or STR dice. Modified by "unarmed" pool bonuses and unarmed stat bonuses.
   * @returns {object}  A weapon-like object understood by rollPool
   */
  getUnarmedStrike() {
    const strike = this.system.unarmedStrike;
    const damageType = strike.damageType;
    const flat = strike.damageBonus;
    const formula = `${strike.damageDice}d6${flat ? ` ${flat > 0 ? "+" : "-"} ${Math.abs(flat)}` : ""}`;
    const typeLabel = damageType ? game.i18n.localize(WOIN.damageTypes[damageType]) : "";
    return {
      unarmed: true,
      name: game.i18n.localize("WOIN.Unarmed.Name"),
      uuid: null,
      system: {
        weaponType: "melee",
        skill: strike.skill,
        damage: [{ label: "", formula, types: damageType ? [damageType] : [] }],
        damageLabel: [formula, typeLabel].filterJoin(" "),
        traits: [],
        traitsLabel: "",
        qualityDice: 0,
        hasTrait: () => false,
        traitValue: () => null
      }
    };
  }

  /**
   * The attack an exploit grants (e.g. Firebolt), as a weapon-like object understood by rollPool.
   * @param {Item} exploit
   */
  getExploitAttack(exploit) {
    const a = exploit.system.attack;
    const typeLabels = a.types.map(t => game.i18n.localize(WOIN.damageTypes[t])).join("/");
    return {
      exploit: true,
      name: exploit.name,
      uuid: exploit.uuid,
      img: exploit.img,
      system: {
        weaponType: a.weaponType,
        skill: a.skill,
        // The defense this attack targets, e.g. MENTAL for Psi-blast.
        defense: a.defense,
        noDamageBonus: !a.damageBonus,
        fixedDice: a.dice,
        damage: [{ label: "", formula: a.damage || "0", types: a.types }],
        damageLabel: [a.damage, typeLabels].filterJoin(" "),
        range: a.range,
        traits: [],
        traitsLabel: "",
        qualityDice: 0,
        hasTrait: () => false,
        traitValue: () => null
      }
    };
  }

  async rollExploitAttack(exploit, options = {}) {
    const a = exploit.system.attack;
    const weapon = this.getExploitAttack(exploit);
    return rollPool({
      actor: this, label: exploit.name, attributeKey: a.attribute, skill: this.getSkill(a.skill) ?? null,
      weapon, ...options
    });
  }

  /**
   * Cast a spell (WRRD): the MAG attribute must be at least the spell's MP cost, and the caster needs the MP. The check
   * is MAG + the best of the spell's skills against 10 + MP, or a MAG attack against an unwilling target's defense
   * (whichever is higher). MP is spent once the roll is made.
   * @param {Item} spell
   */
  async castSpell(spell, options = {}) {
    const sys = spell.system;
    const cost = sys.cost.total;
    const mp = this.system.power.mp;
    if (cost > this.system.attributes.mag.value) {
      ui.notifications.warn(game.i18n.format("WOIN.Spell.OverMagic", { cost, mag: this.system.attributes.mag.value }));
      return null;
    }
    if (cost > mp.value) {
      ui.notifications.warn(game.i18n.format("WOIN.Spell.NotEnoughMP", { cost, mp: mp.value }));
      return null;
    }
    const skill = sys.skills.map(k => this.getSkill(WOIN.magicSkills[k]?.skill)).filter(s => s)
      .sort((a, b) => b.system.dice - a.system.dice)[0] ?? null;
    const damage = enhancementDice(sys.enhancements, /damage/i);
    const healing = enhancementDice(sys.enhancements, /health/i);
    const types = spellDamageTypes(sys, WOIN.secretDamageTypes);
    const typeLabel = t => game.i18n.localize(WOIN.damageTypes[t] ?? t);
    const fromSecrets = secretDamageTypes(sys.secrets, WOIN.secretDamageTypes);
    const details = [
      `${sys.cost.total} MP — ${[...sys.skills.map(k => WOIN.magicSkills[k]?.verb), ...sys.secrets].filterJoin(" ")}`,
      ...sys.cost.lines.map(l => `${l.label}: ${l.mp} MP`),
      ...sys.enhancements.filter(e => DAMAGING_ENHANCEMENTS.has(e.name)).flatMap(e => {
        const chosen = e.damageType ? [e.damageType] : fromSecrets;
        return chosen.length ? [`${e.name}: ${chosen.map(typeLabel).join("/")}`] : [];
      }),
      sys.cost.reduction ? game.i18n.format("WOIN.Spell.CastingTimeReduction", { mp: sys.cost.reduction }) : null,
      healing ? game.i18n.format("WOIN.Spell.Heals", { dice: healing }) : null
    ].filter(d => d);

    let weapon = null;
    if (sys.target.unwilling || damage) {
      weapon = {
        exploit: true, name: spell.name, uuid: spell.uuid,
        system: {
          weaponType: sys.range > 0 ? "ranged" : "melee",
          skill: skill?.name ?? "",
          defense: sys.target.defense,
          noDamageBonus: true,
          damage: [{ label: "", formula: damage || "0", types }],
          damageLabel: damage ? [damage, types.map(typeLabel).join("/")].filterJoin(" ") : "",
          traits: [], traitsLabel: "", qualityDice: 0, hasTrait: () => false, traitValue: () => null
        }
      };
    }
    const conditions = sys.conditions.map(c => ({
      keys: c.severe ? `${c.key},${c.key}` : c.key,
      label: game.i18n.format("WOIN.Critical.Apply", {
        condition: `${game.i18n.localize(`WOIN.Condition.${c.key}.name`)}${c.severe ? ` (${game.i18n.localize("WOIN.ConditionStage.2")})` : ""}`
      })
    }));
    const message = await rollPool({
      actor: this, label: spell.name, attributeKey: "mag", skill, weapon,
      difficulty: sys.cost.difficulty, details, conditions, ...options
    });
    if (message) await this.update({ "system.power.mp.value": mp.value - cost });
    return message;
  }

  async rollHealth() {
    const { end, wil } = this.system.attributes;
    const hardy = this.getSkill("hardy");
    const dice = end.dice + wil.dice + (hardy?.system.dice ?? 0);
    const roll = await new Roll(`${dice}d6`).evaluate();
    const total = Math.max(10, roll.total);
    await this.update({ "system.health.max": total, "system.health.value": total });
    const parts = [`END ${end.dice}d6`, `WIL ${wil.dice}d6`, hardy ? `${hardy.name} ${hardy.system.dice}d6` : null].filter(p => p);
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this }), flavor: game.i18n.format(
        total > roll.total ? "WOIN.Actor.RolledHealthMinimum" : "WOIN.Actor.RolledHealth",
        { name: this.name, parts: parts.join(" + "), total })
    });
    return total;
  }

  async rollPsionicPoints() {
    const dice = this.system.attributes.psi.dice + this.system.attributes.wil.dice;
    const roll = await new Roll(`${dice}d6`).evaluate();
    await this.update({ "system.power.pp.max": roll.total, "system.power.pp.value": roll.total });
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor: game.i18n.format("WOIN.Power.RolledPP", { name: this.name, dice })
    });
    return roll.total;
  }

  async rollUnarmed(options = {}) {
    const strike = this.system.unarmedStrike;
    const weapon = this.getUnarmedStrike();
    return rollPool({
      actor: this, label: weapon.name, attributeKey: strike.attribute,
      skill: this.getSkill(strike.skill) ?? null, weapon, ...options
    });
  }

  #bestAttribute() {
    const primary = ["str", "agi", "end", "int", "log", "wil", "cha"];
    return primary.reduce((best, k) => (this.system.attributes[k].dice > this.system.attributes[best].dice ? k : best));
  }

  async rollWeapon(weapon, options = {}) {
    const skill = this.getSkill(weapon.system.skill);
    const traitAttribute = weapon.system.traits.map(t => WOIN.weaponTraits[t.key]?.attackAttribute).find(a => a);
    const attributeKey = traitAttribute || skill?.system.attribute || WOIN.weaponTypeDefaultAttribute[weapon.system.weaponType];
    return rollPool({ actor: this, label: weapon.name, attributeKey, skill, weapon, ...options });
  }

  /**
   * Apply healing. Spell, item, and exploit healing can each only be received once per day.
   * @param {number} amount
   * @param {string} [type]   A key of WOIN.healingTypes, or anything else for unrestricted healing
   * @param {object} [options]
   * @param {boolean} [options.force]  Ignore the once-per-day limit
   * @returns {Promise<boolean>}  Whether healing was applied
   */
  async receiveHealing(amount, type = "other", { force = false } = {}) {
    amount = Math.max(0, Math.floor(Number(amount) || 0));
    const limited = type in WOIN.healingTypes;
    if (limited && this.system.healing[type].used && !force) {
      ui.notifications.warn(game.i18n.format("WOIN.Healing.AlreadyUsed", {
        name: this.name, type: game.i18n.localize(WOIN.healingTypes[type])
      }));
      return false;
    }
    const { value, max } = this.system.health;
    const healed = Math.max(0, Math.min(amount, max - value));
    const updates = { "system.health.value": value + healed };
    if (limited) {
      updates[`system.healing.${type}.used`] = true;
      updates[`system.healing.${type}.amount`] = this.system.healing[type].amount + healed;
    }
    await this.update(updates);
    return true;
  }

  async rollRecovery() {
    if (this.system.healing.recovery.used) {
      ui.notifications.warn(game.i18n.format("WOIN.Rest.RecoveryUsed", { name: this.name }));
      return null;
    }
    const dice = this.system.attributes.end.dice;
    const roll = await new Roll(`${dice}d6`).evaluate();
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor: game.i18n.format("WOIN.Rest.Recovered", { name: this.name, dice })
    });
    await this.receiveHealing(roll.total, "recovery", { force: true });
    return roll;
  }

  /**
   * Regain all MP or Chi points, once per day.
   * @param {"mp"|"cp"} key
   */
  async recoverPower(key) {
    const pool = this.system.power[key];
    if (pool.recovered) {
      ui.notifications.warn(game.i18n.format("WOIN.Rest.PowerUsed", { name: this.name, pool: game.i18n.localize(WOIN.powerPools[key].abbr) }));
      return false;
    }
    await this.update({ [`system.power.${key}.value`]: pool.max, [`system.power.${key}.recovered`]: true });
    ui.notifications.info(game.i18n.format("WOIN.Rest.PowerRecovered", { name: this.name, pool: game.i18n.localize(WOIN.powerPools[key].abbr), value: pool.max }));
    return true;
  }

  async rest() {
    const updates = {};
    for (const k of Object.keys(WOIN.healingTypes)) {
      updates[`system.healing.${k}.used`] = false;
      updates[`system.healing.${k}.amount`] = 0;
    }
    updates["system.power.mp.recovered"] = false;
    updates["system.power.cp.recovered"] = false;
    const countdowns = this.system.toObject().countdowns;
    const dying = countdowns.filter(c => c.kind === "dying").length;
    updates["system.countdowns"] = countdowns.filter(c => c.kind !== "dying");
    let ppRoll = null;
    if (this.system.display.pp && this.system.power.pp.max) {
      ppRoll = await new Roll(`${this.system.attributes.wil.dice}d6`).evaluate();
      updates["system.power.pp.value"] = Math.min(this.system.power.pp.max, this.system.power.pp.value + ppRoll.total);
    }
    await this.update(updates);
    const conditions = this.effects.filter(e => e.getFlag("woin", "condition"));
    if (conditions.length) await this.deleteEmbeddedDocuments("ActiveEffect", conditions.map(e => e.id));

    const loc = k => game.i18n.localize(k);
    const lines = [loc("WOIN.Rest.ResetDaily")];
    if (dying) lines.push(loc("WOIN.Rest.DyingCleared"));
    if (conditions.length) lines.push(game.i18n.format("WOIN.Rest.ConditionsEnded", { names: conditions.map(e => e.name).join(", ") }));
    if (ppRoll) lines.push(game.i18n.format("WOIN.Rest.PPRecovered", { total: ppRoll.total }));
    const content = await foundry.applications.handlebars.renderTemplate("systems/woin/templates/chat/rest-card.hbs", {
      title: game.i18n.format("WOIN.Rest.CardTitle", { name: this.name }), lines,
      recoveryHint: game.i18n.format("WOIN.Rest.RecoveryHint", { dice: this.system.attributes.end.dice })
    });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this }), content, rolls: ppRoll ? [ppRoll] : [] });
  }

  async rollAge() {
    const lines = [];
    const rolls = [];
    const itemUpdates = [];
    let total = this.system.age.extra;
    for (const career of this.itemTypes.career) {
      if (career.system.yearsManual) {
        total += career.system.totalYears;
        lines.push({ label: `${career.name} (${career.system.grade})`, formula: game.i18n.localize("WOIN.Age.Entered"), total: career.system.totalYears });
        continue;
      }
      const { years, rolls: careerRolls } = await rollGradeYears(career, career.system.grade);
      rolls.push(...careerRolls);
      itemUpdates.push({ _id: career.id, "system.years": years, "system.yearsManual": false });
      const sum = years.reduce((a, b) => a + b, 0);
      total += sum;
      lines.push({ label: `${career.name} (${career.system.grade})`, formula: career.system.time, total: sum });
    }
    if (this.system.age.extra) lines.push({ label: game.i18n.localize("WOIN.Age.Extra"), formula: "", total: this.system.age.extra });
    await this.updateEmbeddedDocuments("Item", itemUpdates);

    const content = await foundry.applications.handlebars.renderTemplate("systems/woin/templates/chat/age-card.hbs", {
      lines, total
    });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this }), content, rolls, sound: CONFIG.sounds.dice });
    return total;
  }

  /**
   * Roll the years spent in a career: one roll of its time formula per grade.
   * @param {Item} career
   */
  async rollCareerYears(career) {
    const { years, rolls } = await rollGradeYears(career, career.system.grade);
    await career.update({ "system.years": years, "system.yearsManual": false });
    const total = years.reduce((a, b) => a + b, 0);
    const content = await foundry.applications.handlebars.renderTemplate("systems/woin/templates/chat/age-card.hbs", {
      title: career.name,
      lines: years.map((y, i) => ({ label: game.i18n.format("WOIN.Age.GradeN", { n: i + 1 }), formula: career.system.time, total: y })),
      total, totalLabel: game.i18n.localize("WOIN.Age.Years")
    });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this }), content, rolls, sound: CONFIG.sounds.dice });
    return total;
  }

  /**
   * Enter the years spent in a career by hand.
   * @param {Item} career
   * @param {number} years
   */
  async setCareerYears(career, years) {
    years = Math.max(0, Math.floor(Number(years) || 0));
    return career.update({ "system.years": [years], "system.yearsManual": true });
  }

  /** @override */
  async _preUpdate(changed, options, user) {
    if ((await super._preUpdate(changed, options, user)) === false) return false;
    if (foundry.utils.hasProperty(changed, "system.health.value")) options.woinPriorHealth = this.system.health.value;
  }

  /** @override */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    if (userId !== game.user.id) return;
    if (options.woinPriorHealth !== undefined) this.#onHealthChange(options.woinPriorHealth, this.system.health.value);
  }

  #onHealthChange(prior, current) {
    const countdowns = game.woin.countdowns;
    if ((prior > 0) && (current <= 0)) countdowns.startDying(this);
    else if ((prior <= 0) && (current < prior)) countdowns.damageWhileDying(this);
    else if ((prior <= 0) && (current > 0)) countdowns.recoverFromDying(this);
  }
}

export class WoinItem extends Item {

  /** @override */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    // Careers added to an actor start at grade 1 with no years rolled.
    if (this.actor && (this.type === "career") && !options.woinSkipGrants) {
      this.updateSource({ "system.grade": Math.max(1, this.system.grade), "system.years": [], "system.yearsManual": false });
    }
    // Choices are made per actor, so clear any stale picks.
    if (this.actor && ["heritage", "career"].includes(this.type) && !options.woinSkipGrants) {
      this.updateSource({ "system.attributes.chosen": [], "system.skills.ledger": [] });
    }
  }

  /** @override */
  _onCreate(data, options, userId) {
    super._onCreate(data, options, userId);
    if ((userId !== game.user.id) || !this.actor || options.woinSkipGrants) return;
    if (this.type === "exploit") queueSecretGrants(this);
    if (!["heritage", "career"].includes(this.type)) return;
    this.#onGrantingItemCreated();
  }

  async #onGrantingItemCreated() {
    const actor = this.actor;
    if (this.type === "heritage") {
      // A character only has one heritage.
      const others = actor.itemTypes.heritage.filter(h => h.id !== this.id);
      for (const h of others) await h.delete();
    }
    const grades = this.type === "career" ? Array.from({ length: this.system.grade }, (_, i) => i + 1) : [1];
    await applyGrants(this, grades);
  }

  /** @override */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    if ((userId !== game.user.id) || !this.actor || (this.type !== "career")) return;
    const prior = options.woinPriorGrade;
    const grade = foundry.utils.getProperty(changed, "system.grade");
    if ((grade === undefined) || (prior === undefined) || (grade === prior)) return;
    if (grade > prior) {
      const grades = Array.from({ length: grade - prior }, (_, i) => prior + i + 1);
      applyGrants(this, grades, { attributes: false }).then(() => this.#rollNewGrades(grades));
    }
    else revokeGrades(this, grade);
  }

  /** @override */
  async _preUpdate(changed, options, user) {
    if ((await super._preUpdate(changed, options, user)) === false) return false;
    if ((this.type === "career") && foundry.utils.hasProperty(changed, "system.grade")) {
      options.woinPriorGrade = this.system.grade;
    }
  }

  /** @override */
  _onDelete(options, userId) {
    super._onDelete(options, userId);
    if ((userId !== game.user.id) || !this.actor) return;
    if (["heritage", "career"].includes(this.type)) removeGrants(this);
    if (this.type === "exploit") revokeSecrets(this);
  }

  /**
   * New grades of a career whose years were already rolled get their own roll, so age stays complete.
   * Careers with years entered by hand, or not yet rolled, are left alone.
   * @param {number[]} grades
   */
  async #rollNewGrades(grades) {
    if (this.system.yearsManual || !this.system.years.length || !grades.length) return;
    const existing = this.system.years.slice(0, Math.min(...grades) - 1);
    const { years: added } = await rollGradeYears(this, grades.length);
    await this.update({ "system.years": existing.concat(added) });
    const delta = added.reduce((a, b) => a + b, 0);
    ui.notifications.info(game.i18n.format("WOIN.Age.Aged", { name: this.actor.name, years: delta, career: this.name }));
  }

}
