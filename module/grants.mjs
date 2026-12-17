import { WOIN } from "./config.mjs";
import { isSettingEnabled } from "./sources.mjs";

const { DialogV2 } = foundry.applications.api;
const renderTemplate = (...args) => foundry.applications.handlebars.renderTemplate(...args);

/**
 * Apply the grants of a heritage or career that was just added to an actor (or gained grades).
 * @param {Item} item       The embedded heritage or career
 * @param {number[]} grades The grades being gained, e.g. [1] or [2, 3]. Heritages always pass [1].
 * @param {object} [options]
 * @param {boolean} [options.attributes=true]  Prompt for attribute choices (only done once per item)
 */
export async function applyGrants(item, grades, { attributes = true } = {}) {
  const actor = item.actor;
  if (!actor || !grades.length) return;

  if (attributes && item.system.attributes.choices.some(g => g.count > 0)) {
    const chosen = await promptAttributeChoices(item);
    if (chosen?.length) await item.update({ "system.attributes.chosen": chosen });
  }

  const skillGrades = item.type === "heritage" ? [1] : grades;
  if (item.system.skills.count > 0) {
    for (const grade of skillGrades) {
      const picks = await promptSkillChoices(item, { grade });
      if (picks?.length) await grantSkills(item, picks, grade);
    }
  }

  const toCreate = [];
  if (grades.includes(1)) {
    for (const uuid of item.system.exploits.granted) {
      const doc = await fromUuid(uuid);
      if (doc) toCreate.push(grantData(doc, item, 1));
    }
  }

  const owned = new Set(actor.itemTypes.exploit.map(e => e.name));
  for (const name of toCreate.map(d => d.name)) owned.add(name);
  const hasOptions = item.system.exploits.options.size || item.system.exploits.universal;
  for (const grade of grades) {
    if (!item.system.exploits.count || !hasOptions) break;
    const picks = await promptExploitChoice(item, { grade, owned });
    for (const doc of picks) {
      toCreate.push(grantData(doc, item, grade));
      owned.add(doc.name);
    }
    if (item.type === "heritage") break;
  }
  if (toCreate.length) await actor.createEmbeddedDocuments("Item", toCreate);
}

/**
 * Remove everything an item granted: exploits, skill ranks, and its contribution to age.
 * @param {Item} item  The heritage or career being deleted
 */
export async function removeGrants(item) {
  const actor = item.actor;
  const ids = actor.items.filter(i => i.getFlag("woin", "grantedBy") === item.id).map(i => i.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
  await revokeSkills(actor, item.system.skills.ledger);
}

/**
 * A career's grade was reduced: remove exploits and skill ranks from the lost grades and the years spent in them.
 * @param {Item} career
 * @param {number} grade  The new grade
 */
export async function revokeGrades(career, grade) {
  const actor = career.actor;
  const ids = actor.items.filter(i => (i.getFlag("woin", "grantedBy") === career.id)
    && ((i.getFlag("woin", "grade") ?? 1) > grade)).map(i => i.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);

  const ledger = career.system.skills.ledger;
  const lost = ledger.filter(e => e.grade > grade);
  if (lost.length) {
    await revokeSkills(actor, lost);
    await career.update({ "system.skills.ledger": ledger.filter(e => e.grade <= grade) });
  }

  const years = career.system.years;
  if (!career.system.yearsManual && (years.length > grade)) await career.update({ "system.years": years.slice(0, grade) });
}

/**
 * Roll the time spent in a number of grades of a career.
 * @param {Item} career
 * @param {number} count
 * @returns {Promise<{years: number[], rolls: Roll[]}>}
 */
export async function rollGradeYears(career, count) {
  const years = [];
  const rolls = [];
  const formula = career.system.time || "0";
  for (let i = 0; i < count; i++) {
    const roll = await new Roll(formula).evaluate();
    rolls.push(roll);
    years.push(Math.max(0, roll.total));
  }
  return { years, rolls };
}

async function compendiumSkills() {
  const pack = game.packs.get(WOIN.packs.skill);
  if (!pack) return [];
  const index = await pack.getIndex({ fields: ["system.categories"] });
  return index.filter(e => e.type === "skill").map(e => ({
    name: e.name, uuid: e.uuid ?? pack.getUuid(e._id), categories: e.system?.categories ?? []
  }));
}

/**
 * Add one rank to each picked skill, creating skills the actor doesn't have (from the compendium when it has one of
 * that name), and record the grant on the item so it can be undone.
 * @param {Item} item
 * @param {{name: string, category?: string}[]} picks
 * @param {number} grade
 */
export async function grantSkills(item, picks, grade) {
  const actor = item.actor;
  const known = await compendiumSkills();
  const ledger = item.system.toObject().skills.ledger;
  for (const pick of picks) {
    const existing = actor.getSkill(pick.name);
    if (existing) {
      await existing.update({ "system.rank": existing.system.rank + 1 });
      ledger.push({ grade, name: existing.name, created: false });
      continue;
    }
    const entry = known.find(k => k.name.toLowerCase() === pick.name.toLowerCase());
    let data;
    if (entry) {
      data = (await fromUuid(entry.uuid)).toObject();
      delete data._id;
    }
    else data = { name: pick.name, type: "skill", system: { categories: pick.category ? [pick.category] : [] } };
    foundry.utils.setProperty(data, "system.rank", 1);
    const [created] = await actor.createEmbeddedDocuments("Item", [data]);
    ledger.push({ grade, name: created.name, created: true });
  }
  await item.update({ "system.skills.ledger": ledger });
}

async function revokeSkills(actor, entries) {
  for (const entry of entries) {
    const skill = actor.getSkill(entry.name);
    if (!skill) continue;
    const rank = Math.max(0, skill.system.rank - 1);
    if ((rank === 0) && entry.created) await skill.delete();
    else await skill.update({ "system.rank": rank });
  }
}

/**
 * Ask which skills to take. Named skills can be picked directly; a [category] offers the skills in that category or
 * a new skill of the player's choosing.
 * @param {Item} item
 * @param {object} context
 * @param {number} context.grade
 * @returns {Promise<{name: string, category?: string}[]|null>}
 */
export async function promptSkillChoices(item, { grade }) {
  const known = await compendiumSkills();
  const skills = item.system.skills;
  const named = [];
  const categories = [];
  for (const token of skills.options) {
    const m = token.match(/^\[(.+)\]$/);
    if (m) categories.push(m[1].trim().toLowerCase());
    else named.push(token.replace(/\.$/, "").trim());
  }
  if (item.type === "career") for (const s of WOIN.defensiveSkills) if (!named.includes(s)) named.push(s);

  const groups = [];
  if (named.length) groups.push({ label: game.i18n.localize("WOIN.Grants.ListedSkills"), options: named.map(n => ({ value: n, label: n })) });
  for (const cat of categories) {
    const inCategory = known.filter(k => k.categories.includes(cat)).map(k => ({ value: k.name, label: k.name }));
    groups.push({
      label: `[${cat}]`,
      options: [...inCategory, { value: `custom:${cat}`, label: game.i18n.format("WOIN.Grants.CustomInCategory", { category: cat }) }]
    });
  }
  if (skills.any || !groups.length) {
    groups.push({
      label: game.i18n.localize("WOIN.Grants.AnySkill"),
      options: [...known.map(k => ({ value: k.name, label: k.name })), { value: "custom:", label: game.i18n.localize("WOIN.Grants.CustomSkill") }]
    });
  }
  const count = skills.count;
  const content = await renderTemplate("systems/woin/templates/dialog/choose-skills.hbs", {
    count, groups, rows: Array.from({ length: count }, (_, i) => i), isCareer: item.type === "career", grade
  });
  const title = item.type === "career"
    ? game.i18n.format("WOIN.Grants.ChooseSkillsCareerTitle", { name: item.name, grade })
    : game.i18n.format("WOIN.Grants.ChooseSkillsTitle", { name: item.name });

  const result = await DialogV2.wait({
    window: { title },
    position: { width: 460 },
    classes: ["woin", "woin-choice-dialog"],
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      const button = dialog.element.querySelector('button[data-action="ok"]');
      const refresh = () => {
        const picks = readSkillPicks(form, count);
        for (const row of form.querySelectorAll("[data-pick]")) {
          const custom = row.querySelector("select").value.startsWith("custom:");
          row.querySelector(".custom-skill").classList.toggle("hidden", !custom);
        }
        const names = picks.map(p => p?.name.toLowerCase());
        const valid = picks.every(p => p?.name) && (new Set(names).size === names.length);
        if (button) button.disabled = !valid;
      };
      form.addEventListener("input", refresh);
      form.addEventListener("change", refresh);
      refresh();
    },
    buttons: [{
      action: "ok", label: "WOIN.Grants.Confirm", icon: "fa-solid fa-check", default: true,
      callback: (event, button) => readSkillPicks(button.form, count)
    }, {
      action: "skip", label: "WOIN.Grants.Skip", icon: "fa-solid fa-xmark", callback: () => null
    }]
  });
  return Array.isArray(result) ? result : null;
}

function readSkillPicks(form, count) {
  return Array.from({ length: count }, (_, i) => {
    const value = form.querySelector(`[name="pick-${i}"]`)?.value ?? "";
    if (!value) return null;
    if (value.startsWith("custom:")) {
      const name = form.querySelector(`[name="custom-${i}"]`)?.value.trim();
      return name ? { name, category: value.slice(7) || undefined } : null;
    }
    return { name: value };
  });
}

/**
 * Ask for each attribute choice group in turn, e.g. Human's "+2 to any attribute" then "+1 to one other".
 * @param {Item} item
 * @returns {Promise<{key: string, amount: number}[]|null>}
 */
export async function promptAttributeChoices(item) {
  const chosen = [];
  for (const group of item.system.attributes.choices) {
    if (group.count <= 0) continue;
    let keys = group.options.size ? Array.from(group.options) : Object.keys(WOIN.attributes);
    if (group.distinct) keys = keys.filter(k => !chosen.some(c => c.key === k));
    const count = Math.min(group.count, keys.length);
    if (!count) continue;
    const content = await renderTemplate("systems/woin/templates/dialog/choose-attributes.hbs", {
      count, amount: group.amount,
      attributes: keys.map(k => ({ key: k, label: game.i18n.localize(WOIN.attributes[k]), fixed: item.system.attributes.fixed[k] }))
    });
    const picks = await chooseN({ title: game.i18n.format("WOIN.Grants.ChooseAttributesTitle", { name: item.name }), content, count });
    if (!picks) return chosen.length ? chosen : null;
    for (const key of picks) chosen.push({ key, amount: group.amount });
  }
  return chosen;
}

function grantData(doc, item, grade) {
  const data = doc.toObject();
  delete data._id;
  foundry.utils.setProperty(data, "flags.woin.grantedBy", item.id);
  foundry.utils.setProperty(data, "flags.woin.grade", grade);
  foundry.utils.setProperty(data, "flags.woin.sourceUuid", doc.uuid);
  return data;
}

async function universalExploits() {
  const pack = game.packs.get(WOIN.packs.exploit);
  if (!pack) return [];
  const index = await pack.getIndex({ fields: ["system.exploitType"] });
  const ids = index.filter(e => e.system?.exploitType === "universal").map(e => e._id);
  if (!ids.length) return [];
  const docs = await pack.getDocuments({ _id__in: ids });
  return docs.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

async function describeExploits(docs, actor = null) {
  const TextEditor = foundry.applications.ux.TextEditor.implementation;
  return Promise.all(docs.map(async d => ({
    uuid: d.uuid,
    name: d.name,
    img: d.img,
    repeatable: d.system.repeatable,
    taken: actor?.itemTypes.exploit.filter(e => e.name === d.name).length ?? 0,
    prerequisites: d.system.prerequisites,
    setting: (d.system.source?.setting && (d.system.source.setting !== "universal"))
      ? game.i18n.localize(WOIN.settings[d.system.source.setting]) : null,
    description: await TextEditor.enrichHTML(d.system.description, { relativeTo: d })
  })));
}

/**
 * Ask the player which exploit(s) to take from a heritage or career's list, or (for careers) a universal exploit.
 * Options from disabled settings, and exploits the actor already has, are excluded.
 * @param {Item} item
 * @param {object} context
 * @param {number} context.grade
 * @param {Set<string>} context.owned  Names of exploits the actor already has
 * @returns {Promise<Item[]>}
 */
export async function promptExploitChoice(item, { grade, owned }) {
  // Repeatable exploits stay available after they've been taken.
  const allowed = d => isSettingEnabled(d.system.source?.setting) && (d.system.repeatable || !owned.has(d.name));
  const listed = (await Promise.all(Array.from(item.system.exploits.options, uuid => fromUuid(uuid)))).filter(d => d && allowed(d));
  const universal = item.system.exploits.universal ? (await universalExploits()).filter(allowed) : [];
  const available = [...listed, ...universal];
  if (!available.length) {
    ui.notifications.warn(game.i18n.format("WOIN.Grants.NoExploitsAvailable", { name: item.name }));
    return [];
  }
  const count = Math.min(item.system.exploits.count, available.length);
  const content = await renderTemplate("systems/woin/templates/dialog/choose-exploits.hbs", {
    count, grade, isCareer: item.type === "career",
    exploits: await describeExploits(listed, item.actor),
    universal: await describeExploits(universal, item.actor)
  });
  const title = item.type === "career"
    ? game.i18n.format("WOIN.Grants.ChooseExploitCareerTitle", { name: item.name, grade })
    : game.i18n.format("WOIN.Grants.ChooseExploitTitle", { name: item.name });
  const chosen = await chooseN({ title, content, count }) ?? [];
  return chosen.map(uuid => available.find(d => d.uuid === uuid)).filter(d => d);
}

let secretQueue = Promise.resolve();

function queueSecrets(fn) {
  secretQueue = secretQueue.then(fn).catch(err => console.error("woin | Secret grant failed", err));
  return secretQueue;
}

/**
 * Learn the secrets an exploit grants.
 * @param {Item} exploit  An exploit just added to an actor
 */
export function queueSecretGrants(exploit) {
  return queueSecrets(() => grantSecrets(exploit));
}

function secretCategory(name) {
  const lower = name.toLowerCase();
  return Object.entries(WOIN.commonSecrets).find(([, names]) => names.some(n => n.toLowerCase() === lower))?.[0];
}

async function grantSecrets(exploit) {
  const actor = exploit.actor;
  const grant = exploit.system.secrets;
  if (!actor || !actor.items.has(exploit.id) || (!grant.granted.length && !grant.count)) return;
  const current = actor.system.toObject().secrets;
  const known = new Set(["self", ...current.map(x => x.name.toLowerCase())]);
  const added = [];
  const learn = (name, category) => {
    if (known.has(name.toLowerCase())) return;
    known.add(name.toLowerCase());
    added.push({ name, category: category ?? secretCategory(name) ?? "element", grantedBy: exploit.id });
  };
  for (const name of grant.granted) learn(name);
  if (grant.count) {
    const picks = await promptSecretChoices(exploit, known);
    for (const value of picks) {
      const [category, name] = value.split(":");
      learn(name, category);
    }
  }
  if (!added.length) return;
  const secrets = [...current, ...added];
  // There's no general limit, but Arcane secret only works up to the LOG attribute.
  if (/^arcane secret$/i.test(exploit.name.trim()) && (secrets.length > actor.system.secretLimit)) {
    ui.notifications.warn(game.i18n.format("WOIN.Secret.OverLimit", { limit: actor.system.secretLimit }));
  }
  await actor.update({ "system.secrets": secrets });
  ui.notifications.info(game.i18n.format("WOIN.Secret.Granted", {
    name: actor.name, exploit: exploit.name,
    secrets: added.map(x => x.name).join(", ")
  }));
}

async function promptSecretChoices(exploit, known) {
  const grant = exploit.system.secrets;
  const unknown = n => !known.has(n.toLowerCase());
  let groups;
  if (grant.options.length) {
    groups = [{
      label: "WOIN.Secret.Options", options: grant.options.filter(unknown)
        .map(n => ({ value: `${secretCategory(n) ?? "element"}:${n}`, label: n }))
    }];
  } else {
    const categories = grant.categories.size ? [...grant.categories] : Object.keys(WOIN.secretCategories);
    groups = categories.filter(c => c !== "special").map(c => ({
      label: WOIN.secretCategories[c],
      options: (WOIN.commonSecrets[c] ?? []).filter(unknown).map(n => ({ value: `${c}:${n}`, label: n }))
    }));
  }
  const available = groups.reduce((n, g) => n + g.options.length, 0);
  const count = Math.min(grant.count, available);
  if (!count) {
    ui.notifications.warn(game.i18n.format("WOIN.Secret.NoneAvailable", { exploit: exploit.name }));
    return [];
  }
  const content = await renderTemplate("systems/woin/templates/dialog/choose-granted-secrets.hbs", { count, groups });
  const title = game.i18n.format("WOIN.Secret.ChooseGrantedTitle", { exploit: exploit.name });
  return await chooseN({ title, content, count }) ?? [];
}

/**
 * Forget the secrets an exploit granted.
 * @param {Item} exploit  An exploit being removed from an actor
 */
export function revokeSecrets(exploit) {
  const actor = exploit.actor;
  return queueSecrets(async () => {
    const secrets = actor.system.toObject().secrets;
    const kept = secrets.filter(x => x.grantedBy !== exploit.id);
    if (kept.length !== secrets.length) await actor.update({ "system.secrets": kept });
  });
}

/**
 * A dialog that requires exactly `count` checked boxes named "choice".
 * @returns {Promise<string[]|null>}  The checked values, or null if dismissed
 */
async function chooseN({ title, content, count }) {
  const result = await DialogV2.wait({
    window: { title },
    position: { width: 520 },
    classes: ["woin", "woin-choice-dialog"],
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const element = dialog.element;
      const boxes = element.querySelectorAll('input[name="choice"]');
      const button = element.querySelector('button[data-action="ok"]');
      const filter = element.querySelector("[data-choice-filter]");
      const refresh = () => {
        const checked = Array.from(boxes).filter(b => b.checked).length;
        for (const b of boxes) b.disabled = !b.checked && (checked >= count);
        if (button) button.disabled = checked !== count;
      };
      for (const b of boxes) b.addEventListener("change", refresh);
      // Long lists (e.g. universal exploits) can be filtered by name.
      filter?.addEventListener("input", () => {
        const q = filter.value.trim().toLowerCase();
        for (const li of element.querySelectorAll("[data-choice-name]")) {
          li.classList.toggle("hidden", !!q && !li.dataset.choiceName.toLowerCase().includes(q));
        }
      });
      refresh();
    },
    buttons: [{
      action: "ok",
      label: "WOIN.Grants.Confirm",
      icon: "fa-solid fa-check",
      default: true,
      callback: (event, button) => Array.from(button.form.querySelectorAll('input[name="choice"]:checked'), b => b.value)
    }, {
      action: "skip",
      label: "WOIN.Grants.Skip",
      icon: "fa-solid fa-xmark",
      callback: () => null
    }]
  });
  return Array.isArray(result) ? result : null;
}
