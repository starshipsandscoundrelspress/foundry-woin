export const WOIN = {};

WOIN.attributes = {
  str: "WOIN.Attribute.str",
  agi: "WOIN.Attribute.agi",
  end: "WOIN.Attribute.end",
  int: "WOIN.Attribute.int",
  log: "WOIN.Attribute.log",
  wil: "WOIN.Attribute.wil",
  cha: "WOIN.Attribute.cha",
  luc: "WOIN.Attribute.luc",
  rep: "WOIN.Attribute.rep",
  mag: "WOIN.Attribute.mag",
  chi: "WOIN.Attribute.chi",
  psi: "WOIN.Attribute.psi"
};

WOIN.attributeAbbreviations = {
  str: "WOIN.AttributeAbbr.str",
  agi: "WOIN.AttributeAbbr.agi",
  end: "WOIN.AttributeAbbr.end",
  int: "WOIN.AttributeAbbr.int",
  log: "WOIN.AttributeAbbr.log",
  wil: "WOIN.AttributeAbbr.wil",
  cha: "WOIN.AttributeAbbr.cha",
  luc: "WOIN.AttributeAbbr.luc",
  rep: "WOIN.AttributeAbbr.rep",
  mag: "WOIN.AttributeAbbr.mag",
  chi: "WOIN.AttributeAbbr.chi",
  psi: "WOIN.AttributeAbbr.psi"
};

WOIN.settings = {
  universal: "WOIN.Setting.universal",
  old: "WOIN.Setting.old",
  new: "WOIN.Setting.new",
  now: "WOIN.Setting.now"
};

WOIN.weaponTypes = {
  melee: "WOIN.WeaponType.melee",
  ranged: "WOIN.WeaponType.ranged"
};

WOIN.weaponTypeDefaultAttribute = {
  melee: "str",
  ranged: "agi"
};

WOIN.damageTypes = {
  acid: "WOIN.DamageType.acid",
  ballistic: "WOIN.DamageType.ballistic",
  blunt: "WOIN.DamageType.blunt",
  crushing: "WOIN.DamageType.crushing",
  cold: "WOIN.DamageType.cold",
  necrotic: "WOIN.DamageType.necrotic",
  electricity: "WOIN.DamageType.electricity",
  force: "WOIN.DamageType.force",
  holy: "WOIN.DamageType.holy",
  unholy: "WOIN.DamageType.unholy",
  heat: "WOIN.DamageType.heat",
  ion: "WOIN.DamageType.ion",
  light: "WOIN.DamageType.light",
  piercing: "WOIN.DamageType.piercing",
  poison: "WOIN.DamageType.poison",
  psychic: "WOIN.DamageType.psychic",
  radiation: "WOIN.DamageType.radiation",
  slashing: "WOIN.DamageType.slashing",
  sonic: "WOIN.DamageType.sonic"
};

WOIN.weaponTraits = {
  agile: { label: "WOIN.Trait.agile", attackAttribute: "agi", requires: 8 },
  arc: { label: "WOIN.Trait.arc" },
  at: { label: "WOIN.Trait.at", doubleDamage: true },
  auto: { label: "WOIN.Trait.auto" },
  beam: { label: "WOIN.Trait.beam" },
  bypass: { label: "WOIN.Trait.bypass" },
  climber: { label: "WOIN.Trait.climber" },
  closeQuarters: { label: "WOIN.Trait.closeQuarters", attackBonus: 1 },
  combust: { label: "WOIN.Trait.combust" },
  double: { label: "WOIN.Trait.double" },
  heavy: { label: "WOIN.Trait.heavy", attackAttribute: "str", requires: 8 },
  hook: { label: "WOIN.Trait.hook" },
  huge: { label: "WOIN.Trait.huge", attackAttribute: "str", requires: 10 },
  initiative: { label: "WOIN.Trait.initiative", param: true },
  meleeDefense: { label: "WOIN.Trait.meleeDefense", param: true },
  min: { label: "WOIN.Trait.min", param: true },
  mounted: { label: "WOIN.Trait.mounted" },
  reach: { label: "WOIN.Trait.reach" },
  recoil: { label: "WOIN.Trait.recoil" },
  restrains: { label: "WOIN.Trait.restrains" },
  sacrificial: { label: "WOIN.Trait.sacrificial", attackBonus: 1 },
  seeker: { label: "WOIN.Trait.seeker", attackBonus: 2 },
  set: { label: "WOIN.Trait.set" },
  shield: { label: "WOIN.Trait.shield" },
  sidearm: { label: "WOIN.Trait.sidearm", attackBonus: 1 },
  single: { label: "WOIN.Trait.single" },
  stonebreaker: { label: "WOIN.Trait.stonebreaker", damageBonus: 1 },
  stun: { label: "WOIN.Trait.stun" },
  thrown: { label: "WOIN.Trait.thrown", param: true },
  trap: { label: "WOIN.Trait.trap" },
  versatile: { label: "WOIN.Trait.versatile" },
  vicious: { label: "WOIN.Trait.vicious" },
  woodbreaker: { label: "WOIN.Trait.woodbreaker", damageBonus: 1 }
};

WOIN.soakTypes = {
  natural: "WOIN.Soak.natural",
  armor: "WOIN.Soak.armor",
  special: "WOIN.Soak.special"
};

WOIN.exploitTypes = {
  general: "WOIN.ExploitType.general",
  heritage: "WOIN.ExploitType.heritage",
  career: "WOIN.ExploitType.career",
  universal: "WOIN.ExploitType.universal",
  age: "WOIN.ExploitType.age",
  trait: "WOIN.ExploitType.trait"
};

WOIN.healingTypes = {
  recovery: "WOIN.Healing.recovery",
  spell: "WOIN.Healing.spell",
  item: "WOIN.Healing.item",
  exploit: "WOIN.Healing.exploit"
};

WOIN.healingIcons = {
  recovery: "fa-heart-pulse",
  spell: "fa-wand-sparkles",
  item: "fa-kit-medical",
  exploit: "fa-hand-fist"
};

WOIN.poolBonusSelectors = {
  all: "WOIN.PoolBonus.Selector.all",
  attack: "WOIN.PoolBonus.Selector.attack",
  melee: "WOIN.PoolBonus.Selector.melee",
  ranged: "WOIN.PoolBonus.Selector.ranged",
  perception: "WOIN.PoolBonus.Selector.perception",
  initiative: "WOIN.PoolBonus.Selector.initiative",
  unarmed: "WOIN.PoolBonus.Selector.unarmed",
  "defense:melee": "WOIN.PoolBonus.Selector.defenseMelee",
  "defense:ranged": "WOIN.PoolBonus.Selector.defenseRanged",
  "defense:mental": "WOIN.PoolBonus.Selector.defenseMental",
  "defense:vital": "WOIN.PoolBonus.Selector.defenseVital"
};

WOIN.statBonusTargets = {
  ...Object.fromEntries(Object.entries(WOIN.attributes).map(([key, label]) => [`attr${key[0].toUpperCase()}${key.slice(1)}`, label])),
  soakNatural: "WOIN.Soak.natural",
  soakArmor: "WOIN.Soak.armor",
  soakSpecial: "WOIN.Soak.special",
  soakStacking: "WOIN.Soak.stacking",
  defenseMelee: "WOIN.Defense.melee",
  defenseRanged: "WOIN.Defense.ranged",
  defenseMental: "WOIN.Defense.mental",
  defenseVital: "WOIN.Defense.vital",
  jumpHorizontal: "WOIN.Stat.jumpHorizontal",
  jumpVertical: "WOIN.Stat.jumpVertical",
  carry: "WOIN.Stat.carry",
  lift: "WOIN.Stat.lift",
  unarmedDice: "WOIN.Stat.unarmedDice",
  unarmedDamage: "WOIN.Stat.unarmedDamage",
  mpMax: "WOIN.Power.mpMax",
  cpMax: "WOIN.Power.cpMax"
};

WOIN.specialAttributeSettings = {
  mag: "old",
  psi: "new",
  chi: "now"
};

WOIN.zeroDefaultAttributes = ["mag", "chi", "psi"];

WOIN.currencies = {
  gold: { label: "WOIN.Currency.gold", abbr: "WOIN.Currency.goldAbbr" },
  credits: { label: "WOIN.Currency.credits", abbr: "WOIN.Currency.creditsAbbr" },
  dollars: { label: "WOIN.Currency.dollars", abbr: "WOIN.Currency.dollarsAbbr" },
  custom: { label: "WOIN.Currency.custom", abbr: "" }
};


WOIN.sizes = {
  tiny: "WOIN.Size.tiny",
  small: "WOIN.Size.small",
  medium: "WOIN.Size.medium",
  large: "WOIN.Size.large",
  enormous: "WOIN.Size.enormous",
  gigantic: "WOIN.Size.gigantic",
  colossal: "WOIN.Size.colossal",
  titanic: "WOIN.Size.titanic"
};

WOIN.sentience = {
  non: "WOIN.Sentience.non",
  semi: "WOIN.Sentience.semi",
  sentient: "WOIN.Sentience.sentient",
  super: "WOIN.Sentience.super"
};

WOIN.defenses = {
  melee: { attributes: ["str", "agi"], size: { small: 2, large: -4 } },
  ranged: { attributes: ["agi"], size: { small: 2, large: -4 } },
  mental: { attributes: ["cha", "wil"], size: {} },
  vital: { attributes: ["end"], size: { small: -2, large: 2 } }
};

WOIN.countdownSpeeds = {
  slow: { label: "WOIN.Countdown.Speed.slow", min: 6 },
  medium: { label: "WOIN.Countdown.Speed.medium", min: 5 },
  fast: { label: "WOIN.Countdown.Speed.fast", min: 4 }
};

WOIN.conditions = {
  afraid: { img: "icons/svg/terror.svg", nonPersistentStages: [3], damage: [null, null, "1d6"], damageType: "psychic" },
  angry: { img: "icons/svg/explosion.svg" },
  bleeding: { img: "icons/svg/blood.svg", nonPersistent: true, damage: ["1d6", "2d6", "2d6"] },
  blind: { img: "icons/svg/blind.svg" },
  burning: { img: "icons/svg/fire.svg", nonPersistent: true, damage: ["1d6", "2d6", "3d6"], damageType: "heat" },
  charmed: { img: "icons/svg/angel.svg" },
  confused: { img: "icons/svg/daze.svg" },
  cursed: { img: "icons/svg/degen.svg" },
  dazed: { img: "icons/svg/daze.svg" },
  deaf: { img: "icons/svg/deaf.svg" },
  disarmed: { img: "icons/svg/sword.svg", shakeOff: [5, 6, 6] },
  downed: { img: "icons/svg/falling.svg" },
  exposed: { img: "icons/svg/downgrade.svg" },
  fatigued: { img: "icons/svg/down.svg" },
  forgetful: { img: "icons/svg/book.svg" },
  manic: { img: "icons/svg/card-joker.svg" },
  pained: { img: "icons/svg/bones.svg" },
  placid: { img: "icons/svg/sun.svg" },
  poisoned: { img: "icons/svg/poison.svg", nonPersistentStages: [2, 3], damage: [null, "1d6", "2d6"], damageType: "poison" },
  restrained: { img: "icons/svg/net.svg" },
  sick: { img: "icons/svg/biohazard.svg" },
  sleeping: { img: "icons/svg/sleep.svg" },
  slowed: { img: "icons/svg/frozen.svg" },
  staggered: { img: "icons/svg/tankard.svg" }
};

WOIN.weaponSizes = {
  tiny: "WOIN.Size.tiny",
  small: "WOIN.Size.small",
  medium: "WOIN.Size.medium",
  large: "WOIN.Size.large"
};

WOIN.skillCategories = {
  academic: "Academic", artistic: "Artistic", combat: "Combat", crafting: "Crafting", personal: "Personal",
  gaming: "Gaming", lore: "Lore", magical: "Magical", hobby: "Hobby", physical: "Physical",
  performance: "Performance", psionic: "Psionic", scientific: "Scientific", sporting: "Sporting",
  subterfuge: "Subterfuge", social: "Social", technical: "Technical", trivia: "Trivia", vehicle: "Vehicle",
  outdoor: "Outdoor", other: "Other", "melee weapon": "Melee Weapon", "ranged weapon": "Ranged Weapon",
  "unarmed fighting": "Unarmed Fighting", armor: "Armor"
};

WOIN.defensiveSkills = ["acrobatics", "bravery", "concentration", "conviction", "discipline", "dodging", "foresight",
  "leadership", "meditation", "psychology", "religion", "rulership"];

WOIN.equipmentCategories = {
  gear: "WOIN.EquipmentCategory.gear",
  armor: "WOIN.EquipmentCategory.armor",
  shield: "WOIN.EquipmentCategory.shield",
  helmet: "WOIN.EquipmentCategory.helmet",
  gauntlet: "WOIN.EquipmentCategory.gauntlet",
  herb: "WOIN.EquipmentCategory.herb",
  mount: "WOIN.EquipmentCategory.mount",
  service: "WOIN.EquipmentCategory.service",
  magic: "WOIN.EquipmentCategory.magic",
  cybernetic: "WOIN.EquipmentCategory.cybernetic",
  drug: "WOIN.EquipmentCategory.drug",
  ammunition: "WOIN.EquipmentCategory.ammunition"
};

WOIN.armorTypes = {
  light: "WOIN.ArmorType.light",
  medium: "WOIN.ArmorType.medium",
  heavy: "WOIN.ArmorType.heavy",
  powered: "WOIN.ArmorType.powered"
};

WOIN.packs = {
  skill: "woin.skills",
  exploit: "woin.exploits",
  heritage: "woin.heritages",
  career: "woin.careers",
  weapon: "woin.items",
  equipment: "woin.items",
  criticalTables: "woin.critical-hits"
};

WOIN.checks = {
  perception: { attribute: "int", skills: "perception" },
  initiative: { attribute: "int", skills: "tactics, reactions" }
};

WOIN.criticalModes = {
  gm: "WOIN.Critical.Mode.gm",
  random: "WOIN.Critical.Mode.random",
  attacker: "WOIN.Critical.Mode.attacker"
};

WOIN.criticalTable = {
  acid: ["pained", "pained", "pained", "burning", "burning", "burning"],
  ballistic: ["bleeding", "bleeding", "bleeding", "bleeding", "slowed", "slowed"],
  blunt: ["dazed", "dazed", "deaf", "downed", "downed", "staggered"],
  cold: ["slowed", "slowed", "slowed", "restrained", "restrained", "restrained"],
  electricity: ["dazed", "dazed", "dazed", "pained", "pained", "pained"],
  heat: ["burning", "burning", "burning", "burning", "burning", "burning"],
  piercing: ["bleeding", "bleeding", "bleeding", "pained", "pained", "pained"],
  poison: [["poisoned", "sleeping"], ["poisoned", "fatigued"], ["poisoned", "fatigued"], ["poisoned", "sick"],
  ["poisoned", "sick"], ["poisoned", "sick"]],
  psychic: ["dazed", "dazed", "dazed", "confused", "confused", "confused"],
  slashing: ["bleeding", "bleeding", "blind", "blind", "slowed", "slowed"],
  sonic: ["deaf", "deaf", "deaf", "dazed", "dazed", "sick"]
};

WOIN.criticalEntry = (type, roll) => [WOIN.criticalTable[type]?.[roll - 1] ?? []].flat();

WOIN.criticalTableNames = { staggered: "Drunk" };

WOIN.secretCategories = {
  special: "WOIN.Secret.Category.special",
  creature: "WOIN.Secret.Category.creature",
  virtue: "WOIN.Secret.Category.virtue",
  element: "WOIN.Secret.Category.element"
};
WOIN.commonSecrets = {
  special: ["Self"],
  creature: ["Aquan", "Automaton", "Aviab", "Beast", "Demon", "Fey", "Goblinoid", "Insect", "Person", "Plant", "Reptile",
    "Spirit", "Undead"],
  virtue: ["Good", "Evil"],
  element: ["Acid", "Air", "Death", "Earth", "Fire", "Ice", "Lava", "Life", "Light", "Lightning", "Magic", "Metal", "Mist",
    "Ooze", "Shadow", "Sound", "Space", "Void", "Water", "Wood"]
};

WOIN.powerPools = {
  mp: { label: "WOIN.Power.mp", abbr: "WOIN.Power.mpAbbr", attribute: "mag", icon: "fa-wand-sparkles" },
  cp: { label: "WOIN.Power.cp", abbr: "WOIN.Power.cpAbbr", attribute: "chi", icon: "fa-yin-yang" },
  pp: { label: "WOIN.Power.pp", abbr: "WOIN.Power.ppAbbr", attribute: "psi", icon: "fa-brain" }
};

WOIN.magicSkills = {
  abjuration: { skill: "abjuration", verb: "Abjure" },
  compulsion: { skill: "compulsion", verb: "Compel" },
  creation: { skill: "creation", verb: "Create" },
  displacement: { skill: "displacement", verb: "Displace" },
  divination: { skill: "divination", verb: "See" },
  enchantment: { skill: "enchantment", verb: "Enchant" },
  evocation: { skill: "evocation", verb: "Evoke" },
  healing: { skill: "healing", verb: "Heal/Mend" },
  hex: { skill: "hexes", verb: "Hex" },
  illusion: { skill: "illusion", verb: "Illude" },
  infliction: { skill: "infliction", verb: "Inflict" },
  infusion: { skill: "infusion", verb: "Infuse" },
  movement: { skill: "movement", verb: "Move" },
  summoning: { skill: "summoning", verb: "Summon" },
  transformation: { skill: "transformation", verb: "Transform" }
};

WOIN.secretDamageTypes = {
  acid: "acid", death: "necrotic", evil: "unholy", fire: "heat", good: "holy", ice: "cold", lava: "heat",
  light: "light", lightning: "electricity", sound: "sonic", force: "force", shadow: "necrotic", void: "force"
};
