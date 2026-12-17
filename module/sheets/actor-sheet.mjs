import { WOIN } from "../config.mjs";
import { getCurrency, isSettingEnabled } from "../sources.mjs";
import { inflictCondition, setConditionStage, shakeOffCondition, canBePersistent, getConditionEffect } from "../conditions.mjs";
import * as countdowns from "../countdowns.mjs";
import { pickFromCompendium, createOrImport } from "../apps/compendium-picker.mjs";
import { SpellBuilder } from "../apps/spell-builder.mjs";
import { SPELL_TABLE } from "../spell-cost.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const PORTRAIT_RADIUS = 76;

/**
 * Places the header trackers on the right-hand edge of the round portrait, evenly spaced from top to bottom.
 * @param {number} count  How many trackers there are
 * @returns {function(number): string}  The inline style for tracker i, relative to the portrait's center
 */
function trackerArc(count) {
  const spread = Math.min(120, (count - 1) * 60);
  return i => {
    const y = (count > 1) ? (i * spread / (count - 1)) - (spread / 2) : 0;
    return `--arc-x: ${Math.round(Math.sqrt((PORTRAIT_RADIUS ** 2) - (y ** 2)))}px; --arc-y: ${Math.round(y)}px;`;
  };
}

export class WoinActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["woin", "actor", "character"],
    position: { width: 920, height: 800 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      toggleEditMode: WoinActorSheet.#onToggleEditMode,
      rollAttribute: WoinActorSheet.#onRollAttribute,
      rollCheck: WoinActorSheet.#onRollCheck,
      toggleCarried: WoinActorSheet.#onToggleCarried,
      rollSkill: WoinActorSheet.#onRollSkill,
      rollWeapon: WoinActorSheet.#onRollWeapon,
      rollUnarmed: WoinActorSheet.#onRollUnarmed,
      addCondition: WoinActorSheet.#onAddCondition,
      conditionStage: WoinActorSheet.#onConditionStage,
      shakeOff: WoinActorSheet.#onShakeOff,
      togglePersistent: WoinActorSheet.#onTogglePersistent,
      countdown: WoinActorSheet.#onCountdown,
      createItem: WoinActorSheet.#onCreateItem,
      createOrImport: WoinActorSheet.#onCreateOrImport,
      addFromCompendium: WoinActorSheet.#onAddFromCompendium,
      editItem: WoinActorSheet.#onEditItem,
      deleteItem: WoinActorSheet.#onDeleteItem,
      toggleEquipped: WoinActorSheet.#onToggleEquipped,
      rollAge: WoinActorSheet.#onRollAge,
      rollCareerYears: WoinActorSheet.#onRollCareerYears,
      addAgeExploit: WoinActorSheet.#onAddAgeExploit,
      addVulnerability: WoinActorSheet.#onAddVulnerability,
      toggleItem: WoinActorSheet.#onToggleItem,
      expandAll: WoinActorSheet.#onExpandAll,
      collapseAll: WoinActorSheet.#onCollapseAll,
      rollExploitAttack: WoinActorSheet.#onRollExploitAttack,
      addSecret: WoinActorSheet.#onAddSecret,
      removeSecret: WoinActorSheet.#onRemoveSecret,
      rollPsionicPoints: WoinActorSheet.#onRollPsionicPoints,
      rollHealth: WoinActorSheet.#onRollHealth,
      createSpell: WoinActorSheet.#onCreateSpell,
      editSpell: WoinActorSheet.#onEditSpell,
      castSpell: WoinActorSheet.#onCastSpell,
      removeVulnerability: WoinActorSheet.#onRemoveVulnerability,
      heal: WoinActorSheet.#onHeal,
      toggleHealing: WoinActorSheet.#onToggleHealing,
      rest: WoinActorSheet.#onRest,
      rollRecovery: WoinActorSheet.#onRollRecovery,
      recoverPower: WoinActorSheet.#onRecoverPower
    }
  };

  static PARTS = {
    header: { template: "systems/woin/templates/actor/header.hbs" },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    main: { template: "systems/woin/templates/actor/main.hbs", scrollable: [".skills .section-scroll", ".secrets .section-scroll"] },
    combat: { template: "systems/woin/templates/actor/combat.hbs", scrollable: [""] },
    exploits: { template: "systems/woin/templates/actor/exploits.hbs", scrollable: [""] },
    inventory: { template: "systems/woin/templates/actor/inventory.hbs", scrollable: [""] },
    background: { template: "systems/woin/templates/actor/background.hbs", scrollable: [""] },
    options: { template: "systems/woin/templates/actor/options.hbs", scrollable: [""] },
    magic: { template: "systems/woin/templates/actor/magic.hbs", scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "main", icon: "fa-solid fa-dice" },
        { id: "combat", icon: "fa-solid fa-swords" },
        { id: "exploits", icon: "fa-solid fa-star" },
        { id: "inventory", icon: "fa-solid fa-sack" },
        { id: "background", icon: "fa-solid fa-scroll" },
        { id: "magic", icon: "fa-solid fa-wand-sparkles" },
        { id: "options", icon: "fa-solid fa-sliders" }
      ],
      initial: "main",
      labelPrefix: "WOIN.Tab"
    }
  };

  #editMode = false;

  #expanded = new Set();

  get editMode() {
    return this.#editMode && this.isEditable;
  }

  get #showMagic() {
    return !!this.document.system.display?.mp;
  }

  /** @override */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    if (this.isEditable) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "header-control icon edit-toggle";
      toggle.dataset.action = "toggleEditMode";
      frame.querySelector(".window-header").prepend(toggle);
    }
    return frame;
  }

  /** @override */
  _getTabsConfig(group) {
    const config = foundry.utils.deepClone(super._getTabsConfig(group));
    if (config && !this.#showMagic) config.tabs = config.tabs.filter(t => t.id !== "magic");
    if ((this.tabGroups[group] === "magic") && !this.#showMagic) this.tabGroups[group] = "main";
    return config;
  }

  /** @override */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (!this.#showMagic) delete parts.magic;
    return parts;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    const sys = actor.system;
    const TextEditor = foundry.applications.ux.TextEditor.implementation;
    const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang);

    Object.assign(context, {
      actor,
      system: sys,
      source: actor.system._source,
      fields: actor.system.schema.fields,
      config: WOIN,
      editMode: this.editMode,
      currency: getCurrency(),
      attributes: Object.entries(sys.attributes).filter(([key]) => {
        const setting = WOIN.specialAttributeSettings[key];
        return !setting || isSettingEnabled(setting);
      }).map(([key, attr]) => ({
        key, ...attr,
        label: WOIN.attributes[key],
        abbr: WOIN.attributeAbbreviations[key],
        special: ["luc", "mag", "chi", "psi"].includes(key),
        min: Math.max(0, attr.bonus),
        tooltip: attr.sources.length ? [game.i18n.format("WOIN.Sheet.BaseValue", { value: attr.base }),
        ...attr.sources.map(s => `${s.label}: ${s.value > 0 ? "+" : ""}${s.value}`)].join("<br>") : ""
      })),
      creatureTypes: sys.creatureTypes.join(", "),
      sentience: WOIN.sentience,
      sentienceLabel: WOIN.sentience[sys.sentience],
      skills: actor.itemTypes.skill.sort(byName).map(s => ({
        item: s, id: s.id, name: s.name, rank: s.system.rank,
        categories: s.system.categoriesLabel,
        dice: s.system.dice, pool: s.system.pool, capped: s.system.poolBase > s.system.pool
      })),
      weapons: actor.itemTypes.weapon.sort(byName).map(w => ({
        item: w, id: w.id, name: w.name, img: w.img, system: w.system,
        typeLabel: WOIN.weaponTypes[w.system.weaponType],
        damageLabel: w.system.damageLabel,
        traitsLabel: w.system.traitsLabel,
        trained: !!actor.getSkill(w.system.skill)
      })),
      inventory: await Promise.all([...actor.itemTypes.weapon, ...actor.itemTypes.equipment].sort(byName).map(async i => ({
        id: i.id, name: i.name, img: i.img, system: i.system,
        typeLabel: CONFIG.Item.typeLabels[i.type],
        totalWeight: Math.round(i.system.weight * i.system.quantity * 100) / 100,
        expanded: this.#expanded.has(i.id),
        description: this.#expanded.has(i.id)
          ? await TextEditor.enrichHTML(i.system.description, { relativeTo: i, secrets: actor.isOwner }) : ""
      }))),
      defenses: Object.entries(sys.defense).map(([key, d]) => ({
        key, ...d, label: `WOIN.Defense.${key}`, source: sys._source.defenses[key],
        tooltip: defenseTooltip(d)
      })),
      resist: {
        vulnerable: Object.entries(sys.vulnerable).map(([type, v]) => ({
          label: game.i18n.localize(WOIN.damageTypes[type]), dice: v.dice, sources: v.sources.join(", ")
        })),
        immune: [
          ...Array.from(sys.immune.damage, k => ({ label: game.i18n.localize(WOIN.damageTypes[k]), sources: (sys.immune.sources[k] ?? []).join(", ") })),
          ...Array.from(sys.immune.conditions, k => ({
            label: game.i18n.localize(`WOIN.Condition.${k}.name`), condition: true,
            sources: (sys.immune.sources[k] ?? []).join(", ")
          }))
        ],
        manualVulnerabilities: sys._source.vulnerabilities,
        damageOptions: Object.entries(WOIN.damageTypes).map(([value, label]) => ({
          value, label: game.i18n.localize(label),
          selected: sys._source.immunities.damage.includes(value)
        })),
        conditionOptions: Object.keys(WOIN.conditions).map(value => ({
          value, label: game.i18n.localize(`WOIN.Condition.${value}.name`),
          selected: sys._source.immunities.conditions.includes(value)
        }))
      },
      skillNames: actor.itemTypes.skill.map(s => s.name).sort((a, b) => a.localeCompare(b, game.i18n.lang)),
      sizes: WOIN.sizes,
      sizeLabel: WOIN.sizes[sys.sizeValue],
      unarmed: {
        ...sys.unarmedStrike,
        damageLabel: actor.getUnarmedStrike().system.damageLabel,
        trained: !!sys.unarmedStrike.skill
      },
      conditions: actor.effects.filter(e => e.getFlag("woin", "condition")).map(e => {
        const key = e.getFlag("woin", "condition");
        const stage = Number(e.getFlag("woin", "stage")) || 1;
        return {
          key, stage, id: e.id, img: e.img,
          name: game.i18n.localize(`WOIN.Condition.${key}.name`),
          stageLabel: `WOIN.ConditionStage.${stage}`,
          text: game.i18n.localize(`WOIN.Condition.${key}.${["initial", "severe", "extreme"][stage - 1]}`),
          persistent: !!e.getFlag("woin", "persistent"),
          canPersist: canBePersistent(key, stage),
          pips: [1, 2, 3].map(n => ({ n, active: n <= stage }))
        };
      }).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang)),
      conditionOptions: Object.keys(WOIN.conditions).map(key => ({ key, label: game.i18n.localize(`WOIN.Condition.${key}.name`) }))
        .sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang)),
      countdowns: sys.countdowns.map(c => ({
        ...c, label: countdowns.countdownLabel(c),
        speedLabel: WOIN.countdownSpeeds[c.speed]?.label,
        expired: c.dice <= 0,
        firstAid: (c.kind === "dying") ? Math.max(10, -sys.health.value) : null
      })),
      soak: Object.entries(WOIN.soakTypes).map(([key, label]) => ({ key, label, ...sys.soak[key] })),
      soakExtras: this.#soakExtras(sys),
      checks: ["perception", "initiative"].map(key => ({
        key, label: `WOIN.Stat.${key}`, ...sys[key],
        attributeLabel: WOIN.attributeAbbreviations[sys[key].attribute],
        override: (actor.type === "npc") ? { value: sys._source.checks[key].override } : null
      })),
      exploits: await Promise.all(actor.itemTypes.exploit.filter(e => e.system.attack.dice === null).sort(byName).map(async e => ({
        item: e, id: e.id, name: e.name, img: e.img,
        expanded: this.#expanded.has(e.id),
        prerequisites: e.system.prerequisites,
        description: this.#expanded.has(e.id)
          ? await TextEditor.enrichHTML(e.system.description, { relativeTo: e, secrets: actor.isOwner }) : "",
        typeLabel: WOIN.exploitTypes[e.system.exploitType],
        grantedBy: actor.items.get(e.getFlag("woin", "grantedBy"))?.name,
        bonuses: e.system.poolBonuses.filter(b => b.dice),
        hasAttack: e.system.attack.enabled
      }))),
      exploitAttacks: actor.itemTypes.exploit.filter(e => e.system.attack.enabled).sort(byName).map(e => {
        const a = e.system.attack;
        return {
          id: e.id, name: e.name, img: e.img, skill: a.skill, fixedDice: a.dice,
          typeLabel: WOIN.weaponTypes[a.weaponType],
          attribute: WOIN.attributeAbbreviations[a.attribute],
          defense: `WOIN.Defense.${a.defense}`,
          damageLabel: actor.getExploitAttack(e).system.damageLabel,
          range: a.range
        };
      }),
      power: Object.entries(WOIN.powerPools).filter(([k]) => sys.display[k]).map(([key, p]) => ({
        key, label: p.label, abbr: p.abbr, ...sys.power[key], source: sys._source.power[key]
      })),
      spells: await Promise.all(actor.itemTypes.spell.sort(byName).map(async sp => ({
        id: sp.id, name: sp.name, img: sp.img, cost: sp.system.cost.total, difficulty: sp.system.cost.difficulty,
        formula: [...sp.system.skills.map(k => WOIN.magicSkills[k]?.verb), ...sp.system.secrets].filterJoin(" "),
        unwilling: sp.system.target.unwilling,
        defense: `WOIN.Defense.${sp.system.target.defense}`,
        defenseShort: `WOIN.Defense.Short.${sp.system.target.defense}`,
        tooLarge: sp.system.cost.total > sys.attributes.mag.value,
        affordable: sp.system.cost.total <= sys.power.mp.value,
        expanded: this.#expanded.has(sp.id),
        details: this.#expanded.has(sp.id) ? [
          SPELL_TABLE.duration[sp.system.duration], SPELL_TABLE.range[sp.system.range], SPELL_TABLE.area[sp.system.area]
        ].filterJoin(" · ") : "",
        description: this.#expanded.has(sp.id)
          ? await TextEditor.enrichHTML(sp.system.description, { relativeTo: sp, secrets: actor.isOwner }) : ""
      }))),
      secrets: {
        list: [{ name: "Self", category: "special", builtIn: true },
        ...sys.secrets.map((x, index) => ({ ...x, index, grantedByName: actor.items.get(x.grantedBy)?.name }))].map(x => ({ ...x, categoryLabel: WOIN.secretCategories[x.category] })),
        count: sys.secrets.length
      },
      heritage: sys.heritage,
      careers: actor.itemTypes.career.sort((a, b) => (b.system.origin - a.system.origin) || byName(a, b)).map(c => ({
        item: c, id: c.id, name: c.name, img: c.img, grade: c.system.grade, years: c.system.years.join(", "),
        origin: c.system.origin,
        time: c.system.time,
        manual: c.system.yearsManual,
        unrolled: !c.system.yearsManual && (c.system.years.length < c.system.grade),
        totalYears: c.system.totalYears
      })),
      healingTypes: Object.keys(WOIN.healingTypes).map(key => ({
        key, ...sys.healing[key], icon: WOIN.healingIcons[key], title: `WOIN.Healing.Box.${key}`,
        tooltip: this.#healingTooltip(key, sys.healing[key])
      })),
      ageCategoryLabel: `WOIN.Age.Category.${sys.age.expected}`,
      needsAgeExploit: sys.age.expected !== "adult",
      enrichedBiography: await TextEditor.enrichHTML(sys.biography, { relativeTo: actor, secrets: actor.isOwner })
    });

    context.attributesWide = context.attributes.length > 10;

    const skillColumnCount = sys.display.secrets ? 2 : 4;
    const perColumn = Math.ceil(context.skills.length / skillColumnCount);
    context.skillColumns = Array.from({ length: skillColumnCount }, (_, i) => context.skills.slice(i * perColumn, (i + 1) * perColumn))
      .filter(column => column.length);

    const arc = trackerArc(2 + context.power.length);
    context.trackerArc = { health: arc(0), luck: arc(1) };
    context.power.forEach((p, i) => {
      p.arc = arc(i + 2);
      p.icon = WOIN.powerPools[p.key].icon;
    });
    return context;
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId in context.tabs) context.tab = context.tabs[partId];
    return context;
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const toggle = this.window.header?.querySelector(".edit-toggle");
    if (toggle) {
      toggle.classList.toggle("active", this.editMode);
      toggle.classList.toggle("fa-lock-open", this.editMode);
      toggle.classList.toggle("fa-lock", !this.editMode);
      toggle.classList.add("fa-solid");
      toggle.dataset.tooltip = this.editMode ? "WOIN.Sheet.Lock" : "WOIN.Sheet.Unlock";
      toggle.setAttribute("aria-label", game.i18n.localize(toggle.dataset.tooltip));
    }
    if (!this.#showMagic) this.element.querySelector('[data-application-part="magic"]')?.remove();
    for (const input of this.element.querySelectorAll("[data-item-field]")) {
      input.addEventListener("change", this.#onItemFieldChange.bind(this));
    }
    for (const input of this.element.querySelectorAll("[data-attribute-score]")) {
      input.addEventListener("change", this.#onAttributeScoreChange.bind(this));
    }
    for (const input of this.element.querySelectorAll("[data-career-years]")) {
      input.addEventListener("change", event => {
        event.stopPropagation();
        const career = this.document.items.get(input.closest("[data-item-id]")?.dataset.itemId);
        if (career) this.document.setCareerYears(career, input.value);
      });
    }
    for (const el of this.element.querySelectorAll("[data-action='toggleItem']")) {
      el.addEventListener("contextmenu", event => {
        event.preventDefault();
        this.#getItem(el)?.sheet.render(true);
      });
    }
    for (const input of this.element.querySelectorAll("[data-no-submit]")) {
      input.addEventListener("change", event => event.stopPropagation());
    }
  }

  async #onAttributeScoreChange(event) {
    event.stopPropagation();
    const input = event.currentTarget;
    const key = input.dataset.attributeScore;
    const attr = this.document.system.attributes[key];
    const base = Math.max(0, (Number(input.value) || 0) - attr.bonus);
    if (base === attr.base) input.value = attr.value;
    else await this.document.update({ [`system.attributes.${key}.base`]: base });
  }

  async #onItemFieldChange(event) {
    event.stopPropagation();
    const input = event.currentTarget;
    const item = this.document.items.get(input.closest("[data-item-id]")?.dataset.itemId);
    if (!item) return;
    const value = input.type === "checkbox" ? input.checked
      : (input.type === "number" ? Number(input.value) : input.value);
    await item.update({ [input.dataset.itemField]: value });
  }

  #getItem(target) {
    return this.document.items.get(target.closest("[data-item-id]")?.dataset.itemId);
  }

  static #onToggleEditMode() {
    this.#editMode = !this.#editMode;
    this.render();
  }

  static #onRollCheck(event, target) {
    const check = target.dataset.check;
    const combatant = (check === "initiative") ? game.combat?.getCombatantsByActor(this.document)[0] : null;
    if (combatant) return this.document.rollInitiative();
    this.document.rollCheck(check, { skipDialog: event.shiftKey });
  }

  static #onToggleCarried(event, target) {
    const item = this.#getItem(target);
    item?.update({ "system.carried": !item.system.carried });
  }

  static #onRollUnarmed(event) {
    this.document.rollUnarmed({ skipDialog: event.shiftKey });
  }

  static #onAddCondition(event, target) {
    const key = target.closest(".conditions").querySelector(".new-condition")?.value;
    if (key) inflictCondition(this.document, key);
  }

  static #onConditionStage(event, target) {
    const key = target.closest("[data-condition]").dataset.condition;
    setConditionStage(this.document, key, Number(target.dataset.stage));
  }

  static #onShakeOff(event, target) {
    shakeOffCondition(this.document, target.closest("[data-condition]").dataset.condition);
  }

  static #onTogglePersistent(event, target) {
    const effect = getConditionEffect(this.document, target.closest("[data-condition]").dataset.condition);
    effect?.setFlag("woin", "persistent", !effect.getFlag("woin", "persistent"));
  }

  static async #onCountdown(event, target) {
    const store = await countdowns.getStore(this.document);
    const id = target.closest("[data-countdown-id]")?.dataset.countdownId;
    switch (target.dataset.op) {
      case "create": return countdowns.editCountdown(store);
      case "roll": return countdowns.rollCountdown(store, id);
      case "edit": return countdowns.editCountdown(store, id);
      case "remove": return countdowns.deleteCountdown(store, id);
      case "add": return countdowns.adjustCountdown(store, id, 1);
      case "subtract": return countdowns.adjustCountdown(store, id, -1);
      case "stabilize": return countdowns.toggleStabilized(store, id);
    }
  }

  static #onRollAttribute(event, target) {
    this.document.rollAttribute(target.dataset.attribute, { skipDialog: event.shiftKey });
  }

  static #onRollSkill(event, target) {
    const item = this.#getItem(target);
    if (item) this.document.rollSkill(item, { skipDialog: event.shiftKey });
  }

  static #onRollWeapon(event, target) {
    const item = this.#getItem(target);
    if (item) this.document.rollWeapon(item, { skipDialog: event.shiftKey });
  }

  static async #onCreateItem(event, target) {
    const type = target.dataset.type;
    const name = game.i18n.format("DOCUMENT.New", { type: game.i18n.localize(CONFIG.Item.typeLabels[type]) });
    const [item] = await this.document.createEmbeddedDocuments("Item", [{ name, type }]);
    if (type !== "skill") {
      item?.sheet.setEditMode?.(true);
      item?.sheet.render(true);
    }
  }

  static #onCreateOrImport(event, target) {
    createOrImport(this.document, target.dataset.type);
  }

  static #onAddFromCompendium(event, target) {
    const type = target.dataset.type;
    const hasOrigin = this.document.itemTypes.career.some(c => c.system.origin);
    pickFromCompendium({
      actor: this.document,
      types: type,
      multiple: type !== "heritage",
      tag: e => (e.system?.origin ? game.i18n.localize("WOIN.Item.Origin") : null),
      filter: type === "career" ? (e => !!e.system?.origin === !hasOrigin) : null
    });
  }

  static #onEditItem(event, target) {
    this.#getItem(target)?.sheet.render(true);
  }

  static async #onDeleteItem(event, target) {
    const item = this.#getItem(target);
    if (!item) return;
    const granted = this.document.items.filter(i => i.getFlag("woin", "grantedBy") === item.id);
    const content = granted.length
      ? `<p>${game.i18n.format("WOIN.Sheet.DeleteGranted", { name: item.name, items: granted.map(i => i.name).join(", ") })}</p>`
      : `<p>${game.i18n.format("WOIN.Sheet.DeleteConfirm", { name: item.name })}</p>`;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("WOIN.Sheet.Delete") }, content
    });
    if (ok) await item.delete();
  }

  static #onToggleEquipped(event, target) {
    const item = this.#getItem(target);
    item?.update({ "system.equipped": !item.system.equipped });
  }

  static async #onRollAge() {
    if (this.document.itemTypes.career.some(c => c.system.years.length)) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: game.i18n.localize("WOIN.Age.Roll") },
        content: `<p>${game.i18n.localize("WOIN.Age.RerollConfirm")}</p>`
      });
      if (!ok) return;
    }
    this.document.rollAge();
  }

  static #onToggleItem(event, target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    if (!id) return;
    if (this.#expanded.has(id)) this.#expanded.delete(id);
    else this.#expanded.add(id);
    this.render({ parts: [target.closest("[data-tab]").dataset.tab] });
  }

  #soakExtras(sys) {
    const loc = k => game.i18n.localize(k);
    const typeLabel = t => loc(WOIN.damageTypes[t] ?? t);
    const sources = (kind, type) => sys.soak.bonuses.filter(b => (b.kind === kind) && ((b.damageType || "") === type))
      .map(b => b.source).join(", ");
    const { typed, stacking, armorParts } = sys.soak.profile;
    const tags = [];
    for (const [kind, byType] of Object.entries(typed)) {
      for (const [type, value] of Object.entries(byType)) {
        if (value) tags.push({
          label: `${typeLabel(type)} ${kind === "stacking" ? "+" : ""}${value}`,
          kind: loc(`WOIN.Soak.${kind}`), sources: sources(kind, type)
        });
      }
    }
    if (stacking) tags.push({
      label: `${loc("WOIN.Soak.AllTypes")} +${stacking}`, kind: loc("WOIN.Soak.stacking"),
      sources: sources("stacking", "")
    });
    const ineffective = [...new Set(armorParts.flatMap(p => p.ineffective))].map(typeLabel).join(", ");
    return { tags, ineffective };
  }

  #listItems(tab) {
    const types = { exploits: ["exploit"], inventory: ["weapon", "equipment"], magic: ["spell"] }[tab] ?? [];
    return types.flatMap(t => this.document.itemTypes[t]);
  }

  static #onExpandAll(event, target) {
    const tab = target.closest("[data-tab]").dataset.tab;
    for (const item of this.#listItems(tab)) this.#expanded.add(item.id);
    this.render({ parts: [tab] });
  }

  static #onCollapseAll(event, target) {
    const tab = target.closest("[data-tab]").dataset.tab;
    for (const item of this.#listItems(tab)) this.#expanded.delete(item.id);
    this.render({ parts: [tab] });
  }

  static #onRollExploitAttack(event, target) {
    const item = this.#getItem(target);
    if (item) this.document.rollExploitAttack(item, { skipDialog: event.shiftKey });
  }

  static #onCreateSpell() {
    new SpellBuilder({ actor: this.document }).render({ force: true });
  }

  static #onEditSpell(event, target) {
    const spell = this.#getItem(target);
    if (spell) new SpellBuilder({ spell }).render({ force: true });
  }

  static #onCastSpell(event, target) {
    const spell = this.#getItem(target);
    if (spell) this.document.castSpell(spell, { skipDialog: event.shiftKey });
  }

  static async #onRollHealth() {
    if (this.document.system.health.max) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: game.i18n.localize("WOIN.Actor.RollHealth") },
        content: `<p>${game.i18n.localize("WOIN.Actor.RollHealthConfirm")}</p>`
      });
      if (!ok) return;
    }
    this.document.rollHealth();
  }

  static #onRollPsionicPoints() {
    this.document.rollPsionicPoints();
  }

  static async #onAddSecret() {
    const known = new Set(["self", ...this.document.system.secrets.map(x => x.name.toLowerCase())]);
    const groups = Object.entries(WOIN.commonSecrets).filter(([cat]) => cat !== "special").map(([cat, names]) => ({
      label: WOIN.secretCategories[cat],
      options: names.filter(n => !known.has(n.toLowerCase())).map(n => ({ value: `${cat}:${n}`, label: n }))
    }));
    const content = await foundry.applications.handlebars.renderTemplate("systems/woin/templates/dialog/choose-secrets.hbs", {
      groups, categories: WOIN.secretCategories
    });
    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.localize("WOIN.Secret.Add") },
      position: { width: 460 },
      classes: ["woin", "woin-choice-dialog"],
      content,
      rejectClose: false,
      buttons: [{
        action: "ok", label: "WOIN.Grants.Confirm", icon: "fa-solid fa-check", default: true,
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
      }]
    });
    if (!result) return;
    const added = Object.entries(result).filter(([k, v]) => k.startsWith("secret:") && v).map(([k]) => {
      const [, category, name] = k.split(":");
      return { name, category };
    });
    const custom = String(result.customName ?? "").trim();
    if (custom && !known.has(custom.toLowerCase())) added.push({ name: custom, category: result.customCategory || "element" });
    if (!added.length) return;
    const secrets = [...this.document.system.toObject().secrets, ...added];
    this.document.update({ "system.secrets": secrets });
  }

  static #onRemoveSecret(event, target) {
    const secrets = this.document.system.toObject().secrets;
    secrets.splice(Number(target.closest("[data-index]").dataset.index), 1);
    this.document.update({ "system.secrets": secrets });
  }

  static #onAddVulnerability() {
    const list = this.document.system.toObject().vulnerabilities;
    list.push({ type: "heat", dice: 1 });
    this.document.update({ "system.vulnerabilities": list });
  }

  static #onRemoveVulnerability(event, target) {
    const list = this.document.system.toObject().vulnerabilities;
    list.splice(Number(target.closest("[data-index]").dataset.index), 1);
    this.document.update({ "system.vulnerabilities": list });
  }

  static #onRollCareerYears(event, target) {
    const career = this.#getItem(target);
    if (career) this.document.rollCareerYears(career);
  }

  static #onAddAgeExploit() {
    const category = this.document.system.age.expected;
    const folderName = `Age: ${category.capitalize()}`;
    const pack = game.packs.get(WOIN.packs.exploit);
    const folder = pack?.folders.find(f => f.name === folderName);
    pickFromCompendium({ actor: this.document, types: "exploit", multiple: false, filter: e => !folder || (e.folder === folder.id) });
  }

  static async #onHeal(event, target) {
    const types = { other: "WOIN.Healing.other", ...WOIN.healingTypes };
    const options = Object.entries(types).map(([k, v]) => {
      const used = this.document.system.healing[k]?.used;
      return `<option value="${k}" ${used ? "disabled" : ""}>${game.i18n.localize(v)}${used ? ` (${game.i18n.localize("WOIN.Healing.Used")})` : ""}</option>`;
    }).join("");
    const result = await foundry.applications.api.DialogV2.prompt({
      window: { title: game.i18n.localize("WOIN.Healing.Receive") },
      content: `
        <div class="form-group"><label>${game.i18n.localize("WOIN.Healing.Amount")}</label>
          <input type="number" name="amount" value="0" min="0" autofocus></div>
        <div class="form-group"><label>${game.i18n.localize("WOIN.Healing.Type")}</label>
          <select name="type">${options}</select></div>`,
      ok: {
        label: "WOIN.Healing.Apply",
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
      },
      rejectClose: false
    });
    if (result) this.document.receiveHealing(result.amount, result.type);
  }

  #healingTooltip(key, { used, amount }) {
    const source = game.i18n.localize(`WOIN.Healing.Source.${key}`);
    const parts = [used
      ? game.i18n.format(amount ? "WOIN.Healing.UsedAmountHint" : "WOIN.Healing.UsedHint", { source, amount })
      : game.i18n.format("WOIN.Healing.AvailableHint", { source })];
    if (this.isEditable) parts.push(game.i18n.localize(used ? "WOIN.Healing.MarkAvailable" : "WOIN.Healing.MarkUsed"));
    return parts.join(" ");
  }

  static #onToggleHealing(event, target) {
    const key = target.dataset.healing;
    const used = !this.document.system.healing[key].used;
    const updates = { [`system.healing.${key}.used`]: used };
    if (!used) updates[`system.healing.${key}.amount`] = 0;
    this.document.update(updates);
  }

  static async #onRest() {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("WOIN.Rest.Title"), icon: "fa-solid fa-bed" },
      content: `<p>${game.i18n.localize("WOIN.Rest.Confirm")}</p>`
    });
    if (ok) this.document.rest();
  }

  static #onRollRecovery() {
    this.document.rollRecovery();
  }

  static #onRecoverPower(event, target) {
    this.document.recoverPower(target.dataset.power);
  }
}

function defenseTooltip(d) {
  const parts = [
    `${game.i18n.localize(WOIN.attributeAbbreviations[d.attribute])} ${d.attributeDice}d6`,
    d.skill ? `${d.skill} ${d.skillDice}d6` : null,
    ...d.equipment.map(b => `${b.label} ${b.dice >= 0 ? "+" : ""}${b.dice}d6`)
  ].filter(p => p);
  const lines = [`${parts.join(" + ")} = ${d.dice}d6 × 3.5`];
  if (d.sizeMod) lines.push(`${game.i18n.localize("WOIN.Actor.Size")} ${d.sizeMod > 0 ? "+" : ""}${d.sizeMod}`);
  if (d.bonus) lines.push(`${game.i18n.localize("WOIN.Defense.Bonus")} ${d.bonus > 0 ? "+" : ""}${d.bonus}`);
  if (d.note) lines.push(game.i18n.localize(d.note));
  return lines.join("<br>");
}
