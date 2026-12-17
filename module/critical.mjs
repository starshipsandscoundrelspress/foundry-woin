import { WOIN } from "./config.mjs";
import { inflictCondition } from "./conditions.mjs";
import { registerChatAction } from "./chat-actions.mjs";

const renderTemplate = (...args) => foundry.applications.handlebars.renderTemplate(...args);

/**
 * @param {number[]} dice  Attack die results
 * @param {boolean|null} hit  Whether the total beat the target's defense (null when there's no target)
 * @returns {{sixes: number, critical: boolean, automaticHit: boolean}}
 */
export function detectCritical(dice, hit) {
  const sixes = dice.filter(d => d === 6).length;
  if (sixes < 3) return { sixes, critical: false, automaticHit: false };
  if (hit === false) return { sixes, critical: false, automaticHit: true };
  return { sixes, critical: true, automaticHit: false };
}

function conditionLabel(key) {
  const name = game.i18n.localize(`WOIN.Condition.${key}.name`);
  const tableName = WOIN.criticalTableNames[key];
  return tableName ? `${tableName} (${name})` : name;
}

function entryLabel(keys) {
  return keys.map(conditionLabel).join(" + ");
}

function tableChoices(type) {
  const seen = new Map();
  for (let roll = 1; roll <= 6; roll++) {
    const keys = WOIN.criticalEntry(type, roll);
    const id = keys.join(",");
    if (!seen.has(id)) seen.set(id, { keys: id, label: entryLabel(keys) });
  }
  return [...seen.values()];
}

/**
 * Build the critical hit section of an attack card.
 * @param {string[]} damageTypes  The weapon's damage types
 * @param {Actor|null} target
 * @returns {Promise<object>}
 */
export async function prepareCritical(damageTypes, target) {
  const mode = game.settings.get("woin", "criticalMode");
  const immune = target?.system.immune?.damage ?? new Set();
  const types = damageTypes.filter(t => !immune.has(t));
  if (damageTypes.length && !types.length) return { immune: true };
  const tabled = types.filter(t => t in WOIN.criticalTable);
  const critical = {
    mode,
    modeLabel: WOIN.criticalModes[mode],
    groups: tabled.map(t => ({ type: t, label: WOIN.damageTypes[t], choices: tableChoices(t) })),
    others: Object.keys(WOIN.conditions).map(key => ({ keys: key, label: conditionLabel(key) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    rollTypes: [],
    result: null
  };
  if (mode === "random") {
    if (tabled.length === 1) critical.result = await rollCriticalTable(tabled[0]);
    else critical.rollTypes = tabled.map(t => ({ type: t, label: WOIN.damageTypes[t] }));
  }
  return critical;
}

/**
 * Roll on a damage type's critical hit table, preferring the table in the compendium (so GMs can edit it).
 * @param {string} type
 * @returns {Promise<{roll: number, keys: string, label: string, type: string}>}
 */
export async function rollCriticalTable(type) {
  const pack = game.packs.get(WOIN.packs.criticalTables);
  if (pack) {
    const tables = await pack.getDocuments();
    const table = tables.find(t => t.getFlag("woin", "damageType") === type);
    if (table) {
      const { roll, results } = await table.roll();
      const keys = results[0]?.getFlag("woin", "conditions");
      if (keys?.length) return { roll: roll.total, keys: keys.join(","), label: entryLabel(keys), type, typeLabel: WOIN.damageTypes[type] };
    }
  }
  const roll = await new Roll("1d6").evaluate();
  const keys = WOIN.criticalEntry(type, roll.total);
  return { roll: roll.total, keys: keys.join(","), label: entryLabel(keys), type, typeLabel: WOIN.damageTypes[type] };
}

/**
 * Apply the conditions from a critical hit to the attack's target, or to the selected tokens if there was none.
 * Conditions the target is immune to are wasted.
 * @param {string[]} keys
 * @param {string|null} targetUuid
 */
export async function applyCriticalConditions(keys, targetUuid) {
  const target = targetUuid ? await fromUuid(targetUuid) : null;
  const actors = target ? [target] : [...new Set((canvas.tokens?.controlled ?? []).map(t => t.actor).filter(a => a))];
  if (!actors.length) {
    ui.notifications.warn(game.i18n.localize("WOIN.Damage.NoTokens"));
    return;
  }
  for (const actor of actors) {
    if (!actor.isOwner) {
      ui.notifications.warn(game.i18n.format("WOIN.Critical.NoPermission", { name: actor.name }));
      continue;
    }
    for (const key of keys) {
      const applied = await inflictCondition(actor, key);
      if (applied !== false) {
        ui.notifications.info(game.i18n.format("WOIN.Critical.Applied", { name: actor.name, condition: conditionLabel(key) }));
      }
    }
  }
}

export function registerCriticalHooks() {
  registerChatAction("woin-apply-condition", (message, target) => {
    const select = target.closest(".critical")?.querySelector("select");
    const keys = (target.dataset.conditions || select?.value || "").split(",").filter(k => k);
    if (keys.length) return applyCriticalConditions(keys, message.getFlag("woin", "targetUuid"));
  });

  registerChatAction("woin-critical-roll", async (message, target) => {
    const result = await rollCriticalTable(target.dataset.type);
    const content = await renderTemplate("systems/woin/templates/chat/critical-card.hbs", { result });
    return ChatMessage.create({
      speaker: message.speaker, content, sound: CONFIG.sounds.dice,
      flags: { woin: { targetUuid: message.getFlag("woin", "targetUuid") } }
    });
  });
}
