import { WOIN } from "./config.mjs";

const renderTemplate = (...args) => foundry.applications.handlebars.renderTemplate(...args);

const TOTAL_BLINDNESS = "woinBlindTotal";

const STAGES = ["initial", "severe", "extreme"];

const KEEP_CORE = ["dead", "unconscious", "invisible"];

export function registerConditions() {
  const kept = CONFIG.statusEffects.filter(s => KEEP_CORE.includes(s.id));
  CONFIG.statusEffects.length = 0;
  for (const s of kept) CONFIG.statusEffects.push(s);
  for (const [key, config] of Object.entries(WOIN.conditions)) {
    CONFIG.statusEffects.push({
      id: key,
      name: `WOIN.Condition.${key}.name`,
      img: config.img,
      flags: { woin: { condition: key, stage: 1 } }
    });
  }
  CONFIG.specialStatusEffects.BLIND = TOTAL_BLINDNESS;

  Hooks.on("preCreateActiveEffect", (effect, data) => {
    const key = effect.getFlag("woin", "condition");
    if (key in WOIN.conditions) effect.updateSource(conditionEffectData(key, effect.getFlag("woin", "stage") || 1));
  });
}

/**
 * Name, description and statuses for a condition at a stage.
 * @param {string} key
 * @param {number} stage
 */
export function conditionEffectData(key, stage) {
  const name = game.i18n.localize(`WOIN.Condition.${key}.name`);
  const stageLabel = game.i18n.localize(`WOIN.ConditionStage.${stage}`);
  const text = STAGES.slice(0, stage).map((s, i) => {
    const line = game.i18n.localize(`WOIN.Condition.${key}.${s}`);
    return `<li${i === stage - 1 ? ' class="current"' : ""}><strong>${game.i18n.localize(`WOIN.ConditionStage.${i + 1}`)}:</strong> ${line}</li>`;
  }).join("");
  const statuses = [key];
  if ((key === "blind") && (stage >= 2)) statuses.push(TOTAL_BLINDNESS);
  return {
    name: `${name} (${stageLabel})`,
    description: `<p><em>${game.i18n.localize(`WOIN.Condition.${key}.description`)}</em></p><ul>${text}</ul>`,
    statuses,
    "flags.woin.stage": stage
  };
}

/** @returns {ActiveEffect|undefined} */
export function getConditionEffect(actor, key) {
  return actor.effects.find(e => e.getFlag("woin", "condition") === key);
}

/**
 * Apply a condition, or worsen it by one stage if the actor already has it (initial → severe → extreme).
 * @param {Actor} actor
 * @param {string} key
 */
export async function inflictCondition(actor, key) {
  if (actor.system.immune?.conditions?.has(key)) {
    ui.notifications.info(game.i18n.format("WOIN.Condition.Immune", {
      name: actor.name,
      condition: game.i18n.localize(`WOIN.Condition.${key}.name`)
    }));
    return false;
  }
  const existing = getConditionEffect(actor, key);
  const stage = Math.min(3, (existing ? Number(existing.getFlag("woin", "stage")) || 1 : 0) + 1);
  return setConditionStage(actor, key, stage);
}

/**
 * Set a condition to a stage (1–3), or remove it with stage 0.
 * @param {Actor} actor
 * @param {string} key
 * @param {number} stage
 */
export async function setConditionStage(actor, key, stage) {
  const existing = getConditionEffect(actor, key);
  if (stage <= 0) return existing?.delete();
  stage = Math.min(3, stage);
  const data = conditionEffectData(key, stage);
  if (existing) await existing.update(data);
  else {
    await actor.createEmbeddedDocuments("ActiveEffect", [foundry.utils.mergeObject({
      img: WOIN.conditions[key].img,
      flags: { woin: { condition: key, stage, persistent: false } }
    }, foundry.utils.expandObject(data))]);
  }
  await applyStageConsequences(actor, key, stage);
}

async function applyStageConsequences(actor, key, stage) {
  if ((key === "bleeding") && (stage >= 3)) await game.woin.countdowns.startDying(actor, { conscious: true });
  if ((key === "poisoned") && (stage >= 3) && !getConditionEffect(actor, "sick")) await setConditionStage(actor, "sick", 1);
}

export function canBePersistent(key, stage) {
  const config = WOIN.conditions[key];
  if (config?.nonPersistent) return false;
  return !config?.nonPersistentStages?.includes(stage);
}

/**
 * Attempt to shake off a condition: 1d6, removed on a 5 or 6 (Disarmed from severe needs a 6). Removing a severe
 * or extreme condition removes it entirely. Persistent conditions can't be shaken off.
 * @param {Actor} actor
 * @param {string} key
 */
export async function shakeOffCondition(actor, key) {
  const effect = getConditionEffect(actor, key);
  if (!effect) return null;
  const stage = Number(effect.getFlag("woin", "stage")) || 1;
  if (effect.getFlag("woin", "persistent")) {
    ui.notifications.warn(game.i18n.format("WOIN.Condition.CannotShake", { name: effect.name }));
    return null;
  }
  const target = WOIN.conditions[key].shakeOff?.[stage - 1] ?? 5;
  const roll = await new Roll("1d6").evaluate();
  const success = roll.total >= target;
  if (success) await effect.delete();
  const content = await renderTemplate("systems/woin/templates/chat/condition-card.hbs", {
    name: effect.name, img: effect.img, target, total: roll.total, success
  });
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content, rolls: [roll], sound: CONFIG.sounds.dice });
}

/**
 * Ongoing damage from conditions at the start of a creature's turn.
 * @param {Actor} actor
 * @returns {{key: string, name: string, formula: string, damageType: string|null}[]}
 */
export function ongoingConditionDamage(actor) {
  const out = [];
  for (const [key, stage] of Object.entries(actor.system.conditions ?? {})) {
    const formula = WOIN.conditions[key]?.damage?.[stage - 1];
    if (!formula) continue;
    out.push({
      key, formula,
      name: getConditionEffect(actor, key)?.name ?? key,
      damageType: WOIN.conditions[key].damageType ?? null
    });
  }
  return out;
}

export const CONFUSION_TABLE = ["afraid", "angry", "forgetful", "manic", "staggered", "dazed"];
