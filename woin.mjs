import { WOIN } from "./module/config.mjs";
import * as models from "./module/data-models.mjs";
import { WoinActor, WoinItem } from "./module/documents.mjs";
import { WoinActorSheet } from "./module/sheets/actor-sheet.mjs";
import { WoinItemSheet } from "./module/sheets/item-sheet.mjs";
import { registerSettings, registerSourceHooks, isSettingEnabled } from "./module/sources.mjs";
import { registerChatHooks, rollPool, rollDamageFromMessage } from "./module/rolls.mjs";
import * as dicePool from "./module/dice-pool.mjs";
import * as conditions from "./module/conditions.mjs";
import * as countdowns from "./module/countdowns.mjs";
import { registerTurnHooks } from "./module/turns.mjs";
import { registerCriticalHooks } from "./module/critical.mjs";

Hooks.once("init", () => {
  CONFIG.WOIN = WOIN;
  game.woin = {config: WOIN, dicePool, rollPool, rollDamageFromMessage, isSettingEnabled, conditions, countdowns,
    openCountdowns: () => countdowns.CountdownTracker.open()};

  CONFIG.Actor.documentClass = WoinActor;
  CONFIG.Item.documentClass = WoinItem;

  CONFIG.Actor.dataModels = {
    character: models.CharacterData,
    npc: models.NPCData
  };
  CONFIG.Item.dataModels = {
    skill: models.SkillData,
    exploit: models.ExploitData,
    heritage: models.HeritageData,
    career: models.CareerData,
    weapon: models.WeaponData,
    equipment: models.EquipmentData,
    spell: models.SpellData
  };

  CONFIG.Actor.trackableAttributes = {
    character: {bar: ["health", "luck"], value: []},
    npc: {bar: ["health", "luck"], value: []}
  };

  // Initiative rolls the precalculated initiative pool.
  CONFIG.Combat.initiative = {formula: "(@initiative.dice)d6", decimals: 0};

  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.unregisterSheet(Actor, "core", foundry.appv1.sheets.ActorSheet);
  DocumentSheetConfig.registerSheet(Actor, "woin", WoinActorSheet, {makeDefault: true, label: "WOIN.Sheet.Actor"});
  DocumentSheetConfig.unregisterSheet(Item, "core", foundry.appv1.sheets.ItemSheet);
  DocumentSheetConfig.registerSheet(Item, "woin", WoinItemSheet, {makeDefault: true, label: "WOIN.Sheet.Item"});

  registerSettings();
  registerSourceHooks();
  registerChatHooks();
  conditions.registerConditions();
  countdowns.registerCountdownHooks();
  countdowns.registerCountdownControls();
  registerTurnHooks();
  registerCriticalHooks();

  foundry.applications.handlebars.loadTemplates([
    "systems/woin/templates/item/parts/pool-bonuses.hbs",
    "systems/woin/templates/item/parts/stat-bonuses.hbs",
    "systems/woin/templates/item/parts/damage-bonuses.hbs",
    "systems/woin/templates/item/parts/resistances.hbs",
    "systems/woin/templates/item/parts/linked-exploits.hbs",
    "systems/woin/templates/apps/countdown-row.hbs"
  ]);
});
