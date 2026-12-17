/**
 * Compile compendium source JSON into the LevelDB packs Foundry reads.
 *
 * Usage:
 *   node tools/build-packs.mjs FOUNDRY_APP_DIR [SOURCE_DIR] [PACKS_DIR]
 *
 * FOUNDRY_APP_DIR is Foundry's resources/app folder (its bundled classic-level is used, so nothing needs installing).
 * SOURCE_DIR defaults to packs/_source and PACKS_DIR to packs. Each SOURCE_DIR/<name>.json holds
 * {folders: [...], documents: [...]} and becomes PACKS_DIR/<name>. Foundry must not have the world open while packs
 * are rebuilt.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const [appDir, sourceDir = "packs/_source", packsDir = "packs"] = process.argv.slice(2);
if ( !appDir ) {
  console.error("Usage: node tools/build-packs.mjs FOUNDRY_APP_DIR [SOURCE_DIR] [PACKS_DIR]");
  process.exit(1);
}
const require = createRequire(path.join(appDir, "package.json"));
const { ClassicLevel } = require("classic-level");

/** Pack name -> document collection. Packs without a source file are created empty. */
const PACKS = {
  skills: "items",
  exploits: "items",
  heritages: "items",
  careers: "items",
  items: "items",
  npcs: "actors",
  "critical-hits": "tables"
};

for ( const [name, collection] of Object.entries(PACKS) ) {
  const file = path.join(sourceDir, `${name}.json`);
  const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {folders: [], documents: []};
  const dir = path.join(packsDir, name);
  fs.rmSync(dir, {recursive: true, force: true});
  fs.mkdirSync(packsDir, {recursive: true});
  const db = new ClassicLevel(dir, {keyEncoding: "utf8", valueEncoding: "json"});
  await db.open();
  const batch = db.batch();
  for ( const folder of data.folders ) batch.put(`!folders!${folder._id}`, folder);
  for ( const doc of data.documents ) {
    // Embedded collections are stored under their own keys.
    const {effects = [], items = [], results = [], ...rest} = doc;
    if ( collection === "actors" ) {
      batch.put(`!actors!${doc._id}`, {...rest, items: items.map(i => i._id), effects: effects.map(e => e._id)});
      for ( const item of items ) batch.put(`!actors.items!${doc._id}.${item._id}`, item);
      for ( const effect of effects ) batch.put(`!actors.effects!${doc._id}.${effect._id}`, effect);
    }
    else if ( collection === "tables" ) {
      batch.put(`!tables!${doc._id}`, {...rest, results: results.map(r => r._id)});
      for ( const result of results ) batch.put(`!tables.results!${doc._id}.${result._id}`, result);
    }
    else {
      batch.put(`!items!${doc._id}`, {...rest, effects: effects.map(e => e._id)});
      for ( const effect of effects ) batch.put(`!items.effects!${doc._id}.${effect._id}`, effect);
    }
  }
  await batch.write();
  await db.compactRange("\x00", "\xff");
  await db.close();
  console.log(`${name}: ${data.documents.length} documents, ${data.folders.length} folders`);
}
