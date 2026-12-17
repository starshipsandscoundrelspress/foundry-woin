import { WOIN } from "./config.mjs";
import { ongoingConditionDamage, CONFUSION_TABLE } from "./conditions.mjs";
import { countdownLabel } from "./countdowns.mjs";

const renderTemplate = (...args) => foundry.applications.handlebars.renderTemplate(...args);

export function registerTurnHooks() {
  Hooks.on("combatTurnChange", (combat, previous, current) => {
    if (!game.users.activeGM?.isSelf) return;
    const actor = combat.combatants.get(current.combatantId)?.actor;
    if (actor) postTurnStart(actor);
  });
}

async function postTurnStart(actor) {
  const sys = actor.system;
  if (!sys.countdowns) return;
  const countdowns = sys.countdowns.filter(c => c.rollOnTurn && !c.stabilized && (c.dice > 0))
    .map(c => ({ id: c.id, label: countdownLabel(c), dice: c.dice }));
  const damage = ongoingConditionDamage(actor).map(d => ({
    ...d, typeLabel: d.damageType ? WOIN.damageTypes[d.damageType] : null,
    burningMetal: (d.key === "burning") && ((sys.conditions.burning ?? 0) >= 3)
  }));

  let confusion = null;
  if ((sys.conditions.confused ?? 0) >= 2) {
    const roll = await new Roll("1d6").evaluate();
    const key = CONFUSION_TABLE[roll.total - 1];
    confusion = {
      roll: roll.total,
      name: game.i18n.localize(`WOIN.Condition.${key}.name`),
      stage: game.i18n.localize(`WOIN.ConditionStage.${sys.conditions.confused >= 3 ? 2 : 1}`)
    };
  }

  if (!countdowns.length && !damage.length && !confusion) return;
  const content = await renderTemplate("systems/woin/templates/chat/turn-start-card.hbs", {
    name: actor.name, owner: actor.uuid, countdowns, damage, confusion
  });
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content });
}
