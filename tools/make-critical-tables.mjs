/**
 * Generate packs/_source/critical-hits.json: one RollTable (1d6) per damage type from WOIN.criticalTable.
 * Each result carries flags.woin.condition with the condition key, so the system can apply it.
 *
 * Usage: node tools/make-critical-tables.mjs [OUT_FILE]
 */
import fs from "node:fs";
import crypto from "node:crypto";
import { WOIN } from "../module/config.mjs";

const out = process.argv[2] ?? "packs/_source/critical-hits.json";
const lang = JSON.parse(fs.readFileSync("lang/en.json", "utf8")).WOIN;
const id = (...key) => {
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  let n = BigInt("0x" + crypto.createHash("sha1").update(key.join("|")).digest("hex"));
  let s = "";
  for ( let i = 0; i < 16; i++ ) { s += alphabet[Number(n % 62n)]; n /= 62n; }
  return s;
};
const stats = {coreVersion: "13.351", systemId: "woin", systemVersion: "0.3.0", createdTime: null, modifiedTime: null,
  lastModifiedBy: null, compendiumSource: null, duplicateSource: null, exportSource: null};
const conditionName = key => WOIN.criticalTableNames[key] ?? lang.Condition[key].name;

const documents = Object.entries(WOIN.criticalTable).map(([type, entries]) => {
  const rolls = entries.map(e => [e].flat());
  const tableId = id("critical-hits", type);
  const results = [];
  // Collapse runs of the same condition into one result with a range.
  for ( let i = 0; i < rolls.length; ) {
    let j = i;
    while ( (j + 1 < rolls.length) && (rolls[j + 1].join() === rolls[i].join()) ) j++;
    const keys = rolls[i];
    const name = keys.map(key => {
      const tableName = conditionName(key);
      const actual = lang.Condition[key].name;
      return tableName === actual ? actual : `${tableName} (${actual})`;
    }).join(" + ");
    results.push({
      _id: id("critical-hits", type, String(i)), type: "text", name,
      img: WOIN.conditions[keys.at(-1)].img, description: "", weight: j - i + 1, range: [i + 1, j + 1], drawn: false,
      flags: {woin: {conditions: keys}}, _stats: stats
    });
    i = j + 1;
  }
  const typeName = lang.DamageType[type];
  return {
    _id: tableId, name: `Critical Hit: ${typeName}`, img: "icons/svg/d20-highlight.svg",
    description: `<p>Condition inflicted by a critical hit with ${typeName.toLowerCase()} damage.</p>`,
    results, formula: "1d6", replacement: true, displayRoll: true, folder: null, sort: 0,
    ownership: {default: 0}, flags: {woin: {damageType: type}}, _stats: stats
  };
});
fs.writeFileSync(out, JSON.stringify({folders: [], documents}, null, 1));
console.log(`critical-hits: ${documents.length} tables`);
