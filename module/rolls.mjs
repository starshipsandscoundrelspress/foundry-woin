import { WOIN } from "./config.mjs";
import { composePool, maxExchange, staticDamageBonus } from "./dice-pool.mjs";
import { detectCritical, prepareCritical } from "./critical.mjs";
import { registerChatAction } from "./chat-actions.mjs";
import { damageAfterSoak } from "./soak.mjs";

const { DialogV2 } = foundry.applications.api;
const renderTemplate = (...args) => foundry.applications.handlebars.renderTemplate(...args);

/**
 * Prompt for situational modifiers, then roll a dice pool and post it to chat.
 * @param {object} params
 * @param {Actor} params.actor
 * @param {string} params.label
 * @param {string} params.attributeKey
 * @param {Item} [params.skill]
 * @param {Item} [params.weapon]
 * @param {"perception"|"initiative"} [params.check]  A precalculated check, for perception/initiative bonuses
 * @param {boolean} [params.skipDialog]  Roll with defaults (e.g. shift-click)
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollPool({ actor, label, attributeKey, skill = null, weapon = null, check = null, skipDialog = false,
  difficulty = null, details = null, conditions = null }) {
  const sys = actor.system;
  let skillDice = skill?.system.dice ?? 0;
  const maxPool = sys.maxPool.value;
  const weaponType = weapon?.system.weaponType ?? null;
  let skillName = skill?.name ?? weapon?.system.skill ?? null;
  const skillChoices = (!skill && !weapon && !check) ? actor.itemTypes.skill.sort((a, b) => a.name.localeCompare(b.name)) : null;

  const modes = weapon ? (weaponType === "ranged" ? ["ranged"]
    : (weapon.system.hasTrait("thrown") ? ["melee", "thrown"] : ["melee"])) : [null];
  const attackTypeFor = mode => (mode === "thrown" ? "ranged" : mode);

  const bonusesFor = (mode, attribute = attributeKey, skillItem = skill) => {
    const bonuses = actor.getPoolBonuses({
      skill: skillItem?.name ?? skillName, attribute, attackType: attackTypeFor(mode),
      check, unarmed: !!weapon?.unarmed
    });
    if (weapon) bonuses.push(...weaponBonuses(actor, weapon, skillItem?.system.dice ?? 0, attribute));
    return bonuses;
  };

  let input = {
    attackMode: modes[0], attributeKey, situational: 0, luck: 0, exchanged: 0,
    enabled: new Set(bonusesFor(modes[0]).flatMap((b, i) => (b.optional ? [] : [i])))
  };
  if (!skipDialog) {
    input = await promptPool({
      actor, label, weapon, attributeKey, skill, skillName, skillDice, maxPool, modes, bonusesFor, skillChoices
    });
    if (!input) return null;
    if (input.skill) {
      skill = input.skill;
      skillDice = skill.system.dice;
      skillName = skill.name;
    }
  }
  attributeKey = input.attributeKey;
  const attributeDice = sys.attributes[attributeKey]?.dice ?? 0;

  const bonuses = bonusesFor(input.attackMode, attributeKey, skill).filter((b, i) => input.enabled.has(i));
  const luck = sys.luckBlocked ? 0 : Math.min(input.luck, sys.luck.value);
  const beforeExchange = composePool({ attributeDice, skillDice, maxPool, bonuses, situational: input.situational, luck });
  let exchanged = 0;
  if (weapon) {
    const limit = maxExchange({ poolBeforeExchange: beforeExchange.total });
    exchanged = Math.max(0, Math.min(input.exchanged, limit));
  }
  const pool = composePool({ attributeDice, skillDice, maxPool, bonuses, situational: input.situational, luck, exchanged });

  const roll = await new Roll(`${pool.total}d6`).evaluate();
  if (luck) await actor.update({ "system.luck.value": sys.luck.value - luck });

  let attack = null;
  if (weapon) {
    const bonus = weapon.system.noDamageBonus ? { value: 0, source: "skill" }
      : staticDamageBonus({ weaponType, skillDice, strDice: sys.attributes.str.dice });
    const target = game.user.targets.first()?.actor ?? null;
    const defenseKey = weapon.system.defense ?? (attackTypeFor(input.attackMode) === "ranged" ? "ranged" : "melee");
    const defense = target?.system.defense?.[defenseKey]?.value ?? target?.system.defenses?.[defenseKey];
    const dice = roll.dice[0]?.results.map(r => r.result) ?? [];
    const needed = Math.max(Number.isFinite(defense) ? defense : 0, difficulty ?? 0) || null;
    let hit = target && needed ? roll.total >= needed : null;
    const crit = detectCritical(dice, hit);
    if (crit.automaticHit) hit = true;
    const damageTypes = [...new Set(weapon.system.damage.flatMap(d => d.types ?? []))];
    attack = {
      weaponType,
      modeLabel: `WOIN.AttackMode.${input.attackMode}`,
      damageLabel: weapon.system.damageLabel,
      traitsLabel: weapon.system.traitsLabel,
      staticBonus: bonus.value,
      staticSource: bonus.source === "str" ? game.i18n.localize("WOIN.AttributeAbbr.str") : (skillName ?? ""),
      exchanged,
      exchangeClamped: exchanged < input.exchanged,
      target: target ? { name: target.name, defense: needed, defenseLabel: `WOIN.Defense.${defenseKey}`, hit } : null,
      automaticHit: crit.automaticHit,
      critical: crit.critical ? await prepareCritical(damageTypes, target) : null,
      criticalIfHit: crit.critical && !target
    };
    attack.targetUuid = target?.uuid ?? null;
  }

  const context = {
    label,
    actor,
    attribute: { key: attributeKey, label: WOIN.attributeAbbreviations[attributeKey], dice: attributeDice },
    skill: skill ? { name: skill.name, dice: skillDice } : (weapon ? { name: skillName || "—", dice: 0, untrained: true } : null),
    pool,
    maxPool,
    bonuses: bonuses.map(b => ({ ...b, diceLabel: signedDice(b.dice) })),
    situational: input.situational,
    luck,
    dice: roll.dice[0]?.results.map(r => r.result) ?? [],
    total: roll.total,
    attack,
    check: (!attack?.target && difficulty) ? { difficulty, success: roll.total >= difficulty } : null,
    details,
    conditions
  };
  const content = await renderTemplate("systems/woin/templates/chat/pool-card.hbs", context);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    rolls: [roll],
    sound: CONFIG.sounds.dice,
    flags: {
      woin: {
        type: weapon ? "attack" : "check",
        actorUuid: actor.uuid,
        weaponUuid: weapon?.uuid ?? null,
        weaponName: weapon?.name ?? null,
        targetUuid: attack?.targetUuid ?? game.user.targets.first()?.actor?.uuid ?? null,
        damage: attack ? {
          profiles: weapon.system.damage.map(d => ({ label: d.label, formula: d.formula, types: d.types ?? [] })),
          exchanged,
          staticBonus: attack.staticBonus,
          traits: damageTraits(weapon),
          // Situational extra damage from exploits and gear, chosen when rolling damage.
          modifiers: actor.getDamageBonuses({
            skill: skillName, attribute: attributeKey,
            attackType: attackTypeFor(input.attackMode), unarmed: !!weapon.unarmed
          })
        } : null
      }
    }
  });
}

/**
 * Attack dice from the weapon itself: quality dice, attribute requirement penalties (Agile, Heavy, Huge),
 * and situational trait bonuses the player can opt into (Close-quarters, Sacrificial, Seeker, Sidearm).
 * @returns {{label: string, dice: number, kind: string, optional?: boolean}[]}
 */
function weaponBonuses(actor, weapon, skillDice, attribute) {
  const bonuses = [];
  const printed = weapon.system.fixedDice ?? null;
  if (printed !== null) {
    const base = composePool({
      attributeDice: actor.system.attributes[attribute]?.dice ?? 0, skillDice,
      maxPool: actor.system.maxPool.value
    }).capped;
    if (printed !== base) bonuses.push({ label: game.i18n.localize("WOIN.Roll.Statblock"), dice: printed - base, kind: "statblock" });
  }
  const quality = Math.min(weapon.system.qualityDice, skillDice);
  if (weapon.system.qualityDice > 0) {
    bonuses.push({
      label: game.i18n.format(quality < weapon.system.qualityDice ? "WOIN.Roll.QualityLimited" : "WOIN.Roll.Quality",
        { name: weapon.name, dice: weapon.system.qualityDice }),
      dice: quality, kind: "equipment"
    });
  }

  const requirements = {};
  for (const t of weapon.system.traits) {
    const def = WOIN.weaponTraits[t.key];
    if (!def?.requires) continue;
    const current = requirements[def.attackAttribute];
    if (!current || (def.requires > current.requires)) requirements[def.attackAttribute] = def;
  }
  for (const [attr, def] of Object.entries(requirements)) {
    const score = actor.system.attributes[attr]?.value ?? 0;
    if (score >= def.requires) continue;
    bonuses.push({
      label: game.i18n.format("WOIN.Roll.TraitRequirement", {
        trait: game.i18n.localize(def.label), attribute: game.i18n.localize(WOIN.attributeAbbreviations[attr]),
        score: def.requires
      }),
      dice: -1,
      kind: "penalty"
    });
  }

  for (const t of weapon.system.traits) {
    const def = WOIN.weaponTraits[t.key];
    if (def?.attackBonus) bonuses.push({ label: game.i18n.localize(def.label), dice: def.attackBonus, kind: "trait", optional: true });
  }
  return bonuses;
}

function damageTraits(weapon) {
  return weapon.system.traits.flatMap(t => {
    const def = WOIN.weaponTraits[t.key];
    if (def?.damageBonus) return [{ key: t.key, label: def.label, dice: def.damageBonus }];
    if (def?.doubleDamage) return [{ key: t.key, label: def.label, double: true }];
    return [];
  });
}

function signedDice(dice) {
  return `${dice >= 0 ? "+" : ""}${dice}d6`;
}

/**
 * Show the dice pool dialog.
 * @returns {Promise<{attackMode: string|null, situational: number, luck: number, exchanged: number, enabled: Set<number>}|null>}
 */
async function promptPool({ actor, label, weapon, attributeKey, skill, skillName, skillDice, maxPool, modes, bonusesFor,
  skillChoices = null }) {
  const diceFor = key => actor.system.attributes[key]?.dice ?? 0;
  const attributeDice = diceFor(attributeKey);
  const content = await renderTemplate("systems/woin/templates/dialog/pool-dialog.hbs", {
    attributeKey,
    attributeOptions: Object.entries(WOIN.attributes).map(([key, label]) => ({
      key, label: `${game.i18n.localize(WOIN.attributeAbbreviations[key])} (${diceFor(key)}d6)`, selected: key === attributeKey
    })),
    skillChoices: skillChoices?.map(s => ({ id: s.id, label: `${s.name} (${s.system.dice}d6)` })),
    attributeDice, skillDice, maxPool,
    // Show the skill by name; attacks without the skill show it as untrained.
    skillLabel: skill?.name ?? skillName,
    untrained: !skill && !!skillName,
    base: attributeDice + skillDice,
    capped: (attributeDice + skillDice) > maxPool,
    luckAvailable: actor.system.luckBlocked ? 0 : actor.system.luck.value,
    luckBlocked: actor.system.luckBlocked,
    weapon: !!weapon,
    modes: modes.length > 1 ? modes.map(m => ({ value: m, label: `WOIN.AttackMode.${m}` })) : null
  });

  return DialogV2.wait({
    window: { title: game.i18n.format("WOIN.Roll.DialogTitle", { label }) },
    position: { width: 420 },
    classes: ["woin", "woin-pool-dialog"],
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form") ?? dialog.element;
      const preview = form.querySelector("[data-pool-preview]");
      const list = form.querySelector("[data-bonus-list]");
      const currentMode = () => form.querySelector('[name="attackMode"]')?.value ?? modes[0];
      const currentAttribute = () => form.querySelector('[name="attributeKey"]')?.value ?? attributeKey;
      const currentSkill = () => {
        const id = form.querySelector('[name="skillId"]')?.value;
        return id ? actor.items.get(id) : (skillChoices ? null : skill);
      };
      const currentSkillDice = () => (skillChoices ? (currentSkill()?.system.dice ?? 0) : skillDice);
      const summary = form.querySelector("[data-pool-summary]");
      const renderBonuses = () => {
        const bonuses = bonusesFor(currentMode(), currentAttribute(), currentSkill());
        list.replaceChildren(...bonuses.map((b, i) => {
          const label = document.createElement("label");
          label.classList.add("checkbox", `bonus-${b.kind}`);
          const box = document.createElement("input");
          box.type = "checkbox";
          box.name = `bonus-${i}`;
          box.checked = !b.optional;
          label.append(box, `${b.label} (${signedDice(b.dice)})`);
          return label;
        }));
        list.closest(".form-group")?.classList.toggle("hidden", !bonuses.length);
      };
      const update = () => {
        const attributeDice = diceFor(currentAttribute());
        const skillDice = currentSkillDice();
        if (summary) {
          const base = attributeDice + skillDice;
          summary.textContent = game.i18n.format(base > maxPool ? "WOIN.Roll.SummaryCapped" : "WOIN.Roll.Summary",
            { attribute: attributeDice, skill: skillDice, base, max: maxPool });
        }
        const bonuses = bonusesFor(currentMode(), currentAttribute(), currentSkill()).filter((b, i) => form.querySelector(`[name="bonus-${i}"]`)?.checked);
        const situational = Number(form.querySelector('[name="situational"]')?.value) || 0;
        const luck = Number(form.querySelector('[name="luck"]')?.value) || 0;
        const before = composePool({ attributeDice, skillDice, maxPool, bonuses, situational, luck });
        const exchangeInput = form.querySelector('[name="exchanged"]');
        let exchanged = 0;
        if (exchangeInput) {
          const max = maxExchange({ poolBeforeExchange: before.total });
          exchangeInput.max = max;
          exchanged = Math.min(Number(exchangeInput.value) || 0, max);
        }
        const after = composePool({ attributeDice, skillDice, maxPool, bonuses, situational, luck, exchanged });
        if (preview) preview.textContent = exchanged
          ? game.i18n.format("WOIN.Roll.PreviewExchange", { pool: after.total, damage: exchanged })
          : game.i18n.format("WOIN.Roll.Preview", { pool: after.total });
      };
      form.querySelector('[name="attackMode"]')?.addEventListener("change", renderBonuses);
      form.querySelector('[name="attributeKey"]')?.addEventListener("change", renderBonuses);
      form.querySelector('[name="skillId"]')?.addEventListener("change", renderBonuses);
      form.addEventListener("input", update);
      form.addEventListener("change", update);
      renderBonuses();
      update();
    },
    buttons: [{
      action: "roll",
      label: "WOIN.Roll.Roll",
      icon: "fa-solid fa-dice",
      default: true,
      callback: (event, button) => {
        const data = new foundry.applications.ux.FormDataExtended(button.form).object;
        const enabled = new Set();
        for (const [k, v] of Object.entries(data)) {
          if (k.startsWith("bonus-") && v) enabled.add(Number(k.slice(6)));
        }
        return {
          attackMode: data.attackMode ?? modes[0],
          attributeKey: data.attributeKey || attributeKey,
          skill: data.skillId ? actor.items.get(data.skillId) ?? null : null,
          situational: Number(data.situational) || 0,
          luck: Math.max(0, Number(data.luck) || 0),
          exchanged: Math.max(0, Number(data.exchanged) || 0),
          enabled
        };
      }
    }]
  });
}

/**
 * Roll damage from an attack chat card. If the weapon has several damage profiles or situational damage traits,
 * the player chooses first.
 * @param {ChatMessage} message
 * @param {object} [options]
 * @param {boolean} [options.skipDialog]  Use the first profile with no situational options
 */
export async function rollDamageFromMessage(message, { skipDialog = false } = {}) {
  const data = message.getFlag("woin", "damage");
  if (!data) return null;
  const profiles = (data.profiles ?? [{ label: "", formula: data.formula }])
    .map(p => ({ ...p, types: p.types ?? (p.type ? [p.type] : []) }));
  const traits = data.traits ?? [];
  const modifiers = data.modifiers ?? [];

  let choice = { profile: 0, traits: new Set(), modifiers: new Set(modifiers.flatMap((m, i) => (m.always ? [i] : []))) };
  if (!skipDialog && ((profiles.length > 1) || traits.length || modifiers.length)) {
    choice = await promptDamage(profiles, traits, modifiers);
    if (!choice) return null;
  }
  const profile = profiles[choice.profile] ?? profiles[0];
  const chosenTraits = traits.filter(t => choice.traits.has(t.key));
  const chosenModifiers = modifiers.filter((m, i) => choice.modifiers.has(i));

  const parts = [profile.formula || "0"];
  if (data.exchanged) parts.push(`${data.exchanged}d6`);
  for (const t of chosenTraits) if (t.dice) parts.push(`${t.dice}d6`);
  for (const m of chosenModifiers) {
    if (m.dice) parts.push(`${m.dice}d6`);
    if (m.flat) parts.push(String(m.flat));
  }
  if (data.staticBonus) parts.push(String(data.staticBonus));
  let formula = parts.join(" + ");
  const doubled = chosenTraits.some(t => t.double);
  if (doubled) formula = `(${formula}) * 2`;

  const actor = await fromUuid(message.getFlag("woin", "actorUuid"));
  return postDamage({
    actor, formula,
    title: message.getFlag("woin", "weaponName") ?? "",
    profileLabel: profile.label,
    damageTypes: profile.types,
    traits: [...chosenTraits.map(t => t.label), ...chosenModifiers.map(m => `${m.label} (${signedDamage(m)})`)],
    doubled
  });
}

/**
 * Roll damage and post a card with buttons to apply it to the selected tokens.
 * @param {object} params
 * @param {Actor} [params.actor]      Speaker
 * @param {string} params.formula
 * @param {string} [params.title]
 * @param {string} [params.profileLabel]
 * @param {string} [params.damageType]  A key of WOIN.damageTypes
 * @param {string[]} [params.traits]
 * @param {boolean} [params.doubled]
 */
export async function postDamage({ actor, formula, title = "", profileLabel = "", damageType = "", damageTypes = null, traits = [],
  doubled = false }) {
  const types = damageTypes ?? (damageType ? [damageType] : []);
  const roll = await new Roll(formula).evaluate();
  const content = await renderTemplate("systems/woin/templates/chat/damage-card.hbs", {
    weapon: title,
    profileLabel,
    formula: roll.formula,
    total: roll.total,
    sixes: roll.dice.filter(d => d.faces === 6).flatMap(d => d.results).filter(r => r.active && (r.result === 6)).length,
    damageType: types.map(t => game.i18n.localize(WOIN.damageTypes[t] ?? t)).join("/"),
    damageTypes: types.join(","),
    traits,
    doubled,
    tooltip: await roll.getTooltip()
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    rolls: [roll],
    sound: CONFIG.sounds.dice
  });
}

/**
 * Apply damage to the controlled tokens (or, failing that, the targeted ones).
 * - Immune to every damage type of the attack: no damage.
 * - Vulnerable to one of its types: the vulnerability's dice are rolled and added (the largest applies).
 * - Then reduced by the best SOAK against its types unless ignored; each 6 rolled still does 1 damage.
 * @param {number} amount
 * @param {object} [options]
 * @param {boolean} [options.ignoreSoak]
 * @param {string[]} [options.types]  Damage type keys
 * @param {number} [options.sixes]    Sixes rolled on the damage dice
 */
export async function applyDamageToTokens(amount, { ignoreSoak = false, types = [], sixes = 0 } = {}) {
  let tokens = canvas.tokens?.controlled ?? [];
  if (!tokens.length) tokens = Array.from(game.user.targets);
  const actors = [...new Set(tokens.map(t => t.actor).filter(a => a))];
  if (!actors.length) {
    ui.notifications.warn(game.i18n.localize("WOIN.Damage.NoTokens"));
    return;
  }
  for (const actor of actors) {
    if (!actor.isOwner) {
      ui.notifications.warn(game.i18n.format("WOIN.Damage.NoPermission", { name: actor.name }));
      continue;
    }
    const immune = actor.system.immune?.damage ?? new Set();
    if (types.length && types.every(t => immune.has(t))) {
      ui.notifications.info(game.i18n.format("WOIN.Damage.Immune", { name: actor.name }));
      continue;
    }
    let total = amount;
    let extra = "";
    const vuln = Math.max(0, ...types.filter(t => !immune.has(t)).map(t => actor.system.vulnerable?.[t]?.dice ?? 0));
    if (vuln) {
      const roll = await new Roll(`${vuln}d6`).evaluate();
      total += roll.total;
      extra = game.i18n.format("WOIN.Damage.Vulnerable", { dice: vuln, total: roll.total });
      await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `${actor.name}: ${extra}` });
    }
    const soak = ignoreSoak ? 0 : (actor.system.soakAgainst?.(types.filter(t => !immune.has(t))).value ?? 0);
    const taken = soak ? damageAfterSoak(total, soak, sixes) : Math.max(0, total);
    await actor.update({ "system.health.value": actor.system.health.value - taken });
    ui.notifications.info(game.i18n.format("WOIN.Damage.Applied", { name: actor.name, amount: taken, soak }) + (extra ? ` ${extra}` : ""));
  }
}

function signedDamage(m) {
  return [m.dice ? `+${m.dice}d6` : "", m.flat ? `${m.flat > 0 ? "+" : "−"}${Math.abs(m.flat)}` : ""].filterJoin(" ");
}

/**
 * Ask which damage profile to roll and which situational traits and modifiers apply.
 * @returns {Promise<{profile: number, traits: Set<string>, modifiers: Set<number>}|null>}
 */
async function promptDamage(profiles, traits, modifiers) {
  const content = await renderTemplate("systems/woin/templates/dialog/damage-dialog.hbs", {
    profiles: profiles.map((p, i) => ({
      index: i, checked: i === 0, formula: p.formula,
      label: p.label || game.i18n.format("WOIN.Damage.ProfileN", { n: i + 1 }),
      type: p.types.map(t => game.i18n.localize(WOIN.damageTypes[t] ?? t)).join("/")
    })),
    traits: traits.map(t => ({ ...t, hint: t.double ? "WOIN.Damage.DoubleHint" : null })),
    modifiers: modifiers.map((m, i) => ({ index: i, label: m.label, text: signedDamage(m), always: m.always }))
  });
  return DialogV2.wait({
    window: { title: game.i18n.localize("WOIN.Damage.DialogTitle") },
    position: { width: 360 },
    classes: ["woin", "woin-damage-dialog"],
    content,
    rejectClose: false,
    buttons: [{
      action: "roll",
      label: "WOIN.Roll.Damage",
      icon: "fa-solid fa-burst",
      default: true,
      callback: (event, button) => {
        const data = new foundry.applications.ux.FormDataExtended(button.form).object;
        const checked = prefix => Object.entries(data).flatMap(([k, v]) => (k.startsWith(prefix) && v ? [k.slice(prefix.length)] : []));
        return {
          profile: Number(data.profile) || 0,
          traits: new Set(checked("trait-")),
          modifiers: new Set(checked("modifier-").map(Number))
        };
      }
    }]
  });
}

export function registerChatHooks() {
  registerChatAction("woin-damage", (message, target, event) => rollDamageFromMessage(message, { skipDialog: event.shiftKey }));
  registerChatAction("woin-apply-damage", (message, target) => applyDamageToTokens(Number(target.dataset.total) || 0, {
    ignoreSoak: target.dataset.ignoreSoak === "true",
    sixes: Number(target.dataset.sixes) || 0,
    types: (target.dataset.types ?? "").split(",").filter(t => t)
  }));
  registerChatAction("woin-condition-damage", async (message, target) => {
    const actor = await fromUuid(target.dataset.owner);
    return postDamage({ actor, formula: target.dataset.formula, title: target.dataset.label, damageType: target.dataset.type });
  });
}
