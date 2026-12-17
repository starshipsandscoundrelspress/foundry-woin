import { WOIN } from "../config.mjs";
import { isContentAllowed } from "../sources.mjs";

const { DialogV2 } = foundry.applications.api;
const renderTemplate = (...args) => foundry.applications.handlebars.renderTemplate(...args);

/**
 * Pick entries from a compendium and add them to an actor. Entries hidden by the GM's content settings
 * (product lines, maximum AL) are left out.
 * @param {object} params
 * @param {Actor} params.actor
 * @param {string|string[]} params.types  Item type(s) to list
 * @param {string} [params.packId]        Defaults to the system pack for the first type
 * @param {boolean} [params.multiple]     Allow adding several at once
 * @param {(entry: object) => boolean} [params.filter]
 * @param {(entry: object) => string|null} [params.tag]  Optional label shown beside an entry
 * @returns {Promise<Item[]>}  The created items
 */
export async function pickFromCompendium({ actor, types, packId, multiple = true, filter, tag }) {
  types = Array.isArray(types) ? types : [types];
  const pack = game.packs.get(packId ?? WOIN.packs[types[0]]);
  if (!pack) {
    ui.notifications.warn(game.i18n.localize("WOIN.Picker.NoPack"));
    return [];
  }
  const index = await pack.getIndex({
    fields: ["system.source.setting", "system.al", "system.categories", "system.origin",
      "system.exploitType", "system.prerequisites"]
  });
  const owned = new Set(actor.items.map(i => `${i.type}:${i.name.toLowerCase()}`));
  const folders = new Map(pack.folders.map(f => [f.id, f.name]));
  const entries = index.filter(e => types.includes(e.type) && isContentAllowed(e) && (!filter || filter(e)))
    .map(e => ({
      id: e._id, name: e.name, img: e.img,
      folder: folders.get(e.folder) ?? "",
      tag: tag?.(e) ?? null,
      owned: owned.has(`${e.type}:${e.name.toLowerCase()}`)
    }))
    .map(e => ({ ...e, search: [e.name, e.folder, e.tag].filter(t => t).join(" ").toLowerCase() }))
    .sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name, game.i18n.lang));

  const content = await renderTemplate("systems/woin/templates/dialog/compendium-picker.hbs", {
    entries, multiple, packLabel: pack.metadata.label
  });
  const ids = await DialogV2.wait({
    window: { title: game.i18n.format("WOIN.Picker.Title", { pack: pack.metadata.label }), icon: "fa-solid fa-book" },
    position: { width: 480, height: 600 },
    classes: ["woin", "woin-picker"],
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const element = dialog.element;
      const search = element.querySelector("[data-picker-search]");
      const button = element.querySelector('button[data-action="add"]');
      const refresh = () => {
        const q = search.value.trim().toLowerCase();
        // Matches the name, its folder (e.g. "swords", "herbs"), or its tag.
        for (const li of element.querySelectorAll("[data-entry-id]")) {
          li.classList.toggle("hidden", !!q && !li.dataset.search.includes(q));
        }
        if (button) button.disabled = !element.querySelector('input[name="entry"]:checked');
      };
      search.addEventListener("input", refresh);
      element.addEventListener("change", refresh);
      for (const li of element.querySelectorAll("[data-entry-id]")) {
        li.addEventListener("dblclick", () => {
          li.querySelector("input").checked = true;
          refresh();
          button?.click();
        });
        li.addEventListener("contextmenu", async event => {
          event.preventDefault();
          const doc = await pack.getDocument(li.dataset.entryId);
          doc?.sheet.render(true);
        });
      }
      search.focus();
      refresh();
    },
    buttons: [{
      action: "add", label: "WOIN.Picker.Add", icon: "fa-solid fa-plus", default: true,
      callback: (event, button) => Array.from(button.form.querySelectorAll('input[name="entry"]:checked'), b => b.value)
    }, {
      action: "browse", label: "WOIN.Picker.Browse", icon: "fa-solid fa-book-open",
      callback: () => {
        pack.render(true);
        return null;
      }
    }]
  });
  if (!Array.isArray(ids) || !ids.length) return [];

  const created = [];
  for (const id of ids) {
    const doc = await pack.getDocument(id);
    const data = game.items.fromCompendium(doc);
    created.push(...await actor.createEmbeddedDocuments("Item", [data]));
  }
  return created;
}

/**
 * Ask whether to create a new item or import one from the compendium.
 * @param {Actor} actor
 * @param {string} type
 */
export async function createOrImport(actor, type) {
  const typeLabel = game.i18n.localize(CONFIG.Item.typeLabels[type]);
  const importTypes = ["weapon", "equipment"].includes(type) ? ["weapon", "equipment"] : [type];
  const choice = await DialogV2.wait({
    window: { title: game.i18n.format("WOIN.Picker.AddTitle", { type: typeLabel }) },
    classes: ["woin"],
    content: `<p>${game.i18n.format("WOIN.Picker.AddPrompt", { type: typeLabel })}</p>`,
    rejectClose: false,
    buttons: [
      { action: "import", label: "WOIN.Picker.Import", icon: "fa-solid fa-book", default: true },
      { action: "create", label: "WOIN.Picker.Create", icon: "fa-solid fa-pen" }
    ]
  });
  if (choice === "import") return pickFromCompendium({ actor, types: importTypes });
  if (choice === "create") {
    const name = game.i18n.format("DOCUMENT.New", { type: typeLabel });
    const [item] = await actor.createEmbeddedDocuments("Item", [{ name, type }]);
    item?.sheet.setEditMode?.(true);
    item?.sheet.render(true);
    return [item];
  }
  return [];
}
