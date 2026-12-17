import { WOIN } from "../config.mjs";
import { SPELL_TABLE } from "../spell-cost.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

export class WoinItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["woin", "item"],
    position: { width: 560, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      toggleEditMode: WoinItemSheet.#onToggleEditMode,
      openSpellBuilder: WoinItemSheet.#onOpenSpellBuilder,
      addPoolBonus: WoinItemSheet.#onAddPoolBonus,
      removePoolBonus: WoinItemSheet.#onRemovePoolBonus,
      addStatBonus: WoinItemSheet.#onAddStatBonus,
      addDamage: WoinItemSheet.#onAddDamage,
      removeDamage: WoinItemSheet.#onRemoveDamage,
      removeStatBonus: WoinItemSheet.#onRemoveStatBonus,
      removeLinked: WoinItemSheet.#onRemoveLinked,
      addChoiceGroup: WoinItemSheet.#onAddChoiceGroup,
      addDamageBonus: WoinItemSheet.#onAddDamageBonus,
      removeDamageBonus: WoinItemSheet.#onRemoveDamageBonus,
      addVulnerability: WoinItemSheet.#onAddVulnerability,
      removeVulnerability: WoinItemSheet.#onRemoveVulnerability,
      removeChoiceGroup: WoinItemSheet.#onRemoveChoiceGroup,
      openLinked: WoinItemSheet.#onOpenLinked
    }
  };

  static PARTS = {
    header: { template: "systems/woin/templates/item/header.hbs" },
    summary: { template: "systems/woin/templates/item/summary.hbs" },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    description: { template: "systems/woin/templates/item/description.hbs", scrollable: [""] },
    details: { template: "systems/woin/templates/item/details.hbs", scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "description", icon: "fa-solid fa-book-open" },
        { id: "details", icon: "fa-solid fa-gears" }
      ],
      initial: "description",
      labelPrefix: "WOIN.ItemTab"
    }
  };

  #editMode = false;

  get editMode() {
    return this.#editMode && this.isEditable;
  }

  setEditMode(value) {
    this.#editMode = !!value;
    return this;
  }

  static #onToggleEditMode() {
    this.#editMode = !this.#editMode;
    this.render();
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId in context.tabs) context.tab = context.tabs[partId];
    return context;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.document;
    const TextEditor = foundry.applications.ux.TextEditor.implementation;
    Object.assign(context, {
      item,
      system: item.system,
      source: item.system._source,
      fields: item.system.schema.fields,
      config: WOIN,
      isType: Object.fromEntries(Object.keys(CONFIG.Item.dataModels).map(t => [t, t === item.type])),
      isGranting: ["heritage", "career"].includes(item.type),
      isPhysical: ["weapon", "equipment"].includes(item.type),
      embedded: !!item.actor,
      editMode: this.editMode,
      settingLabel: WOIN.settings[item.system.source?.setting] ?? "",
      enrichedDescription: await TextEditor.enrichHTML(item.system.description, { relativeTo: item, secrets: item.isOwner }),
      selectorOptions: this.#selectorOptions(),
      poolBonuses: (item.system.poolBonuses ?? []).map(selectorRow),
      damageBonuses: (item.system.damageBonuses ?? []).map(selectorRow),
      attackTypeOptions: Object.entries(WOIN.damageTypes).map(([value, label]) => ({
        value, label: game.i18n.localize(label),
        selected: item.system.attack?.types.includes(value)
      })),
      damageImmunityOptions: Object.entries(WOIN.damageTypes).map(([value, label]) => ({
        value, label: game.i18n.localize(label),
        selected: item.system.immunities?.damage.includes(value)
      })),
      conditionImmunityOptions: Object.keys(WOIN.conditions).map(value => ({
        value,
        label: game.i18n.localize(`WOIN.Condition.${value}.name`), selected: item.system.immunities?.conditions.includes(value)
      }))
    });


    if (item.type === "skill") {
      context.categoriesText = item.system.categories.join(", ");
      context.categoryOptions = Object.keys(WOIN.skillCategories);
    }

    if (item.type === "weapon") {
      const typeLabels = Object.entries(WOIN.damageTypes).map(([value, label]) => ({ value, label: game.i18n.localize(label) }));
      context.damageProfiles = item.system._source.damage.map((d, index) => ({
        ...d, index,
        typeOptions: typeLabels.map(o => ({ ...o, selected: (d.types ?? []).includes(o.value) }))
      }));
      context.traitOptions = Object.entries(WOIN.weaponTraits).map(([key, def]) => ({
        key, label: def.label, param: !!def.param,
        active: item.system.hasTrait(key),
        value: item.system.traitValue(key) ?? ""
      })).sort((a, b) => game.i18n.localize(a.label).localeCompare(game.i18n.localize(b.label), game.i18n.lang));
    }

    if (context.isGranting) {
      const attributes = item.system.attributes;
      context.attributeGrants = Object.keys(WOIN.attributes).map(key => ({
        key,
        label: WOIN.attributeAbbreviations[key],
        fixed: attributes.fixed[key],
        chosen: attributes.chosen.filter(c => c.key === key).reduce((sum, c) => sum + c.amount, 0)
      }));
      context.choiceGroups = attributes.choices.map((g, index) => ({
        ...g, index,
        options: Object.entries(WOIN.attributeAbbreviations).map(([key, label]) => ({ key, label, checked: g.options.has(key) }))
      }));
      context.skillOptionsText = item.system.skills.options.join(", ");
      context.linkedGranted = await this.#resolveLinks(item.system.exploits.granted);
      context.linkedOptions = await this.#resolveLinks(item.system.exploits.options);
    }
    if (item.type === "exploit") {
      const s = item.system.secrets;
      context.secretGrants = {
        grantedText: s.granted.join(", "),
        optionsText: s.options.join(", "),
        categories: Object.entries(WOIN.secretCategories).filter(([k]) => k !== "special")
          .map(([key, label]) => ({ key, label, checked: s.categories.has(key) }))
      };
    }
    context.summary = this.#summary(context);
    return context;
  }

  /**
   * The locked view's quick-glance list of everything set on the Details tab.
   * @param {object} context
   */
  #summary(context) {
    const sys = this.document.system;
    const lines = [];
    const add = (label, value) => {
      if ((value !== undefined) && (value !== null) && (value !== "")) lines.push({ label, value: String(value) });
    };
    const loc = key => game.i18n.localize(key);
    const list = items => items.filter(i => i).join(", ");
    const poolBonuses = () => list((sys.poolBonuses ?? []).filter(b => b.dice).map(b => {
      const target = WOIN.poolBonusSelectors[b.selector] ? loc(WOIN.poolBonusSelectors[b.selector])
        : b.selector.replace(/^skill:/, "").replace(/^attr:/, "").toUpperCase();
      return `${b.dice > 0 ? "+" : ""}${b.dice}d6 ${target}${b.label ? ` (${b.label})` : ""}${b.always ? "" : ` — ${loc("WOIN.PoolBonus.Optional")}`}`;
    }));
    const statBonuses = () => list((sys.statBonuses ?? []).filter(b => b.value).map(b =>
      `${loc(WOIN.statBonusTargets[b.stat])} ${b.value > 0 ? "+" : ""}${b.value}`
      + `${b.damageType ? ` (${loc(WOIN.damageTypes[b.damageType] ?? b.damageType)})` : ""}${b.label ? ` (${b.label})` : ""}`));
    const damageBonuses = () => list((sys.damageBonuses ?? []).filter(b => b.dice || b.flat).map(b => {
      const amount = [b.dice ? `+${b.dice}d6` : "", b.flat ? `${b.flat > 0 ? "+" : ""}${b.flat}` : ""].filter(p => p).join(" ");
      return `${amount}${b.label ? ` (${b.label})` : ""}${b.always ? "" : ` — ${loc("WOIN.PoolBonus.Optional")}`}`;
    }));
    const resist = () => {
      add("WOIN.Resist.Vulnerable", list((sys.vulnerabilities ?? []).map(v => `${loc(WOIN.damageTypes[v.type])} ${v.dice}d6`)));
      add("WOIN.Resist.Immune", list([...(sys.immunities?.damage ?? []).map(k => loc(WOIN.damageTypes[k])),
      ...(sys.immunities?.conditions ?? []).map(k => loc(`WOIN.Condition.${k}.name`))]));
    };
    const physical = () => {
      add("WOIN.Item.Cost", sys.cost);
      add("WOIN.Item.Weight", sys.weight || "");
      add("WOIN.Item.Quantity", sys.quantity !== 1 ? sys.quantity : "");
    };
    const grants = () => {
      add("WOIN.Item.AttributeGrants", list([sys.attributesLabel, ...sys.attributes.choices.map(g =>
        game.i18n.format("WOIN.Item.ChoiceSummary", {
          count: g.count, amount: g.amount,
          options: g.options.size ? Array.from(g.options, k => loc(WOIN.attributeAbbreviations[k])).join("/") : loc("WOIN.Item.AnyAttribute")
        }))]));
      const skills = sys.skills.any ? loc("WOIN.Item.SkillAny") : sys.skills.options.join(", ");
      add("WOIN.Item.SkillOptions", skills ? `${skills} (${game.i18n.format("WOIN.Item.ChooseN", { n: sys.skills.count })})` : "");
      add("WOIN.Item.GrantedExploits", list((context.linkedGranted ?? []).map(l => l.name)));
      const options = context.linkedOptions ?? [];
      if (options.length || sys.exploits.universal) {
        add("WOIN.Item.ExploitOptions", game.i18n.format(sys.exploits.universal ? "WOIN.Item.ExploitOptionsSummaryUniversal"
          : "WOIN.Item.ExploitOptionsSummary", { count: sys.exploits.count, n: options.length }));
      }
    };
    switch (this.document.type) {
      case "skill":
        add("WOIN.Item.Categories", sys.categoriesLabel);
        add("WOIN.Item.Attribute", sys.attribute ? loc(WOIN.attributes[sys.attribute]) : loc("WOIN.Item.AttributeWhenRolling"));
        if (this.document.actor) add("WOIN.Sheet.Rank", sys.rank);
        break;
      case "exploit":
        add("WOIN.Item.ExploitType", loc(WOIN.exploitTypes[sys.exploitType]));
        add("WOIN.Item.Prerequisites", sys.prerequisites);
        add("WOIN.Item.GrantsCreatureType", sys.creatureType);
        if (sys.repeatable) add("WOIN.Item.Repeatable", loc("Yes"));
        add("WOIN.Secret.Grants", secretGrantsSummary(sys.secrets));
        if (sys.attack.enabled) {
          const a = sys.attack;
          add("WOIN.ExploitAttack.Title", [loc(WOIN.weaponTypes[a.weaponType]),
          `${a.dice !== null ? `${a.dice}d6` : `${loc(WOIN.attributeAbbreviations[a.attribute])}${a.skill ? ` + ${a.skill}` : ""}`} vs. ${loc(`WOIN.Defense.${a.defense}`)}`,
          [a.damage, a.types.map(t => loc(WOIN.damageTypes[t])).join("/")].filterJoin(" "),
          a.range ? `${loc("WOIN.Item.Range")} ${a.range}` : ""].filterJoin("; "));
        }
        add("WOIN.PoolBonus.Title", poolBonuses());
        add("WOIN.StatBonus.Title", statBonuses());
        add("WOIN.DamageBonus.Title", damageBonuses());
        resist();
        break;
      case "heritage":
        add("WOIN.Item.SizeType", [sys.sizeNote || loc(WOIN.sizes[sys.size]), sys.creatureType].filterJoin("; "));
        grants();
        add("WOIN.Actor.Age", game.i18n.format("WOIN.Item.AgeSummary", { young: sys.age.young ?? "—", old: sys.age.old ?? "—" }));
        break;
      case "career":
        if (sys.origin) add("WOIN.Item.Origin", loc("Yes"));
        add("WOIN.Item.Time", sys.time);
        add("WOIN.Item.Prerequisites", sys.prerequisites);
        if (this.document.actor) {
          add("WOIN.Sheet.Grade", sys.grade);
          add("WOIN.Age.Years", sys.years.length ? `${sys.totalYears} (${sys.years.join(", ")})` : "—");
        }
        grants();
        break;
      case "weapon":
        add("WOIN.Item.WeaponType", [loc(WOIN.weaponTypes[sys.weaponType]), sys.size ? loc(WOIN.weaponSizes[sys.size]) : ""].filterJoin(", "));
        add("WOIN.Sheet.Skill", sys.skill);
        add("WOIN.Item.Damage", sys.damageLabel);
        add("WOIN.Item.Special", sys.special || sys.traitsLabel);
        add("WOIN.Item.Range", sys.range);
        add("WOIN.Item.QualityDice", sys.qualityDice ? `+${sys.qualityDice}d6` : "");
        physical();
        break;
      case "spell": {
        add("WOIN.Spell.Cost", `${sys.cost.total} MP (${game.i18n.format("WOIN.Spell.DifficultyLine", { difficulty: sys.cost.difficulty })})`);
        add("WOIN.Spell.Formula", [...sys.skills.map(k => WOIN.magicSkills[k]?.verb), ...sys.secrets].filterJoin(" "));
        add("WOIN.Spell.Duration", `${SPELL_TABLE.duration[sys.duration] ?? ""}${sys.contingency ? ` (${loc("WOIN.Spell.Contingency")})` : ""}`);
        add("WOIN.Spell.Range", SPELL_TABLE.range[sys.range]);
        add("WOIN.Spell.Area", `${SPELL_TABLE.area[sys.area]}${sys.discerning ? ` (${loc("WOIN.Spell.Discerning")})` : ""}`);
        add("WOIN.Spell.CastingTime", SPELL_TABLE.castingTime[sys.castingTime]);
        add("WOIN.Spell.Step.Effects", list(sys.enhancements.map(e => e.name + (e.damageType ? `, ${loc(WOIN.damageTypes[e.damageType])}` : "") + (e.note ? ` (${e.note})` : ""))));
        add("WOIN.Spell.Step.Conditions", list(sys.conditions.map(c => `${loc(`WOIN.Condition.${c.key}.name`)}${c.severe ? ` (${loc("WOIN.ConditionStage.2")})` : ""}${c.persistent ? `, ${loc("WOIN.Spell.Persistent")}` : ""}`)));
        if (sys.target.unwilling) add("WOIN.Spell.Unwilling", loc(`WOIN.Defense.${sys.target.defense}`));
        break;
      }
      case "equipment":
        add("WOIN.Item.Category", loc(WOIN.equipmentCategories[sys.category]));
        add("WOIN.Item.ArmorType", sys.armorType ? loc(WOIN.armorTypes[sys.armorType]) : "");
        add("WOIN.StatBonus.Title", statBonuses());
        add("WOIN.PoolBonus.Title", poolBonuses());
        add("WOIN.DamageBonus.Title", damageBonuses());
        resist();
        add("WOIN.Item.Ineffective", sys.ineffective);
        physical();
        break;
    }
    return lines;
  }

  #selectorOptions() {
    const options = Object.entries(WOIN.poolBonusSelectors).map(([value, label]) => ({ value, label: game.i18n.localize(label) }));
    for (const [key, label] of Object.entries(WOIN.attributes)) {
      options.push({ value: `attr:${key}`, label: `${game.i18n.localize("WOIN.PoolBonus.Selector.attribute")}: ${game.i18n.localize(label)}` });
    }
    options.push({ value: "skill:", label: game.i18n.localize("WOIN.PoolBonus.Selector.skill") });
    return options;
  }

  async #resolveLinks(uuids) {
    return Promise.all(Array.from(uuids, async uuid => {
      const doc = await fromUuid(uuid);
      return {
        uuid, name: doc?.name ?? game.i18n.localize("WOIN.Sheet.MissingLink"), img: doc?.img, missing: !doc,
        setting: doc?.system?.source?.setting
      };
    }));
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.classList.toggle("locked", !this.editMode);
    if (!this.editMode) return;
    for (const zone of this.element.querySelectorAll("[data-drop-target]")) {
      zone.addEventListener("dragover", event => event.preventDefault());
      zone.addEventListener("drop", this.#onDropLink.bind(this));
    }
  }

  /** @override */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const groups = foundry.utils.getProperty(data, "system.attributes.choices");
    if (groups) {
      for (const g of Object.values(groups)) {
        if (!g.optionFlags) continue;
        g.options = Object.keys(g.optionFlags).filter(k => g.optionFlags[k]);
        delete g.optionFlags;
      }
    }
    const splitList = text => String(text ?? "").split(",").map(t => t.trim()).filter(t => t);
    const categories = foundry.utils.getProperty(data, "system.categoriesText");
    if (categories !== undefined) {
      data.system.categories = splitList(categories).map(c => c.replace(/^\[|\]$/g, "").toLowerCase());
      delete data.system.categoriesText;
    }
    for (const key of ["granted", "options"]) {
      const text = foundry.utils.getProperty(data, `system.secrets.${key}Text`);
      if (text === undefined) continue;
      data.system.secrets[key] = splitList(text);
      delete data.system.secrets[`${key}Text`];
    }
    const secretCategories = foundry.utils.getProperty(data, "system.secrets.categoryFlags");
    if (secretCategories) {
      data.system.secrets.categories = Object.keys(secretCategories).filter(k => secretCategories[k]);
      delete data.system.secrets.categoryFlags;
    }
    const skillOptions = foundry.utils.getProperty(data, "system.skills.optionsText");
    if (skillOptions !== undefined) {
      data.system.skills.options = splitList(skillOptions);
      delete data.system.skills.optionsText;
    }
    const flags = foundry.utils.getProperty(data, "system.traitFlags");
    if (flags) {
      const values = foundry.utils.getProperty(data, "system.traitValues") ?? {};
      data.system.traits = Object.keys(flags).filter(k => flags[k]).map(key => ({ key, value: String(values[key] ?? "").trim() }));
      delete data.system.traitFlags;
      delete data.system.traitValues;
    }
    for (const path of ["system.poolBonuses", "system.damageBonuses"]) {
      const bonuses = foundry.utils.getProperty(data, path);
      if (!bonuses) continue;
      for (const b of Object.values(bonuses)) {
        if (b.selector === "skill:" && b.skillName) b.selector = `skill:${b.skillName.trim()}`;
        delete b.skillName;
      }
    }
    return data;
  }

  async #onDropLink(event) {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget.dataset.dropTarget;
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data.type !== "Item") return;
    const doc = await fromUuid(data.uuid);
    if (doc?.type !== "exploit") {
      ui.notifications.warn(game.i18n.localize("WOIN.Warning.ExploitsOnly"));
      return;
    }
    if (doc.parent) {
      ui.notifications.warn(game.i18n.localize("WOIN.Warning.NoEmbeddedLinks"));
      return;
    }
    if (target.endsWith("Exploit")) {
      return this.document.update({ [target]: doc.uuid });
    }
    const current = new Set(foundry.utils.getProperty(this.document, target));
    current.add(doc.uuid);
    return this.document.update({ [target]: Array.from(current) });
  }

  static #onRemoveLinked(event, target) {
    const field = target.closest("[data-drop-target]").dataset.dropTarget;
    const uuid = target.closest("[data-uuid]").dataset.uuid;
    if (field.endsWith("Exploit")) return this.document.update({ [field]: null });
    const current = new Set(foundry.utils.getProperty(this.document, field));
    current.delete(uuid);
    return this.document.update({ [field]: Array.from(current) });
  }

  static async #onOpenLinked(event, target) {
    const doc = await fromUuid(target.closest("[data-uuid]").dataset.uuid);
    doc?.sheet.render(true);
  }

  static #onAddPoolBonus() {
    const bonuses = this.document.system.toObject().poolBonuses;
    bonuses.push({ selector: "all", dice: 1, label: "" });
    return this.document.update({ "system.poolBonuses": bonuses });
  }

  static #onRemovePoolBonus(event, target) {
    const index = Number(target.closest("[data-index]").dataset.index);
    const bonuses = this.document.system.toObject().poolBonuses;
    bonuses.splice(index, 1);
    return this.document.update({ "system.poolBonuses": bonuses });
  }

  static #onAddDamage() {
    const damage = this.document.system.toObject().damage;
    damage.push({ label: "", formula: "", types: damage.at(-1)?.types ?? [] });
    return this.document.update({ "system.damage": damage });
  }

  static #onRemoveDamage(event, target) {
    const index = Number(target.closest("[data-index]").dataset.index);
    const damage = this.document.system.toObject().damage;
    damage.splice(index, 1);
    return this.document.update({ "system.damage": damage });
  }

  static #onAddStatBonus() {
    const bonuses = this.document.system.toObject().statBonuses;
    bonuses.push({ stat: "carry", value: 0, label: "" });
    return this.document.update({ "system.statBonuses": bonuses });
  }

  static #onRemoveStatBonus(event, target) {
    const index = Number(target.closest("[data-index]").dataset.index);
    const bonuses = this.document.system.toObject().statBonuses;
    bonuses.splice(index, 1);
    return this.document.update({ "system.statBonuses": bonuses });
  }

  static #onAddChoiceGroup() {
    const choices = this.document.system.toObject().attributes.choices;
    choices.push({ count: 1, amount: 1, options: [], distinct: true });
    return this.document.update({ "system.attributes.choices": choices });
  }

  static #onRemoveChoiceGroup(event, target) {
    const index = Number(target.closest("[data-index]").dataset.index);
    const choices = this.document.system.toObject().attributes.choices;
    choices.splice(index, 1);
    return this.document.update({ "system.attributes.choices": choices });
  }

  static #onAddDamageBonus() {
    const bonuses = this.document.system.toObject().damageBonuses;
    bonuses.push({ selector: "attack", dice: 1, flat: 0, label: "", always: false });
    return this.document.update({ "system.damageBonuses": bonuses });
  }

  static #onRemoveDamageBonus(event, target) {
    const bonuses = this.document.system.toObject().damageBonuses;
    bonuses.splice(Number(target.closest("[data-index]").dataset.index), 1);
    return this.document.update({ "system.damageBonuses": bonuses });
  }

  static #onAddVulnerability() {
    const list = this.document.system.toObject().vulnerabilities;
    list.push({ type: "heat", dice: 1 });
    return this.document.update({ "system.vulnerabilities": list });
  }

  static #onRemoveVulnerability(event, target) {
    const list = this.document.system.toObject().vulnerabilities;
    list.splice(Number(target.closest("[data-index]").dataset.index), 1);
    return this.document.update({ "system.vulnerabilities": list });
  }

  static async #onOpenSpellBuilder() {
    const { SpellBuilder } = await import("../apps/spell-builder.mjs");
    new SpellBuilder({ spell: this.document }).render({ force: true });
  }
}

function selectorRow(b, index) {
  const isSkill = b.selector.startsWith("skill:");
  return { ...b, index, selectValue: isSkill ? "skill:" : b.selector, isSkill, skillName: isSkill ? b.selector.slice(6) : "" };
}

function secretGrantsSummary(grant) {
  const loc = k => game.i18n.localize(k);
  const choice = grant.count ? game.i18n.format("WOIN.Secret.ChooseN", {
    n: grant.count,
    from: grant.options.length ? grant.options.join(", ")
      : (grant.categories.size ? [...grant.categories].map(c => loc(WOIN.secretCategories[c])).join(", ") : loc("WOIN.Secret.AnySecret"))
  }) : "";
  return [grant.granted.join(", "), choice].filterJoin("; ");
}
