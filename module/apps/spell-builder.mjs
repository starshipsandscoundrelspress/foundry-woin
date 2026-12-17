import { WOIN } from "../config.mjs";
import { DAMAGING_ENHANCEMENTS, SPELL_TABLE, SKILL_CONDITIONS, enhancementCost, secretDamageTypes, spellCost } from "../spell-cost.mjs";

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;

let enhancementData = null;

export async function getSpellEnhancements() {
  enhancementData ??= fetch("systems/woin/data/spell-enhancements.json").then(r => r.json()).catch(err => {
    console.error("woin | Failed to load spell enhancements", err);
    return [];
  });
  return enhancementData;
}

function blankSpell() {
  return {
    name: game.i18n.localize("WOIN.Spell.New"), description: "", skills: [], secrets: [], duration: 0, range: 0, area: 0,
    castingTime: 0, contingency: false, contingencyTrigger: "", discerning: false, conditions: [], enhancements: [],
    target: { unwilling: false, defense: "ranged" }
  };
}

export class SpellBuilder extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {Actor} [options.actor]  The caster (for skills, secrets, MAG and MP)
   * @param {Item} [options.spell]   An existing spell to edit
   */
  constructor({ actor = null, spell = null, ...options } = {}) {
    super(options);
    this.actor = actor ?? spell?.actor ?? null;
    this.spell = spell;
    this.design = spell ? { name: spell.name, ...foundry.utils.deepClone(spell.system._source) } : blankSpell();
    this.pickSkill = "";
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["woin", "woin-spell-builder"],
    window: { title: "WOIN.Spell.BuilderTitle", icon: "fa-solid fa-wand-sparkles", resizable: true },
    position: { width: 760, height: 720 },
    form: { handler: SpellBuilder.#onChange, submitOnChange: true, closeOnSubmit: false },
    actions: {
      addEnhancement: SpellBuilder.#onAddEnhancement,
      removeEnhancement: SpellBuilder.#onRemoveEnhancement,
      addCondition: SpellBuilder.#onAddCondition,
      removeCondition: SpellBuilder.#onRemoveCondition,
      save: SpellBuilder.#onSave
    }
  };

  static PARTS = {
    builder: { template: "systems/woin/templates/apps/spell-builder.hbs", scrollable: [".builder-steps"] }
  };

  /** @override */
  async _prepareContext(options) {
    const state = this.design;
    const enhancements = await getSpellEnhancements();
    const sys = this.actor?.system;
    const loc = k => game.i18n.localize(k);
    const rows = (column, unit = "MP") => SPELL_TABLE[column].flatMap((label, mp) => (label === null ? []
      : [{
        value: mp, label: column === "castingTime" ? (mp ? `${label} (−${mp} MP)` : label) : `${label} (${mp} ${unit})`,
        selected: mp === state[column]
      }]));

    const special = new Set(["Conditions", "Contingency", "Discerning", "Additional Skills or Secrets"]);
    const skillsForList = ["general", ...state.skills];
    const available = skillsForList.map(skill => ({
      skill,
      label: skill === "general" ? loc("WOIN.Spell.General") : (WOIN.magicSkills[skill]?.verb ?? skill),
      options: enhancements.filter(e => (e.skill === skill) && !(skill === "general" && special.has(e.name)))
        .map(e => ({
          id: e.id, label: `${e.group ? `${e.group}: ` : ""}${e.name} — ${e.costText || loc("WOIN.Spell.Free")}`,
          selected: e.id === this.pickSkill
        }))
    })).filter(g => g.options.length);

    const cost = spellCost(state);
    const byId = new Map(enhancements.map(e => [e.id, e]));
    const knownSecrets = ["Self", ...(sys?.secrets ?? []).map(x => x.name)];
    const secretOptions = [...new Set([...knownSecrets, ...state.secrets])].map(name => ({
      name, selected: state.secrets.includes(name), known: knownSecrets.includes(name)
    }));
    const suggested = [...new Set(state.skills.flatMap(k => SKILL_CONDITIONS[k] ?? []))];
    const mag = sys?.attributes.mag.value ?? null;
    const fromSecrets = secretDamageTypes(state.secrets, WOIN.secretDamageTypes)
      .map(t => loc(WOIN.damageTypes[t])).join(", ") || loc("WOIN.Spell.DamageTypeNone");
    const damageTypeOptions = selected => [
      { value: "", label: game.i18n.format("WOIN.Spell.DamageTypeFromSecret", { type: fromSecrets }), selected: !selected },
      ...Object.entries(WOIN.damageTypes).map(([value, label]) => ({ value, label: loc(label), selected: value === selected }))
    ];

    return {
      state,
      actor: this.actor,
      skillOptions: Object.entries(WOIN.magicSkills).map(([key, s]) => {
        const skill = this.actor?.getSkill(s.skill);
        return { key, verb: s.verb, name: s.skill, selected: state.skills.includes(key), dice: skill?.system.dice ?? 0, has: !!skill };
      }),
      secretOptions,
      unknownSecrets: state.secrets.filter(x => !knownSecrets.includes(x)),
      unknownSecretsText: state.secrets.filter(x => !knownSecrets.includes(x)).join(", "),
      durations: rows("duration"), ranges: rows("range"), areas: rows("area"), castingTimes: rows("castingTime"),
      available,
      added: state.enhancements.map((e, index) => {
        const def = byId.get(e.id);
        return {
          ...e, index, mp: enhancementCost(e.cost, e), costText: def?.costText ?? "", group: def?.group ?? "",
          description: def?.description ?? "", type: e.cost?.type,
          choiceOptions: (e.cost?.options ?? []).map((mp, i) => ({ value: i, label: `${mp} MP`, selected: i === e.choice })),
          damageTypeOptions: DAMAGING_ENHANCEMENTS.has(e.name) ? damageTypeOptions(e.damageType) : null,
          skillLabel: e.skill === "general" ? loc("WOIN.Spell.General") : (WOIN.magicSkills[e.skill]?.verb ?? e.skill)
        };
      }),
      conditionRows: state.conditions.map((c, index) => ({
        ...c, index, mp: (c.severe ? 4 : 2) * (c.persistent ? 2 : 1),
        options: this.#conditionOptions(suggested, c.key)
      })),
      defenses: Object.keys(WOIN.defenses).map(k => ({ value: k, label: loc(`WOIN.Defense.${k}`), selected: state.target.defense === k })),
      cost,
      mag,
      mp: sys?.power.mp.value ?? null,
      overMagic: (mag !== null) && (cost.total > mag),
      overMP: sys && (cost.total > sys.power.mp.value),
      contingencyDuration: state.contingency ? Math.ceil(state.duration / 2) : state.duration
    };
  }

  #conditionOptions(suggested, selected) {
    const label = k => game.i18n.localize(`WOIN.Condition.${k}.name`);
    const others = Object.keys(WOIN.conditions).filter(k => !suggested.includes(k));
    return [
      ...suggested.map(k => ({ value: k, label: label(k), selected: k === selected, suggested: true })),
      ...others.map(k => ({ value: k, label: label(k), selected: k === selected }))
    ];
  }

  static async #onChange(event, form, formData) {
    this.#readForm(formData);
    const field = event?.target;
    const text = (field instanceof HTMLTextAreaElement)
      || ((field instanceof HTMLInputElement) && (field.type === "text") && (field.name !== "extraSecret"));
    // A field also loses focus when a button is pressed; the button's action re-renders (or closes) itself.
    if (text) return;
    if (this.#pressing) this.#renderSkipped = true;
    else this.render();
  }

  #pressing = false;

  #renderSkipped = false;

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("pointerdown", event => {
      this.#pressing = !!event.target.closest("[data-action]");
    }, { capture: true });
    // After the click has been handled, catch up on a held-back render (e.g. the pointer was dragged off the button).
    this.element.addEventListener("pointerup", () => setTimeout(() => {
      this.#pressing = false;
      if (this.#renderSkipped && this.rendered) this.render();
      this.#renderSkipped = false;
    }), { capture: true });
  }

  #readForm(formData) {
    const data = foundry.utils.expandObject(formData.object);
    const s = this.design;
    s.name = data.name ?? s.name;
    s.description = data.description ?? s.description;
    s.skills = Object.entries(data.skill ?? {}).filter(([, v]) => v).map(([k]) => k);
    const secrets = Object.entries(data.secret ?? {}).filter(([, v]) => v).map(([k]) => k);
    const extra = String(data.extraSecret ?? "").trim();
    if (extra && !secrets.includes(extra)) secrets.push(extra);
    s.secrets = secrets;
    for (const key of ["duration", "range", "area", "castingTime"]) s[key] = Number(data[key]) || 0;
    s.contingency = !!data.contingency;
    s.contingencyTrigger = data.contingencyTrigger ?? "";
    s.discerning = !!data.discerning;
    s.target = { unwilling: !!data.target?.unwilling, defense: data.target?.defense ?? s.target.defense };
    for (const [i, e] of Object.entries(data.enhancements ?? {})) {
      const row = s.enhancements[Number(i)];
      if (!row) continue;
      row.units = Math.max(0, Number(e.units) || 0);
      row.choice = Math.max(0, Number(e.choice) || 0);
      row.manual = Math.max(0, Number(e.manual) || 0);
      row.damageType = e.damageType ?? row.damageType;
      row.note = e.note ?? row.note;
    }
    for (const [i, c] of Object.entries(data.conditions ?? {})) {
      const row = s.conditions[Number(i)];
      if (!row) continue;
      row.key = c.key ?? row.key;
      row.severe = !!c.severe;
      row.persistent = !!c.persistent;
    }
    this.pickSkill = data.pick ?? "";
  }

  static async #onAddEnhancement(event, target) {
    const id = this.element.querySelector('[name="pick"]')?.value;
    const def = (await getSpellEnhancements()).find(e => e.id === id);
    if (!def) return;
    this.design.enhancements.push({
      id: def.id, name: def.name, skill: def.skill, cost: def.cost,
      units: ["dice", "perUnit"].includes(def.cost.type) ? 1 : 0, choice: 0, manual: 0, damageType: "", note: ""
    });
    this.render();
  }

  static #onRemoveEnhancement(event, target) {
    this.design.enhancements.splice(Number(target.closest("[data-index]").dataset.index), 1);
    this.render();
  }

  static #onAddCondition() {
    const key = this.design.skills.flatMap(k => SKILL_CONDITIONS[k] ?? [])[0] ?? Object.keys(WOIN.conditions)[0];
    this.design.conditions.push({ key, severe: false, persistent: false });
    this.render();
  }

  static #onRemoveCondition(event, target) {
    this.design.conditions.splice(Number(target.closest("[data-index]").dataset.index), 1);
    this.render();
  }

  static async #onSave() {
    if (this.form) this.#readForm(new foundry.applications.ux.FormDataExtended(this.form));
    const { name, ...system } = this.design;
    if (!system.skills.length || (!system.secrets.length && !system.skills.includes("illusion"))) {
      ui.notifications.warn(game.i18n.localize("WOIN.Spell.NeedsSkillAndSecret"));
      return;
    }
    if (this.spell) await this.spell.update({ name, system });
    else if (this.actor) {
      const [created] = await this.actor.createEmbeddedDocuments("Item", [{ name, type: "spell", img: "icons/svg/fire.svg", system }]);
      this.spell = created;
    }
    else {
      this.spell = await Item.implementation.create({ name, type: "spell", img: "icons/svg/fire.svg", system });
    }
    ui.notifications.info(game.i18n.format("WOIN.Spell.Saved", { name, mp: spellCost(system).total }));
    this.close();
  }
}
