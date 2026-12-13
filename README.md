[![foundry-shield]][foundry-url]
![Discord](https://img.shields.io/discord/748601513835888682?logo=discord&label=Discord&link=https%3A%2F%2Fdiscord.gg%2Fptufvtt)
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![All Release Downloads](https://img.shields.io/github/downloads/dylanpiera/Foundry-Pokemon-Tabletop-United-System/total.svg)]()

# PTR System
The Pokemon Tabletop Reunited system for FoundryVTT is a continuation of the Pokemon Tabletop United system, with balance changes, and new content, created with FoundryVTT in mind.

Feel free to open an issue or join our [Discord Server](https://discord.gg/ptrfvtt) for any questions & feedback.

## Contributing Content
To contribute content, please message @dylan.is.super.ok on Discord for contributor access to this repository. You can contribute either directly via Git (with a branch + pull request), or with the Content Sync system in this dev build, which works directly in Foundry.

## How to Install
#### Dev Build (V13 & V14)
If you would like to use this fast-releasing dev build with Content Sync features, import the following manifest into foundry:
```
https://github.com/righthandofvecna/fvtt-ptr/releases/latest/download/system.json
```

#### Release Build (V13)
If you would like to use the latest stable build, just import the following manifest into foundry: 
```
https://github.com/pokemon-tabletop-reunited/ptr1e/releases/latest/download/system.json
```

#### Legacy Build (V12)
If you would like to use the latest build for Foundry v12, just import the following manifest into foundry: 
```
https://github.com/righthandofvecna/fvtt-ptr/releases/download/4.3.7/system.json
```

#### PTU 1.05 (V10 - Not Recommended)
If you're looking for the Non-PTR version you can install the [PTU Branch](https://github.com/pokemon-tabletop-reunited/ptr1e/tree/PTU-1.05)
Please note that this branch is no longer receiving updates and is only compatible with Foundry v10.


## 🚨 Changes From Stable 🚨
- Allowed Weather effects to be applied via the Apply Effect rule element
- [Automated AP Use/Binding/Draining](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/911)
- [Added Mass Apply Effect rule element type](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/866)
- Improved Hyper Mode/Hardened Heart condition automation
- [Automated the Seeded condition](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/977)
- [Made skill edge requirements variable per-advancement track](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/985)
- Added Recipe item type, for keeping track of crafting recipes
- Added automatic Critical Capture catching bonus
- Added Maneuver toggle in token panel
- Fixed some issues with unlinked tokens + damage application
- Added a "no level cap" option for Pokémon level progression, which sets the cap to 100.
- Fixed double-preparation issues
- Item piles compatibility fixes
- Added Maneuvers as phantom items
- Added "Signature" keyword
- Make type overwrite form match its default behavior
- Fixed custom dice modifiers not applying to skill checks
- Added Held Item generation system
- Fix Shadow condition type overwrite (you'll have to re-drag the Shadow condition onto the pokemon)
- Show summary of a rest when a rest is triggered
- Additional Spirit Action automation improvements
- No longer generate Alpha pokemon with nuclear or shadow moves
- Added tutor slot automation
- Parse additional prerequisites for Features and Edges in the trainer level-up window
- Added [CR]/[WP]/etc labels to Quick Insert when the content set filtering is disabled
- Fix auto-recovery system on the Sqyre platform
- Added Friendship and Loyalty fields to Pokemon character sheet, even if F&S Playtest is disabled
- Display an icon if an Edge or Feature is marked as "Free"
- Display an arrow if something is marked as being a reaction
- Added a "Session-Based Recovery" variant rule
- Added new Alpha Pokemon generation option (as well as a generation setting to control which bonus moves it gets)
- Added "Prevent Evolution" checkbox for Mass Species Generator
- Fixed Quick-Insert Content set filtering to match the compendium browser
- Don't show Loafing warnings for wild Pokemon
- Fixed Drain/Bind AP rule and make it properly interact with resting
- Added End-Of-Day/End-Of-Scene recovery automations
- Added Complex Predicate button for Evolutions, and add descriptions for evolution predicates
- Added "Days" expiry time
- Made pre-existing "Remove Expired Effects" automation setting actually turn that feature off
- Added `self:alliance:*` and `target:number:*` roll options
- Made attack outcomes apply to FlatModifier for damage rolls
- Added filter for Teleportation movement capability in the compendium browser
- Added setting to allow the creation of homebrew keywords with automation
- Added `apply-capture` selector for Apply Effects
- Added the Boss keyword and automation for it (all Boss items are removed upon capture)
- Added opt-in automation for the Loafing system
- Added settings for Pokemon Advancement: Pokemon Milestones, and Tie Level to Trainer Level
- Added a setting to control the Level Cap formula
- You can now use the Original PTU Stat Calculations
- Migrations are now applied to compendiums
- Configured Condensed and Extended tracks to use the Trainer Level Up Wizard
- Added "Repeatable" checkbox for Features and Edges
- Improved Dowsing and Cheerleader macros
- Level-up screen honors `self:evolution-forbidden` roll option
- Evolution prerequisites now use the same Predicate system as Rule Elements
- Added `self:level:*` and `self:gender:*` roll options, as well as `party:<species-slug>` roll options in the new `evolution` domain
- Improvements to Daily Training wizard (correctly accounts for milestones in Extended and Condensed tracks)
- Added Flavor Likes and Dislikes to Pokemon (based on Nature)
- Improvements to the trainer level-up wizard (better prereq checking, added background section)
- Added `attack:outcome:hit`, `attack:outcome:miss`, `attack:outcome:crit-hit`, and `attack:outcome:crit-miss` selectors (they're set per-target)
- Added "Turn" duration expiry for Effects
- Updated Pokemon Generator to read Core Foundry Prototype Token Overrides setting
- Added `self:spirit:*` roll option, and parsing for predicates like `self:spirit:1+`, `attack:stage:0+` or `move:ac:3-`
- Fixed a bug that prevented clicking on status-only moves directly from a Pokemon's sheet
- Fixed an issue that prevented multiple ApplyEffect rule elements from triggering during an "apply-effects" event
- Fixed an issue where the height of editable description fields on the character sheet was zero
- Added a "Learned From" field to moves, so you can see which moves were learned via TM/HM, Egg moves, Tutor, etc
- Added an @Math enricher so items can display calculated values in their descriptions
- Added a "not fully automated" indicator for items
- Added basic trainer level-up wizard (if you are using the standard PTR track, you may notice the feature and edge calculation is different; that's intentional! It should be accurate to the progression table, and does *not* include the "bonus" items you get for reaching certain Trainer Tiers)
- Fixed materialized Struggles editing issue
- Spirit Actions can now be "used", automatically spending Spirit
- Fixed the migration for Pokeballs on Foundry v13
- Small improvements to evolution requirements (copied from HeadMaidTypeX2)
- Allow "re-evaluate on update" to be set for GrantItem Rule Elements even when their predicates are empty
- Added "turn-start" and "turn-end" selectors for Reminder and GrantItem Rule Elements (copied from HeadMaidTypeX2)
- Added "turn:active" roll option to the active combatant
- Allow ephemeral effects to be applied via a `*-received` selector
- [Fix Region Tagging on Species](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/972)
- Allow labels in choice sets to have injected properties
- [Added a Basic PP Variant Rule](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/961)
- Allow applying ActiveEffect-Like REs *after* final actor preparation by specifying a priority > 100
- Fixed Pokeball item costs not displaying correctly
- Show preexisting Struggles
- Fixed Struggles not being rollable from the Trainer sheet
- Added an "Export to Rolltable" button on the Compendium Browser
- Prompt the GM to reset scene uses when combat ends
- Made the Mass Pokemon Generator and Drag-In Generator remember your last settings
- Fixed content sets that accidentally got set as homebrew
- Improved ItemSearch enricher
- Fixed recursive injected properties no longer working
- Fixed type editor in v13
- [Automatically Apply Legendary Catch Penalty](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/984)
- [Split Pokeballs Into Their Own Item Type So Custom Balls Can Be Made](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/974)
- [Fix Token Panel Not Minimizing When No Tokens Selected](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/981)
- Fixed migration failures
- Added Grouped Effect system (see Assault Armor)
- Only show the Apply Effects button if there are effects that could theoretically be applied
- Added @ItemSearch enricher (see Commander's Voice)
- Expanded information Macros automatically get when running from chat messages (to automate Cheerleader's Excited effect)
- Fixed the "On Combat Start" trigger for the Instant Change effect not correctly triggering
- Added the ability to edit Struggles and showed Spirit Actions on all sheets where they're enabled
- [Made the Weather System create real Effect items](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/986)
- [Fixed Dragging Moves and Effects to the Hotbar to create Macros](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/945)
- Fixed a bug preventing dropping non-compendium items onto a species sheet
- [Don't show Granted Moves in Level Up Screen](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/978)
- [Fixed Pokeball Theme Styling](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/914)
- [NPC Quick Builder Improvements](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/805)
- Added a Rest button for natural healing and Pokemon centers
- Added Keyword description system and some automation
- Fix Shadow Condition
- Make hidden data on conditions visible and editable
- Add predicate field to token image rule element form
- [Improve logic for "Show In Token Panel"](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/965)
- Money and Item reward system post-combat
- [@CompSearch Enricher fixes](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/964)
- Initial Foundry v14 compatibility
- Add button for applying effects from non-roll or attack-roll-only items/moves
- Added Instant Change Rule Element (automated Potions with it)
- [Added Heal On Damage Dealt Rule](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/934)
- [Make Features Nest Without Requiring Update](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/960)
- [Make Dragging Pokemon into Folders Work To Update Flags](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/954)
- Add visible Slug field to Reference items
- [Fixed Inability to Import Pokemon](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/948)
- Added "Form" field to the species item header
- Added editable Dex entry field
- [Added "Tapped" indicator on stats](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/953)
- Don't auto-focus the token panel on update
- [Don't allow Pokemon to level up past their level cap without a warning](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/952)
- Don't fail to evolve if no image is found
- Display Maximum Controllable Level Range
- Fixed Exp Awarding Logic
- [Added "Reset Custom Frequency" button](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/944)
- Added (sluggified) keywords as item roll options
- [Added Reminder Rule Element type](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/867)
- [Added Modifications section to Grant Item rule](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/942)
- [Chat Messages: Show Domains/Selectors and Roll Options](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/941)
- [Automated Animations Integration Improvements](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/943)
- [Added a system for restricting items by "Content Set"](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/932)
- [Added fallback support for webm token images](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/933)
- [Added PokeDex updates to the token scan action](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/935)
- Updated the Rulebook Journal with WarforgedWordsmith's updates
- [Support Journals in the content-sync system](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/936)
- [Item Piles Compatibility Fix](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/443)
- Dev Option to allow Unlinked Tokens - NOT currently ready to test in a live world. Turn on at your own risk
- Add a system for showing content devs if a move has been automated in system (and searching by that in the compendium browser)
- Added new roll options (`self:spdef:stage:2`) for more automation (and automated Defensive Charm with them)
- Removed the range field for action points (so scrolling on the character sheet doesn't edit your action point total accidentally)
- [Fixed a bug that was turning features in the token panel back on automatically](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/899)
- Re-added the AP cost field for feats and edges
- Fixed a bug that meant that half the stage change effects were excluded from the compendium
- [Token panel improvements - Undock and resize, pokedex button](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/924)
- [Dragging moves directly off species sheets](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/893)
- [Improving the daily pokemon training sheet](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/920)
- Fixed overhealing due to clearing injuries bug
- [Fine tuned the advancement reminder settings - exclude NPCs and other people's pokemon](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/926)
- Finished adding the proper UI editors for all of the remaining Rule Element types
- Added a user setting to disable the Advancement Pending indicator in the sidebar
- [Improved the Frequency Tracking UI, added house rule settings](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/912)
- Added a GM Control panel (accessible via the little shield icon on the right, in the sidebar controls) for resetting move frequencies and healing all actors
- Added a new system for formulaic Damage Bases (work-in-progress)
- Display type effectiveness in the token panel
- [Added automatic Frequency tracking for moves, abilities, etc](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/878)
- [Boss multiple-initiatives now don't fail to roll](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/903)
- [On Level-Up, increase current HP by max HP difference](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/850)
- [Adds Advancement pending indicator](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/901)
- [Add Capabilities tab to the Compendium Browser](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/898) - you still need to enable it in the compendium browser settings
- [Dragging Items onto a Character Sheet now works the first time](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/892)
- [Temporary effects are now removed after combat ends](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/902)
- Made the Weather panel not have disabled controls
- Added a "minimize" button to the token panel, which persists per user
- [Make Type and Value of the "Effectiveness" rule element resolve injected properties](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/888)
- [Add XP awarding automation post-combat](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/881)
- [Let "Flat Modifier" rule elements access its own injected item properties](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/880)
- Redesigned Token Panel moved from Top Right to Bottom Right (near old position) beneath the sidebar
- Add `move:super-effective` and `move:not-very-effective` Roll Options
- Fix rolling a skill while targeting a pokemon
- Add mega sprites and mega stones
- Push To Chat On Left Click From Token Panel
- [Fixed Keywords in Species Compendium Browser Tab](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/875)
- [Add Capabilities and Edges Tab to Token Panel](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/871)
- [Optional Contest Tabs](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/869)
- [Tab Scroll Position Not Being Lost On Edit](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/859)
- [Drag Ruler Coloring Based On Move Speed](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/858)
- [Purchasing Item Increases Quantity By Current Quantity](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/854)
- [Throwing Pokeballs to Catch Should Reduce Quantity](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/848)
- [Save Button on Character Sheet Triggering On Submit](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/846)
- [Tagify Not Defined Error](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/844)
- [Flat Bonuses Adding Twice](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/840)
- [Habitat and Egg Group Search in Compendium](https://github.com/pokemon-tabletop-reunited/ptr1e/issues/841)
- The addition of a basic Github-Foundry Item Sync system ("Commit to Github")
- Building out the Github-Foundry Item Sync system a bit more (auto-stages linked items, enforces them being in the compendium)
- Grey-on-grey text in chat fixed
- Tagify Dropdown Text Color Black
- Compendium Browser "Moves" tab loading
- **Lots of content fixes**

## 🐛 Still-Active Bugs 🐛
[Open Issues Not Fixed In Dev](https://github.com/pokemon-tabletop-reunited/ptr1e/issues?q=is%3Aissue%20state%3Aopen%20-label%3A%22fixed%20in%20dev%22)

## Links & Recommendations
- [Quick Insert](https://gitlab.com/fvtt-modules-lab/quick-insert) is an amazing addon that allows you to drag & drop all over the place even more easily. We 1000% recommend using their module in conjuncture with our system!
- [Pokemon Assets](https://github.com/righthandofvecna/pokemon-assets) adds a bunch of Pokemon-specific automation and overworld sprites!
- [Wiki](https://1e.ptr.wiki)

## Special Thanks
* [cswendrowski](https://github.com/cswendrowski) for starting this project!
* https://www.theworldofpokemon.com/ for their amazing pokedex entries 
* The Amazing People and their amazing feedback, over at the [PTR Dev Server](https://discord.gg/ptrfvtt)

## Copyright
Pokémon © 2002-2023 Pokémon. © 1995-2023 Nintendo/Creatures Inc./GAME FREAK inc. TM, ® and Pokémon character names are trademarks of Nintendo.
No copyright or trademark infringement is intended in using Pokémon content for the PTU for FoundryVTT System.

[foundry-shield]: https://img.shields.io/badge/Foundry-v13.348-success
[foundry-url]: https://foundryvtt.com/
[forks-shield]: https://img.shields.io/github/forks/dylanpiera/Foundry-Pokemon-Tabletop-United-System.svg
[forks-url]: https://github.com/dylanpiera/Foundry-Pokemon-Tabletop-United-System/network/members
[stars-shield]: https://img.shields.io/github/stars/dylanpiera/Foundry-Pokemon-Tabletop-United-System.svg
[stars-url]: https://github.com/dylanpiera/Foundry-Pokemon-Tabletop-United-System/stargazers
[issues-shield]: https://img.shields.io/github/issues/dylanpiera/Foundry-Pokemon-Tabletop-United-System.svg
[issues-url]: https://github.com/dylanpiera/Foundry-Pokemon-Tabletop-United-System/issues
