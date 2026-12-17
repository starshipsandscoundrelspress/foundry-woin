import { WOIN } from "./config.mjs";
import { countdownRemovals } from "./dice-pool.mjs";
import { registerChatAction } from "./chat-actions.mjs";

const { DialogV2 } = foundry.applications.api;
const renderTemplate = (...args) => foundry.applications.handlebars.renderTemplate(...args);

class ActorStore {
  constructor(actor) {
    this.actor = actor;
  }

  get canEdit() {
    return this.actor.isOwner;
  }

  get list() {
    return this.actor.system.toObject().countdowns;
  }

  async save(list) {
    return this.actor.update({ "system.countdowns": list });
  }

  get speaker() {
    return ChatMessage.getSpeaker({ actor: this.actor });
  }

  get ref() {
    return this.actor.uuid;
  }
}

class WorldStore {
  get canEdit() {
    return game.user.isGM;
  }

  get list() {
    return foundry.utils.deepClone(game.settings.get("woin", "countdowns") ?? []);
  }

  async save(list) {
    return game.settings.set("woin", "countdowns", list);
  }

  get speaker() {
    return ChatMessage.getSpeaker({ alias: game.i18n.localize("WOIN.Countdown.Title") });
  }

  get ref() {
    return "world";
  }
}

/**
 * @param {Actor|string} [owner]  An actor, an actor UUID, or "world"
 */
export async function getStore(owner) {
  if (!owner || (owner === "world")) return new WorldStore();
  const actor = typeof owner === "string" ? await fromUuid(owner) : owner;
  return actor ? new ActorStore(actor) : null;
}

export function newCountdown(data = {}) {
  return foundry.utils.mergeObject({
    id: foundry.utils.randomID(), label: "", kind: "custom", dice: 1, initial: 1, speed: "slow",
    stabilized: false, rollOnTurn: true, stages: []
  }, data);
}

async function modify(store, id, fn) {
  if (!store?.canEdit) {
    ui.notifications.warn(game.i18n.localize("WOIN.Countdown.NoPermission"));
    return null;
  }
  const list = store.list;
  const countdown = list.find(c => c.id === id);
  if (!countdown) return null;
  const result = await fn(countdown, list);
  await store.save(list);
  return result;
}

/**
 * Roll a countdown and post the result.
 * @param {ActorStore|WorldStore} store
 * @param {string} id
 */
export async function rollCountdown(store, id) {
  let card;
  let expiredDying = false;
  await modify(store, id, async countdown => {
    if (countdown.stabilized || (countdown.dice <= 0)) return;
    const min = WOIN.countdownSpeeds[countdown.speed]?.min ?? 6;
    const roll = await new Roll(`${countdown.dice}d6`).evaluate();
    const results = roll.dice[0]?.results.map(r => r.result) ?? [];
    const removed = countdownRemovals(results, min);
    const before = countdown.dice;
    countdown.dice = Math.max(0, before - removed);
    const stages = countdown.stages.filter(s => (s.at < before) && (s.at >= countdown.dice) && (s.at > 0));
    const expired = countdown.dice === 0;
    expiredDying = expired && (countdown.kind === "dying");
    card = {
      roll, context: {
        label: countdownLabel(countdown), dice: results.map(r => ({ value: r, removed: r >= min })),
        removed, remaining: countdown.dice, stages, expired, dying: countdown.kind === "dying",
        speed: WOIN.countdownSpeeds[countdown.speed]?.label
      }
    };
  });
  if (!card) return null;
  if (expiredDying && store.actor) await store.actor.toggleStatusEffect("dead", { active: true, overlay: true });
  const content = await renderTemplate("systems/woin/templates/chat/countdown-card.hbs", card.context);
  return ChatMessage.create({ speaker: store.speaker, content, rolls: [card.roll], sound: CONFIG.sounds.dice });
}

/**
 * Add (replenish) or remove dice.
 * @param {ActorStore|WorldStore} store
 * @param {string} id
 * @param {number} delta
 */
export async function adjustCountdown(store, id, delta) {
  return modify(store, id, countdown => {
    countdown.dice = Math.max(0, countdown.dice + delta);
  });
}

export async function toggleStabilized(store, id) {
  return modify(store, id, countdown => {
    countdown.stabilized = !countdown.stabilized;
  });
}

export async function deleteCountdown(store, id) {
  if (!store?.canEdit) return null;
  return store.save(store.list.filter(c => c.id !== id));
}

/**
 * Create or edit a countdown through a dialog.
 * @param {ActorStore|WorldStore} store
 * @param {string} [id]  Omit to create a new countdown
 */
export async function editCountdown(store, id) {
  if (!store?.canEdit) return null;
  const existing = id ? store.list.find(c => c.id === id) : null;
  const countdown = existing ?? newCountdown({ label: game.i18n.localize("WOIN.Countdown.New") });
  const content = await renderTemplate("systems/woin/templates/dialog/countdown-dialog.hbs", {
    countdown,
    speeds: Object.fromEntries(Object.entries(WOIN.countdownSpeeds).map(([k, v]) => [k, v.label])),
    stagesText: countdown.stages.map(s => `${s.at}: ${s.label}`).join("\n"),
    isNew: !existing
  });
  const data = await DialogV2.prompt({
    window: { title: game.i18n.localize(existing ? "WOIN.Countdown.Edit" : "WOIN.Countdown.Create") },
    position: { width: 400 },
    classes: ["woin", "woin-countdown-dialog"],
    content,
    rejectClose: false,
    ok: {
      label: "WOIN.Countdown.Save",
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    }
  });
  if (!data) return null;
  const stages = String(data.stages ?? "").split("\n").map(line => {
    const m = line.match(/^\s*(\d+)\s*[:=-]\s*(.+)$/);
    return m ? { at: Number(m[1]), label: m[2].trim() } : null;
  }).filter(s => s);
  const dice = Math.max(0, Number(data.dice) || 0);
  const update = { label: data.label, speed: data.speed, rollOnTurn: !!data.rollOnTurn, stages, dice };
  const list = store.list;
  if (existing) Object.assign(list.find(c => c.id === id), update);
  else list.push(newCountdown({ ...update, initial: dice }));
  return store.save(list);
}

export function countdownLabel(countdown) {
  if (countdown.kind === "dying") return game.i18n.localize("WOIN.Countdown.Dying");
  return countdown.label || game.i18n.localize("WOIN.Countdown.Untitled");
}

/**
 * Form the dying countdown (END dice pool) when a creature reaches 0 HEALTH, or from extreme Bleeding.
 * If the creature already has one from earlier today it resumes from where it was stabilized: the pool only resets
 * after a full night's rest.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.conscious]  Bleeding out while still conscious
 */
export async function startDying(actor, { conscious = false } = {}) {
  const list = actor.system.toObject().countdowns;
  const dying = list.find(c => c.kind === "dying");
  if (dying) dying.stabilized = false;
  else {
    const dice = actor.system.attributes.end.dice;
    list.push(newCountdown({ kind: "dying", dice, initial: dice, conscious }));
  }
  await actor.update({ "system.countdowns": list });
  if (!conscious) await actor.toggleStatusEffect("unconscious", { active: true, overlay: false });
  const content = await renderTemplate("systems/woin/templates/chat/dying-card.hbs", {
    name: actor.name, dice: (dying ?? list.at(-1)).dice, resumed: !!dying, conscious
  });
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content });
}

export async function damageWhileDying(actor) {
  const list = actor.system.toObject().countdowns;
  const dying = list.find(c => c.kind === "dying");
  if (!dying || (dying.dice <= 0)) return;
  dying.stabilized = false;
  dying.dice = Math.max(0, dying.dice - 1);
  await actor.update({ "system.countdowns": list });
  if (dying.dice === 0) await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  const content = await renderTemplate("systems/woin/templates/chat/dying-card.hbs", {
    name: actor.name, dice: dying.dice, damaged: true, dead: dying.dice === 0
  });
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content });
}

export async function recoverFromDying(actor) {
  const list = actor.system.toObject().countdowns;
  const dying = list.find(c => c.kind === "dying");
  if (dying && !dying.conscious) dying.stabilized = true;
  await actor.update({ "system.countdowns": list });
  await actor.toggleStatusEffect("unconscious", { active: false });
}

export function clearDying(actor) {
  const list = actor.system.toObject().countdowns.filter(c => c.kind !== "dying");
  return actor.update({ "system.countdowns": list });
}

export function registerCountdownHooks() {
  registerChatAction("woin-countdown", async (message, target) => {
    const store = await getStore(target.dataset.owner);
    if (store) return rollCountdown(store, target.dataset.countdownId);
  });

  Hooks.on("updateActor", (actor, changes) => {
    if (foundry.utils.hasProperty(changes, "system.countdowns")) CountdownTracker.refresh();
  });
}

export class CountdownTracker extends foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2) {

  static DEFAULT_OPTIONS = {
    id: "woin-countdowns",
    classes: ["woin", "woin-countdown-tracker"],
    window: { title: "WOIN.Countdown.Title", icon: "fa-solid fa-hourglass-half", resizable: true },
    position: { width: 420, height: 480 },
    actions: {
      create: CountdownTracker.#onAction,
      roll: CountdownTracker.#onAction,
      edit: CountdownTracker.#onAction,
      remove: CountdownTracker.#onAction,
      add: CountdownTracker.#onAction,
      subtract: CountdownTracker.#onAction,
      stabilize: CountdownTracker.#onAction
    }
  };

  static PARTS = {
    list: { template: "systems/woin/templates/apps/countdown-tracker.hbs", scrollable: [""] }
  };

  static refresh() {
    const app = foundry.applications.instances.get("woin-countdowns");
    if (app?.rendered) app.render();
  }

  static open() {
    const app = foundry.applications.instances.get("woin-countdowns") ?? new CountdownTracker();
    return app.render({ force: true });
  }

  /** @override */
  async _prepareContext(options) {
    const decorate = (c, owner) => ({
      ...c, owner, label: countdownLabel(c),
      speedLabel: WOIN.countdownSpeeds[c.speed]?.label,
      expired: c.dice <= 0
    });
    const world = (game.settings.get("woin", "countdowns") ?? []).map(c => decorate(c, "world"));
    const actors = game.user.isGM ? game.actors.filter(a => a.system.countdowns?.length).map(a => ({
      name: a.name, img: a.img,
      countdowns: a.system.countdowns.map(c => decorate(c, a.uuid))
    })) : [];
    return { world, actors, isGM: game.user.isGM };
  }

  static async #onAction(event, target) {
    const action = target.dataset.action;
    const row = target.closest("[data-countdown-id]");
    const store = await getStore(row?.dataset.owner ?? target.dataset.owner ?? "world");
    const id = row?.dataset.countdownId;
    switch (action) {
      case "create": return editCountdown(store);
      case "roll": return rollCountdown(store, id);
      case "edit": return editCountdown(store, id);
      case "remove": return deleteCountdown(store, id);
      case "add": return adjustCountdown(store, id, 1);
      case "subtract": return adjustCountdown(store, id, -1);
      case "stabilize": return toggleStabilized(store, id);
    }
  }
}

export function registerCountdownControls() {
  Hooks.on("getSceneControlButtons", controls => {
    const tokens = controls.tokens ?? controls.token;
    if (!tokens?.tools) return;
    tokens.tools.woinCountdowns = {
      name: "woinCountdowns",
      title: "WOIN.Countdown.Title",
      icon: "fa-solid fa-hourglass-half",
      button: true,
      order: Object.keys(tokens.tools).length,
      onChange: () => CountdownTracker.open()
    };
  });
}
