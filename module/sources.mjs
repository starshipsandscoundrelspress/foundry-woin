import { WOIN } from "./config.mjs";

const PRODUCT_LINES = ["old", "new", "now"];

export function registerSettings() {
  for (const key of PRODUCT_LINES) {
    game.settings.register("woin", `enable.${key}`, {
      name: `WOIN.Settings.Enable.${key}.Name`,
      hint: `WOIN.Settings.Enable.${key}.Hint`,
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: () => {
        refreshSourceFilters();
        refreshActorSheets();
      }
    });
  }

  game.settings.register("woin", "currency", {
    name: "WOIN.Settings.Currency.Name",
    hint: "WOIN.Settings.Currency.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: Object.fromEntries(Object.entries(WOIN.currencies).map(([k, v]) => [k, v.label])),
    default: "gold",
    onChange: () => refreshActorSheets()
  });
  for (const key of ["currencyName", "currencyAbbr"]) {
    game.settings.register("woin", key, {
      name: `WOIN.Settings.${key}.Name`,
      hint: `WOIN.Settings.${key}.Hint`,
      scope: "world",
      config: true,
      type: String,
      default: "",
      onChange: () => refreshActorSheets()
    });
  }

  game.settings.register("woin", "maxAL", {
    name: "WOIN.Settings.MaxAL.Name",
    hint: "WOIN.Settings.MaxAL.Hint",
    scope: "world",
    config: true,
    type: Number,
    default: 0,
    onChange: () => refreshSourceFilters()
  });

  game.settings.register("woin", "unarmedSkill", {
    name: "WOIN.Settings.unarmedSkill.Name",
    hint: "WOIN.Settings.unarmedSkill.Hint",
    scope: "world",
    config: true,
    type: String,
    default: "unarmed combat, brawling, boxing, wrestling, martial arts",
    onChange: () => game.actors.forEach(a => a.reset())
  });

  game.settings.register("woin", "countdowns", {
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange: () => foundry.applications.instances.get("woin-countdowns")?.render()
  });

  game.settings.register("woin", "criticalMode", {
    name: "WOIN.Settings.CriticalMode.Name",
    hint: "WOIN.Settings.CriticalMode.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: WOIN.criticalModes,
    default: "gm"
  });

  game.settings.register("woin", "compendiumFilter", {
    scope: "client",
    config: false,
    type: Object,
    default: { universal: true, old: true, new: true, now: true }
  });
}

/**
 * Is content from this setting allowed in the world? Universal and untagged content always is.
 * @param {string} [setting]
 * @returns {boolean}
 */
export function isSettingEnabled(setting) {
  if (!setting || !PRODUCT_LINES.includes(setting)) return true;
  return game.settings.get("woin", `enable.${setting}`);
}

/**
 * Is equipment of this Advancement Level allowed in the campaign? A maximum of 0 means no limit.
 * @param {number|null} [al]
 * @returns {boolean}
 */
export function isALAllowed(al) {
  const max = Number(game.settings.get("woin", "maxAL")) || 0;
  if (!max || (al === null) || (al === undefined)) return true;
  return al <= max;
}

/**
 * Whether an item (or compendium index entry) is available under the GM's content settings.
 * @param {{type: string, system?: object}} entry
 * @returns {boolean}
 */
export function isContentAllowed(entry) {
  if (["weapon", "equipment"].includes(entry.type)) return isALAllowed(entry.system?.al);
  return isSettingEnabled(entry.system?.source?.setting);
}

function visibleSettings() {
  return Object.keys(WOIN.settings).filter(s => game.user.isGM || isSettingEnabled(s));
}

/**
 * The currency in use, as configured by the GM.
 * @returns {{label: string, abbr: string}}
 */
export function getCurrency() {
  const key = game.settings.get("woin", "currency");
  if (key === "custom") {
    const label = game.settings.get("woin", "currencyName") || game.i18n.localize("WOIN.Currency.custom");
    return { label, abbr: game.settings.get("woin", "currencyAbbr") || label };
  }
  const c = WOIN.currencies[key] ?? WOIN.currencies.gold;
  return { label: game.i18n.localize(c.label), abbr: game.i18n.localize(c.abbr) };
}

function refreshActorSheets() {
  for (const actor of game.actors) {
    actor.reset();
    if (actor.sheet?.rendered) actor.sheet.render();
  }
}

function refreshSourceFilters() {
  ui.compendium?.render();
  for (const app of foundry.applications.instances.values()) {
    if (app instanceof foundry.applications.sidebar.apps.Compendium) app.render();
  }
}

export function registerSourceHooks() {
  CONFIG.Item.compendiumIndexFields.push("system.source.setting", "system.al", "system.categories",
    "system.exploitType", "system.origin");

  Hooks.on("renderCompendiumDirectory", (app, html) => {
    if (game.user.isGM) return;
    for (const li of html.querySelectorAll("[data-pack]")) {
      const pack = game.packs.get(li.dataset.pack);
      const setting = pack?.metadata.flags?.woin?.setting;
      li.classList.toggle("woin-source-hidden", !isSettingEnabled(setting));
    }
  });

  Hooks.on("renderCompendium", (app, html) => {
    const pack = app.collection;
    if (pack?.documentName !== "Item") return;
    injectFilterBar(app, html);
    applyCompendiumFilter(app, html);
  });
}

function injectFilterBar(app, html) {
  if (html.querySelector(".woin-source-filter")) return;
  const filter = game.settings.get("woin", "compendiumFilter");
  const bar = document.createElement("div");
  bar.classList.add("woin-source-filter");
  for (const setting of visibleSettings()) {
    const label = document.createElement("label");
    label.classList.toggle("disabled-setting", !isSettingEnabled(setting));
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.setting = setting;
    box.checked = filter[setting] !== false;
    box.addEventListener("change", async () => {
      const current = game.settings.get("woin", "compendiumFilter");
      await game.settings.set("woin", "compendiumFilter", { ...current, [setting]: box.checked });
      applyCompendiumFilter(app, html);
    });
    label.append(box, game.i18n.localize(WOIN.settings[setting]));
    bar.append(label);
  }
  const anchor = html.querySelector(".directory-header") ?? html.querySelector("header");
  if (anchor) anchor.after(bar);
  else html.querySelector(".window-content")?.prepend(bar);
}

function applyCompendiumFilter(app, html) {
  const filter = game.settings.get("woin", "compendiumFilter");
  const pack = app.collection;
  for (const li of html.querySelectorAll("[data-entry-id]")) {
    const entry = pack.index.get(li.dataset.entryId);
    const setting = entry?.system?.source?.setting || "universal";
    const enabled = entry ? isContentAllowed(entry) : true;
    const hidden = (filter[setting] === false) || (!enabled && !game.user.isGM);
    li.classList.toggle("woin-source-hidden", hidden);
    li.classList.toggle("woin-source-disabled", !enabled);
  }
}
