# WOIN

Foundry v13–v14. Uses Open Game Content from the WOIN Rules Reference Document; see **LICENSE-OGL.txt**.

## Getting Started

Requires Foundry VTT v13 or v14

### Manifest URL (recommended)

1. In Foundry's setup screen, open **Game Systems** and click **Install System**.
2. Paste this into the **Manifest URL** at the bottom of the window: `https://github.com/starshipsandscoundrelspress/Foundry-WOIN/releases/latest/download/system.json`
3. Click **Install**, then create a world that uses **Foundry-WOIN**.

Foundry will offer updates from the **Game Systems** tab when a new version is released.

### Manual Install

1. Download `woin.zip` from the [latest release](https://github.com/starshipsandscoundrelspress/Foundry-WOIN/releases/latest).
2. Extract it into `Data/systems/woin` in your Foundry user data folder. The folder must be named `woin`.
3. Restart Foundry.

You can create a character by going to the Actor tab and selecting 'Create Actor' and giving the actor a name. The default choice will be 'Character' for player characters, but the dropdown can be swapped to 'NPC' for creatures and NPCs.

## Actor Sheet

The following is a breakdown of each tab in the **Actor Sheet**, what their purposes are, and how to use them.

### Header

The header of the **Actor Sheet** that persists amongst each tab has some basic functionality. 

![Character Sheet, Header](docs/screenshots/screenshot-sheet-actor-header.webp)

- In the top left is your character name, portrait, and several buttons. 
- The button to the top left of your portrait resets all of your once per day abilities, trackers, etc. 
- The button to the bottom left of your portrait is the **Receive Healing** button, which allows you to put in the amount of healing you've received, and its source. Your sheet will track which sources of healing you have benefited from, as you can only receive healing from a particular source once per day.
- Top middle of the right side of your portrait is your health bar. You can set the maximum health when your character sheet is unlocked, otherwise it is uneditable in locked mode. You can edit the current health portion on the left at any time, setting it to 0 will trigger the **Dying** Countdown (see **Combat**). Clicking the heart symbol to the right of this bar will allow you to do your once per day END healing roll, and automatically heal you with the result.
- Bottom middle of the right side of your portrait is your current LUCK count, derived from your LUC score. As you spend LUC on rolls, this will decrement until it is 0. It resets to full when you click on your rest button.
- In the center of the header is your four sources of healing received, which includes **END** for your once per day healing, **Magic** if you received healing from Magic (also applies to psionic healing and chi healing), an icon for if you received healing from an item, and a final icon for if you received healing from an Exploit. These will turn grey as you receive healing from each of these sources, and reset when you press the rest button.
- To the right of the header is your current Grade, automatically calculated by the amount of careers you have (see: **Background**), your MDP as determined by your current Grade, and your current XP you have. You can add to the XP field at any time.

### Attributes & Skills

All of your Attributes are listed here with their scores and dice pools, as well as your list of Skills, their ranks, and their die pools. You also have several of your **Derived Statistics** in the top header of this section. You can click on any of the Attributes or Skills to pull up a roll dialogue. In this dialog, you select an Attribute, a skill (if applicable), as well as any situational dice that may have been given or taken for the roll. You can also spend your LUCK dice here if you wish to spend them to increase your roll.

![Character Sheet, Attributes & Skills](docs/screenshots/screenshot-sheet-actor-attributes-and-skills.webp)

### Combat

Combat can be run entirely from the **Combat** tab in the **Actor Sheet**. 

![Character Sheet, Combat](docs/screenshots/screenshot-sheet-actor-combat.webp)

- **Derived Stats:** Your defenses and SOAK values are displayed on this page. Whenever you take an attack, compare the value the GM rolls to the relevant defense. If the hit is confirmed, apply the damage and any relevant conditions (see: **Conditions** below).  
You can also see your current speed, amount of total actions you can take, and any Vulnerabilities or Immunities your character has.
- **Attacks:** Any weapons that are equipped to your character automatically add themselves to your **Attacks** portion of your sheet. Clicking the name of the **Attack** will pull up a dialog where you select the Attribute you are using for the attack. The skill for the attack is selected in the actual item itself. You can then add any Situational dice modifiers, such as if you had used your previous action to Aim/Feint/Focus, have a positional advantage (high ground, pinned down target, etc.), or have benefited from a Stunt Area. LUCK dice by increasing the amount of dice you are spending to increase your attack roll. Finally, you can put in a number in the **Exchange for damage** field to reduce your attack roll to increase your damage roll on a 1-to-1 basis. Once these have all been sorted, you can click **Roll**, which will roll the attack roll and the damage at the same time.
- **Conditions:** You can select a **Condition** from the dropdown at the top right of this section, then click the **+** symbol to its right to add a condition. Each condition will provide a description based on the current level of the condition, and you can click on the ticks of the condition to increase the level of severity. Each condition is defaulted to Temporary, represented by the crescent moon symbol to the right of the condition. You can click this to toggle on the Permanent status of a condition when relevant. You can use your Action to attempt to Shake Off the condition by clicking the **d6** symbol to the right of the temporary/persistent condition symbol.
- **Countdowns:** When a Countdown is started, such as when you go down to 0 or less hit points, it will be placed in the **Countdowns** section of this tab. You can also create your own Countdowns by clicking the **+** symbol at the top right of the **Countdown** section. Each round where the Countdown dice should be rolled, you can click the dice symbol to roll your Countdown dice, which will automatically decrement based on the **Speed** that the Countdown is set to. In the case of the **Dying** countdown that is automatically added when your character reaches 0 hit points, it will automatically determine the Speed of the Countdown based on your END attribute. You can add or remove dice from the pool manually with the **+** and **-** symbols to the right of the dice symbol. In the case of **Dying**, there is also a hand symbol to click if you get stabilized, or click again to resume the Countdown.

### Exploits

This tab contains all the exploits you've manually added (such as in the case of your Trait, Age Exploit, or Universal Exploits. **Background** section describes how Career and Heritage exploits are added). 

![Character Sheet, Exploits](docs/screenshots/screenshot-sheet-actor-exploits.webp)

- Clicking on an exploit expands it to tell you what it does. 
- A column to the right of the exploit tells you its source. 
- You can click either the **Expand All** or **Collapse All** buttons in the top right to expand or collapse all the exploits for convenience.

### Inventory

This tab handles all aspects of inventory management.

![Character Sheet, Inventory](docs/screenshots/screenshot-sheet-actor-inventory.webp)

- Top right has the counter for the currency selected for your game (see **Game Settings**). Adjusting the amount requires unlocking the sheet.
- Rest of this section is taken up by a 'Carry Weight' bar with a pre-calculated maximum CARRY amount. Calculates the total carried based on item weights.
- Below the **Inventory** header is a list of the items your character is holding. Clicking on an item expands it for more details. Any equipped weapons, or other items that provide an attack action, are populated in the **Combat** tab and clicked there.

### Background

There is some automation in character creation through the charactermancer on the Actor sheet. On the 'Background' tab of the character sheet, you can click the box to add a Heritage to the character, and select from the choices presented. You will then be prompted to select three skills for the Heritage. All exploits for that Heritage will be automatically added to your character sheet.

![Character Sheet, Background](docs/screenshots/screenshot-sheet-actor-background-new.webp)

- You can then click 'Add an origin or career', and it will default to only presenting you with Origins. You select your Origin, and then choose the three skills that come with your Origin Career, as well as the Exploit that comes with the Origin Career.
- Depending on starting Grade, you can continue to click the **+** icon to the top right of the 'Careers' section, and add 1 career per grade. Each career you add will present you with a choice of two skills and an exploit.
- You can click the hourglass symbol to the right of the **+** button once all your careers have been selected per your starting Grade to automatically roll all your Age dice per your chosen careers to determine your starting age.
- You then need to go into the **Exploits** Compendium and select **aim**, **feint**, or **focus** for your free Universal Exploit, as well as choose your two other Universal Exploits. Drag and drop your selection into the **Exploits** tab of your **Actor** sheet.
- Next, choose your relevant **Age Exploit** as applicable in the **Age** folder in the **Exploits** Compendium. Drag and drop your selection into the **Exploits** tab of your **Actor** sheet.
- You also need to select a **Trait** from the **Traits** folder in the **Compendium**, based on your highest Attribute(s). Drag and drop your selection into the **Exploits** tab of your **Actor** sheet.
- Next, go to your **Combat** tab and select the appropriate skill for each of your DEFENSES to get a final calculation.
- Finally, roll your HEALTH by making an END roll and a WIL roll, adding the total of both rolls to your HEALTH attribute. Then roll your LUC and REP pools, add the total together to determine your starting wealth.

Once your character has been completed, their Background will look something like this:

![Character Sheet, Completed Background](docs/screenshots/screenshot-sheet-actor-background.webp)

As in the **Equipment, Creatures, & Tables** section below, most equipment is not currently in the system as they are not included in the WRRD. You will need to use an appropriate resource, such as a rulebook, and add the equipment yourself. Please see the section on creating custom equipment for more information.

### Options

Here you can select to unhide the Magic, Chi, or Psionic tabs, and whether your MP, CP, or PP trackers are displayed. There is also a setting for **Secrets**, which if enabled adds a **Secrets** section to the **Attributes & Skills** tab.

![Character Sheet, Options](docs/screenshots/screenshot-sheet-actor-options.webp)

## Compendiums

The following are the Compendiums included in the system and what they contain.

![Compendiums](docs/screenshots/screenshot-sidebar-compendiums.webp)

### Character Options

The **Skills** compendium lists all prebuilt skills in the system. If you want to add your own custom skills, you can create a skill in the Items tab on the right side bar. Youc an specify if the skill is **Universal**, **Fantasy**, **Modern**, or **Future**, the source that the skills is from (i.e., a book or homebrew), and a skill **category**.

![Compendiums, Skills](docs/screenshots/screenshot-compendium-skills.webp)

The **Exploits** compedium holds all exploits. They are organized into **Age: Old**, **Age: Young**, **Career Exploits**, **Heritage exploits**, **Origin Exploits**, **Traits**, **Universal Exploits**. While **Traits** are not technically exploits, they mechanically work similarly to the implementation of exploits in the Foundry system, and thus Traits are created as if they are exploits.

![Compendiums, Exploits](docs/screenshots/screenshot-compendium-exploits.webp)

The **Heritages** compendium lists all Heritages in the system. These are split up into **Fantasy Heritages**, **Modern Heritages**, **Future Heritages**, and **Human**. The latter is a folder with just the **Human** heritage option, since it is neutral to the system.
The **Careers & Origins** compendium lists all careers available in the WRRD and separated by **Fantasy Careers**, **Fantasy Origins**, **Future Careers**, **Future Origins**, **Modern Careers**, and **Modern Origins**.

![Compendiums, Heritages](docs/screenshots/screenshot-compendium-heritages.webp)

![Compendiums, Careers & Origins](docs/screenshots/screenshot-compendium-careers-and-origins.webp)

### Equipment, Creatures, & Tables

The **Equipment** compendium houses all equipment in the WRRD. Since General Gear, Weapons, and Armor are not in the WRRD, these will need to be created yourself. Currently included are **Cybernetics**, **Drugs**, **Hergs**, **Mounts**, **Services & Foodstuffs** (this one is mostly as a reference), and **Special Ammunitions**.

![Compendiums, Equipment](docs/screenshots/screenshot-compendium-equipment.webp)

**Monsters & NPCs** contains statblocks for all the creatures in the WRRD, organized by Type.

![Compendiums, Monsters & NPCs](docs/screenshots/screenshot-compendium-monsters-and-npcs.webp)

**Critial Hit Tables** houses all the tables for critical hits based on damage type from the WRRD.

![Compendiums, Critical Hit Tables](docs/screenshots/screenshot-compendium-critical-hit-tables.webp)

## Game Settings

These can be accessed by clicking the Gear icon on the left side bar, then clicking **Game Settings**.

![Settings, Foundry-WOIN](docs/screenshots/screenshot-settings-foundry-woin.webp)

**Enable fantasy content:** Makes fantasy options available in compendiums.

**Enable modern content:** Makes modern options available in compendiums.

**Enable future content:** Makes future options available in compendiums.

**Currency:** Select the currency you are using for your game. If you are using a custom currency, you can select **custom** and give it a name (see below).

**Custom currency name:** Set the name of your custom currency if it is selected above.

**Custom currency abbreviation:** Set the abbreviation for your currency, such as USD, for your custom currency.

**Maximum Advancement level:** Set the maximum Advancement Level ("AL") that your game is using. Each item has a field for its AL, and it will restrict accessibility to these items in the relevant Compendiums when your players are adding items to their sheets.

**Unarmed skills:** Comma separated list that determines which skills can be added to unarmed strikes. Since WOIN allows players to create their own skills with GM approval, add any custom skills your players created that you'd like added to their Unarmed strike attack roll here. The system will automatically select the best skill for determining their Unarmed strike attack pool. 

**Critical Hit conditions:** Select the critical hit method you are using from **GM Choice** (default), **GM Chooses**, and **Attacker Chooses**.
