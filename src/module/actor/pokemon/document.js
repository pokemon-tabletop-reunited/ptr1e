import { PTUActor, PTUSkills } from "../index.js";
import { calcLevelCap } from "../helpers.js";
import { LevelUpForm } from "../../apps/level-up-form/sheet.js";
import { sluggify } from "../../../util/misc.js";
import { PokemonGenerator } from "./generator.js";
import { PTUModifier } from "../modifiers.js";

class PTUPokemonActor extends PTUActor {

    get identified() {
        //TODO: Implement this for 4.1
        return super.identified;
    }

    get species() {
        if (this.itemTypes.species.length > 1) console.warn(`Found more than one species for ${this.name}`);
        if (this.synthetics.speciesOverride.species) {
            return this.synthetics.speciesOverride.species;
        }
        return this.itemTypes.species[0];
    }

    get allowedItemTypes() {
        return ["species", "pokeedge", "move", "contestmove", "ability", "capability", "effect", "condition", "spiritaction", "item"]
    }

    get nature() {
        return this.system.nature.value;
    }

    get natureLikes() {
        switch (CONFIG.PTU.data.natureData[this.nature]?.at(0)) {
            case "Attack": return "Spicy";
            case "Defense": return "Sour";
            case "Special Attack": return "Dry";
            case "Special Defense": return "Bitter";
            case "Speed": return "Sweet";
            case "HP": return "Salty";
            default: return "Unknown";
        }
    }

    get natureDislikes() {
        switch (CONFIG.PTU.data.natureData[this.nature].at(1)) {
            case "Attack": return "Spicy";
            case "Defense": return "Sour";
            case "Special Attack": return "Dry";
            case "Special Defense": return "Bitter";
            case "Speed": return "Sweet";
            case "HP": return "Salty";
            default: return "Unknown";
        }
    }

    get moves() {
        return this.itemTypes.move.filter(m => !m.system.isStruggle);
    }

    /** @override */
    get sizeClass() {
        return this.species?.system?.size?.sizeClass ?? "Medium";
    }

    get trainer() {
        return game.actors.get(this.flags.ptu.party?.trainer) ?? null;
    }

    /**
     * At the start of each combat round, check if the trainer can command this Pokemon.
     * If commandDC > trainer's guaranteed minimum Command roll, roll Command vs the DC.
     * On failure, apply the Loafing condition.
     */
    async rollLoafingCheck() {
        if (!game.settings.get("ptu", "automation.commandChecks")) return;

        const trainer = this.trainer;
        if (!trainer) return;

        const dc = this.system.commandDC;
        if (dc <= 0) return; // Pokemon always obeys; no check needed.

        // Minimum possible roll = all dice showing 1 + modifier.
        const commandSkill = trainer.system.skills?.command;
        if (!commandSkill) return;
        const diceCount = Math.clamp(commandSkill.value?.total ?? 1, 1, 6);
        const modifier = commandSkill.modifier?.total ?? 0;
        const minimumRoll = diceCount + modifier;

        if (dc <= minimumRoll) return; // Guaranteed pass — skip the roll.

        const commandAction = trainer.attributes.skills?.command;
        if (!commandAction) return;

        const pokemon = this;
        const pokemonToken = this.getActiveTokens()[0]?.document ?? null;
        const trainerToken = trainer.getActiveTokens()[0]?.document ?? null;
        const speaker = ChatMessage.getSpeaker({ actor: trainer, token: trainerToken });

        const alreadyLoafing = this.items.find(
            i => (i.type === "condition" || i.type === "effect") && i.slug === "loafing"
        );

        await commandAction.roll({
            dc: {
                value: dc,
                slug: "command-dc",
                uuids: {
                    actor: pokemon.uuid,
                    token: pokemonToken?.uuid ?? null,
                },
            },
            overrideLabel: game.i18n.format("PTU.Loafing.CheckLabel", {
                trainerName: trainer.name,
                pokemonName: this.name,
                dc,
            }),
            additionalDomains: ["loafing-check"],
            skipDialog: true,
            targets: [], // DC-based check, no token targets needed
            callback: async (_rolls, targets, _msg) => {
                const outcome = targets[0]?.outcome;
                const total = _rolls[0]?.total ?? 0;
                const passed = outcome === "hit";

                // Post success/failure message
                const contentKey = passed ? "PTU.Loafing.CommandSuccess" : "PTU.Loafing.CommandFailure";
                await ChatMessage.create({
                    speaker,
                    content: `<p>${game.i18n.format(contentKey, { trainerName: trainer.name, pokemonName: pokemon.name, dc, total })}</p>`,
                    style: CONST.CHAT_MESSAGE_STYLES.OTHER,
                });

                if (!passed && !alreadyLoafing) {
                    const LOAFING_UUID = "Compendium.ptu.effects.Item.loafing000000000";
                    await this.createEmbeddedDocuments("Item", [(await fromUuid(LOAFING_UUID)).toObject()]);
                }
                if (passed && alreadyLoafing) {
                    await alreadyLoafing.delete();
                }
            },
        });
    }

    /** @override */
    async createEmbeddedDocuments(embeddedName, data, options) {
        if (embeddedName === "Item") {
            for (const itemData of data) {
                if (itemData.type === "species" && this.itemTypes.species.length > 0) {
                    if (this.itemTypes.species[0].slug == itemData.system.slug) return false;
                    await this.itemTypes.species[0].delete();
                }
            }
        }
        return super.createEmbeddedDocuments(embeddedName, data, options);
    }

    _prepareEvolutionRollOptions() {
        this.flags.ptu.rollOptions.evolution = {};
        const trainerId = this.flags?.ptu?.party?.trainer;
        if (!trainerId) return;
        for (const member of game.actors.filter(a => a !== this && a.flags?.ptu?.party?.trainer === trainerId && !a.flags?.ptu?.party?.boxed)) {
            const species = member._source?.items?.find(i => i.type === "species")?.system?.slug;
            if (species) {
                this.flags.ptu.rollOptions.evolution[`party:species:${species}`] = true;
            }
        }
    }

    _calculateSkillRanks() {
        const speciesSystem = this.species.system;
        if (!speciesSystem) {
            return this.system.skills;
        }
        const skills = {};
        for (const [key, skill] of Object.entries(speciesSystem?.skills ?? {})) {
            skills[key] = foundry.utils.duplicate(this.system.skills[key] ?? {});
            skills[key].slug = key;
            skills[key].value.value = skill.value;
            skills[key].value.total = skill.value + skills[key].value.mod;
            skills[key].modifier.value = skill.modifier;
            skills[key].modifier.total = skill.modifier + skills[key].modifier.mod + (this.system.modifiers.skillBonus?.total ?? 0);
            skills[key].rank = PTUSkills.getRankSlug(skills[key].value.total);
        }
        return skills;
    }

    _calculateContestStats() {
        const contests = foundry.utils.deepClone(this.system.contests);
        // This is to force the order of the stats to be the same as the order in the sheet
        contests.stats = {
            cool: contests.stats.cool,
            tough: contests.stats.tough,
            beauty: contests.stats.beauty,
            smart: contests.stats.smart,
            cute: contests.stats.cute
        }
        contests.voltage.value = this.trainer?.system?.contests?.voltage?.value ?? 0;
        for (const stat of Object.keys(contests.stats)) {
            const combatStat = (() => {
                switch (stat) {
                    case "cool": return "atk";
                    case "tough": return "def";
                    case "beauty": return "spatk";
                    case "smart": return "spdef";
                    case "cute": return "spd";
                }
            })();
            contests.stats[stat].stats.value = Math.min(Math.floor(this.system.stats[combatStat].total / 10), 3);
            contests.stats[stat].stats.mod ??= 0;
            contests.stats[stat].stats.total = Math.min(contests.stats[stat].stats.value + contests.stats[stat].stats.mod, 3);

            contests.stats[stat].poffins.mod ??= 0;
            contests.stats[stat].poffins.total = contests.stats[stat].poffins.value + contests.stats[stat].poffins.mod;

            contests.stats[stat].dice = contests.stats[stat].stats.total + contests.stats[stat].poffins.total + (contests.voltage.value ?? 0);
        }

        contests.appeal = this.trainer?.system?.contests?.appeal ?? {};
        contests.appeal.value ??= 0;
        contests.appeal.mod ??= 0;
        contests.appeal.total = contests.appeal.value + contests.appeal.mod;
        return contests;
    }

    _calculateTyping() {
        return this.species?.system?.types ?? this.system?.typing ?? ['Untyped'];
    }

    /** @override */
    prepareBaseData() {
        super.prepareBaseData();

        const system = this.system;

        // Add Skill Background traits
        // Background Increases
        for (const skill of Object.values(this.system.background.increased)) {
            if (!system.skills[skill]) continue;
            system.skills[skill]["value"]["mod"] += 1;
        }
        // Background Decreases
        for (const skill of Object.values(this.system.background.decreased)) {
            if (!system.skills[skill]) continue;
            system.skills[skill]["value"]["mod"] -= 1;
        }

        if (game.settings.get("ptu", "variant.spiritPlaytest")) {
            switch (system.spirit.value) {
                case 5:
                case 4:
                case 3: {
                    system.modifiers.acBonus.mod += 1;
                    system.modifiers.evasion.physical.mod += 1;
                    system.modifiers.evasion.special.mod += 1;
                    system.modifiers.evasion.speed.mod += 1;
                    system.modifiers.critRange.mod += 1;
                    system.modifiers.saveChecks.mod += 2;
                    system.modifiers.skillBonus.mod += 2;
                    break;
                }
                case 2: {
                    system.modifiers.saveChecks.mod += 2;
                    system.modifiers.skillBonus.mod += 2;
                    break;
                }
                case 1: {
                    system.modifiers.skillBonus.mod += 2;
                    break;
                }
                case -1: {
                    system.modifiers.skillBonus.mod -= 2;
                    break;
                }
                case -2: {
                    system.modifiers.saveChecks.mod -= 2;
                    system.modifiers.skillBonus.mod -= 2;
                    break;
                }
                case -3: {
                    system.modifiers.acBonus.mod -= 1;
                    system.modifiers.evasion.physical.mod -= 1;
                    system.modifiers.evasion.special.mod -= 1;
                    system.modifiers.evasion.speed.mod -= 1;
                    system.modifiers.critRange.mod -= 1;
                    system.modifiers.saveChecks.mod -= 2;
                    system.modifiers.skillBonus.mod -= 2;
                    break;
                }
            }
        }

        /* Calculate level and associated caps */
        const trainerLevel = this.trainer?.system?.level?.current ?? 0;
        const hardLevelCap = Math.max(...Object.keys(CONFIG.PTU.data.levelProgression));
        const softLevelCap = calcLevelCap({ trainerLevel, friendship: system.friendship });
        system.level.softCap = softLevelCap;

        if (game.settings.get("ptu", "variant.pokemonAdvancement") === "milestones") {
            system.level.milestones ??= this._calculateLevel({ exp: system.level.exp, pokemonAdvancementVariant: "exp" }) - 1;
            system.level.current = Math.clamp(system.level.milestones + 1, 1, hardLevelCap);
            system.level.expTillNextLevel = CONFIG.PTU.data.levelProgression[Math.min(system.level.current + 1, hardLevelCap)];
            system.level.percent = 0;
            system.level.totalEffectiveExp = CONFIG.PTU.data.levelProgression[system.level.current] ?? 0;
            system.level.effectivePercent = 0;
        } else {
            system.level.current = this._calculateLevel({ exp: system.level.exp });
            system.level.expTillNextLevel = CONFIG.PTU.data.levelProgression[Math.min(system.level.current + 1, hardLevelCap)];
            system.level.percent = Math.round(
                (
                    (system.level.exp - CONFIG.PTU.data.levelProgression[system.level.current])
                    /
                    (system.level.expTillNextLevel - CONFIG.PTU.data.levelProgression[system.level.current])
                ) * 100);

            // Compute effective XP (applied + pending) for display purposes on the sheet
            const pendingExp = system.level.pendingExp ?? 0;
            system.level.totalEffectiveExp = system.level.exp + pendingExp;
            system.level.effectivePercent = pendingExp > 0
                ? Math.min(Math.round(
                    (
                        (system.level.totalEffectiveExp - CONFIG.PTU.data.levelProgression[system.level.current])
                        /
                        (system.level.expTillNextLevel - CONFIG.PTU.data.levelProgression[system.level.current])
                    ) * 100), 100)
                : system.level.percent;
        }


        // Set attributes which are underrived data
        this.attributes = {
            level: { current: system.level.current, tillNext: system.level.expTillNextLevel, percent: system.level.percent },
            health: { current: system.health.value, temp: system.tempHp, injuries: system.health.injuries },
            skills: {},
        }

        // set spirit roll options
        Object.keys(this.flags.ptu.rollOptions.all ?? {}).filter(k=>k.startsWith("self:spirit:")).forEach(key => delete this.flags.ptu.rollOptions.all[key]);
        this.flags.ptu.rollOptions.all[`self:spirit:${system.spirit.value}`] = true

        // set level roll option
        this.flags.ptu.rollOptions.all[`self:level:${system.level.current}`] = true;
        
        // set gender roll option
        this.flags.ptu.rollOptions.all[`self:gender:${sluggify(system.gender || "genderless")}`] = true;

        // add evolution-based roll options from party members
        this._prepareEvolutionRollOptions();
    }

    /** @override */
    prepareRuleElements() {
        const baseRules = super.prepareRuleElements();

        if (!game.settings?.get("ptu", "variant.spiritPlaytest")) return baseRules;
        const cache = game.ptu?.spiritActionCache;
        if (!cache?.length) return baseRules;

        const ownedSlugs = new Set(
            (this.itemTypes.spiritaction ?? []).map(i => i.system?.slug).filter(Boolean)
        );

        const phantomRules = [];
        for (const sa of cache) {
            if (ownedSlugs.has(sa.system?.slug)) continue;
            const data = sa.toObject();
            foundry.utils.setProperty(data, 'flags.ptu.phantom', true);
            foundry.utils.setProperty(data, 'flags.ptu.sourceUuid', sa.uuid);
            const phantomItem = new Item.implementation(data, { parent: this, temporary: true });
            this._phantomItems.set(data._id, phantomItem);
            try {
                phantomRules.push(...phantomItem.prepareRuleElements());
            } catch (err) {
                console.error(`PTU | Failed to prepare rule elements for phantom spirit action "${sa.name}":`, err);
            }
        }

        if (!phantomRules.length) return baseRules;
        return [...baseRules, ...phantomRules.filter(r => !r.ignored)].sort((a, b) => a.priority - b.priority);
    }

    /** @override */
    onPrepareDerivedData() {
        super.onPrepareDerivedData?.();
        const system = this.system;

        if (!this.species) {
            return console.warn(`Unable to prepare derived data for ${this.name} as it has no species item.`);
        }

        const speciesSystem = this.species.system;
        if (!speciesSystem) {
            if (this.species.uuid) this.reloadOnReady = true;
            return console.warn(`Unable to prepare derived data for ${this.name} as its species has no system data, this is most likely caused due to having a temporary species set on reload. If so you may ignore this message.`);
        }


        // Prepare data with Mods
        for (let [key, mod] of Object.entries(system.modifiers)) {
            // Skip these modifiers
            if (["hardened", "flinch_count", "immuneToEffectDamage", "typeOverwrite", "tp", "capabilities"].includes(key)) continue;

            // If the modifier is an object, it has subkeys that need to be calculated
            if (mod[Object.keys(mod)[0]]?.value !== undefined) {
                for (let [subkey, value] of Object.entries(mod)) {
                    system.modifiers[key][subkey]["total"] = (value["value"] ?? 0) + (value["mod"] ?? 0);
                }
                continue;
            }

            // Otherwise, just calculate the total
            system.modifiers[key]["total"] = (mod["value"] ?? 0) + (mod["mod"] ?? 0);
        }

        // Prepare flat modifiers
        {
            const construct = ({ value, label }) => () => {
                const modifier = new PTUModifier({
                    slug: sluggify(label),
                    label,
                    modifier: value,
                })
                return modifier;
            }

            if (system.modifiers.saveChecks.total != 0) {
                const saveMods = (this.synthetics.statisticsModifiers["save-check"] ??= []);
                saveMods.push(construct({ value: system.modifiers.saveChecks.total, label: "Save Check Mod" }));
            }
        }

        // Calculate Level related data
        system.levelUpPoints = system.level.current + system.modifiers.statPoints.total + 10;
        system.stats = this._calcBaseStats();
        const result = this._calculateStatTotal()

        system.stats = result.stats;
        system.levelUpPoints = system.levelUpPoints - result.pointsSpend;

        if (system.shiny) this.flags.ptu.rollOptions.all["self:pokemon:shiny"] = true;

        system.health.total = 10 + system.level.current + (system.stats.hp.total * 3);
        system.health.max = system.health.injuries > 0 ? Math.trunc(system.health.total * (1 - ((system.modifiers.hardened ? Math.min(system.health.injuries, 5) : system.health.injuries) / 10))) : system.health.total;
        if (system.health.value === null) system.health.value = system.health.max;

        system.health.percent = Math.round((system.health.value / system.health.max) * 100);
        system.health.totalPercent = Math.round((system.health.value / system.health.total) * 100);

        system.health.tick = Math.floor(system.health.total / 10);

        system.initiative = { value: system.stats.spd.total + system.modifiers.initiative.total };
        if (this.flags?.ptu?.is_paralyzed) system.initiative.value = Math.floor(system.initiative.value * 0.5);
        if (system.modifiers.flinch_count?.value > 0) {
            system.initiative.value -= (system.modifiers.flinch_count.value * 5);
        }
        Hooks.call("updateInitiative", this);

        system.tp.max = (system.level.current > 0 ? Math.floor(system.level.current / 5) : 0) + 1 + (system.modifiers.tp ?? 0);
        const tutorSlotCostTotal = this.items.reduce((sum, item) => {
            if (["move", "ability", "pokeedge"].includes(item.type)) {
                return sum + (item.system.tutorSlotCost ?? 0);
            }
            return sum;
        }, 0);
        system.tp.max = Math.max(0, system.tp.max - tutorSlotCostTotal);
        system.tp.pep.value = this.items.filter(x => x.type == "pokeedge" && x.system.origin?.toLowerCase() != "pusher").length;
        system.tp.pep.max = system.level.current > 0 ? Math.floor(system.level.current / 10) + 1 : 1;

        system.evasion = this._calcEvasion();

        system.capabilities = this._calcCapabilities();

        system.egggroup = (speciesSystem?.breeding?.eggGroups || []).join?.(' & ') ?? [];

        // Calculate Skill Ranks
        system.skills = this._calculateSkillRanks();

        // Contests
        system.contests = this._calculateContestStats();

        this.attributes.health.max = system.health.max;

        
        // Calculate EXP Training Level Cap: Trainer Level × Milestone Multiplier
        // Milestone Multiplier = 2 + 2 × Milestones earned
        const calcExpTrainingCap = () => {
            try {
                const trainer = this.trainer;
                if (!trainer) {
                    return 6;
                }
                
                // Use the trainer's dedicated EXP Training data method
                const expData = trainer.getExpTrainingData();
                
                // Return the pre-calculated EXP Training Level Cap
                const result = expData.expTrainingLevelCap;
                
                // Handle edge cases
                if (isNaN(result) || result === null || result === undefined) {
                    return 6;
                }
                
                return result;
            } catch (error) {
                return 6;
            }
        };

        this.attributes.level.cap = {
            current: calcLevelCap({ trainerLevel:this.trainer?.system.level.current ?? 0, friendship: system.friendship ?? 0 }),
            training: calcLevelCap({ trainerLevel:this.trainer?.system.level.current ?? 0 }), // The EXP Training Level Cap is based on the Level Cap without Friendship, it's the max level a Pokémon can reach through EXP Training
            amount: calcExpTrainingCap(), // The amount a Pokémon can gain from Daily EXP Training
        }

        // Command DC
        const friendshipSetting = game.settings.get("ptu", "variant.spiritPlaytest");
        const levelCapAffectsLoafing = game.settings.get("ptu", "variant.levelCapAffectsLoafing");
        const commandDCLevelPenalty = levelCapAffectsLoafing ? Math.max(0, this.system.level.current - this.system.level.softCap) : 0;
        const commandDC = (()=>{
            switch (Math.clamp(Math.floor(friendshipSetting ? this.system.friendship : this.system.loyalty), 0, 6)) {
                case 0: return 20 + commandDCLevelPenalty;
                case 1: return 8 + commandDCLevelPenalty;
                case 2: return 0 + commandDCLevelPenalty;
                case 3: return -8 + commandDCLevelPenalty;
                case 4: return -16 + commandDCLevelPenalty;
                case 5: return -20 + commandDCLevelPenalty;
                case 6: return -60 + commandDCLevelPenalty;
            }
        })();
        system.commandDC = Math.clamp(commandDC, 0, 30);

        // TODO: add a migration to copy Shedinja's rule elements to pre-existing Pokemon, then remove this
        if (this.species.slug === "shedinja") {
            system.health.max = 1;
            system.health.tick = 1;
        }
    }

    _calcBaseStats() {
        const stats = foundry.utils.duplicate(this.system.stats);

        const speciesStats = this.species?.system?.stats;
        for (const stat of Object.keys(stats)) {
            stats[stat].base = speciesStats?.[stat] ?? 1;
        }

        if (this.rollOptions.all["pokeedge:hybrid-attacker"]) {
            const equalized = Math.ceil((stats.atk.base + stats.spatk.base) / 2);
            stats.atk.base = equalized;
            stats.spatk.base = equalized;
        }
        if (this.rollOptions.all["pokeedge:hybrid-defender"]) {
            const equalized = Math.ceil((stats.def.base + stats.spdef.base) / 2);
            stats.def.base = equalized;
            stats.spdef.base = equalized;
        }

        for (const stat of Object.keys(stats)) {
            stats[stat].value = stats[stat].base + this.system.modifiers?.baseStats?.[stat]?.total ?? 0;
        }

        return stats;
    }

    _calcEvasion() {
        if (this.rollOptions.conditions?.["vulnerable"]) {
            return {
                "physical": 0,
                "special": 0,
                "speed": 0
            };
        }

        const evasionLimit = game.settings.get("ptu", "automation.maxEvasion") ?? 20;

        const evasion = {
            "physical": Math.clamp(Math.min(Math.floor(this.system.stats.def.total / 5), 6) + this.system.modifiers.evasion.physical.total, 0, evasionLimit),
            "special": Math.clamp(Math.min(Math.floor(this.system.stats.spdef.total / 5), 6) + this.system.modifiers.evasion.special.total, 0, evasionLimit),
            "speed": Math.clamp(Math.min(Math.floor(this.system.stats.spd.total / 5), 6) + this.system.modifiers.evasion.speed.total, 0, evasionLimit)
        };

        if (this.rollOptions.conditions?.["stuck"] && !this.rollOptions.all["self:types:ghost"]) evasion.speed = 0;

        return evasion;
    }

    // TODO: Implement rules for capability changing items
    _calcCapabilities() {
        const speciesCapabilities = foundry.utils.duplicate(this.species?.system?.capabilities ?? {});
        if (!speciesCapabilities) return {};

        const finalCapabilities = {}
        // Anything that is not a part of CONFIG.PTU.Capabilities.numericNonMovement or CONFIG.PTU.Capabilities.stringArray is considered movement, without explicitly listing them hardcoded.
        const capsFromSpeciesOrModifiers = [...Object.keys(this.system.modifiers.capabilities), ...Object.keys(speciesCapabilities)].filter(cap => cap !== "all")
        const movementCapabilities = capsFromSpeciesOrModifiers.filter(cap => !CONFIG.PTU.Capabilities.stringArray.includes(cap) || !CONFIG.PTU.Capabilities.numericNonMovement.includes(cap))

        const speedCombatStages = this.system.stats.spd.stage.value + this.system.stats.spd.stage.mod;
        const spdCsChanges = speedCombatStages > 0 ? Math.floor(speedCombatStages / 2) : speedCombatStages < 0 ? Math.ceil(speedCombatStages / 2) : 0;
        const omniMovementMod = Number(this.system.modifiers.capabilities.all) || 0;
        const slowedMultiplier = this.rollOptions.conditions?.["slowed"] ? 0.5 : 1

        for (const moveCap of movementCapabilities) {
            // If the species got the capability naturally or through explicit modifiers
            if (this.system.modifiers.capabilities[moveCap] || speciesCapabilities[moveCap]) {
                const mod = this.system.modifiers?.capabilities[moveCap] ? this.system.modifiers?.capabilities[moveCap] : 0
                const speciesCap = speciesCapabilities[moveCap] ? speciesCapabilities[moveCap] : 0
                if(speciesCap <= 0 && mod <= 0) continue;
                finalCapabilities[moveCap] = Math.max(1, Math.floor(slowedMultiplier * (speciesCap + spdCsChanges + omniMovementMod + mod)))
            } else {
                delete finalCapabilities[moveCap];
            }
        }

        for (const nonMoveCap of CONFIG.PTU.Capabilities.numericNonMovement) {
            // If the species got the capability naturally or through explicit modifiers
            if (this.system.modifiers.capabilities[nonMoveCap] || speciesCapabilities[nonMoveCap]) {
                const mod = this.system.modifiers?.capabilities[nonMoveCap] ? this.system.modifiers?.capabilities[nonMoveCap] : 0
                finalCapabilities[nonMoveCap] = Math.max(1, mod + speciesCapabilities[nonMoveCap])
            }
        }

        // TODO allow to add more naturewalks to an actor.
        for (const arrayCap of CONFIG.PTU.Capabilities.stringArray) {
            finalCapabilities[arrayCap] = speciesCapabilities[arrayCap]
        }

        // Add any capability to the final capabilities not yet handled
        for (const cap of Object.keys(speciesCapabilities)) {
            if (!speciesCapabilities[cap] || cap in finalCapabilities) continue;
            console.warn(`Actor ${this.uuid} had unexpected Capability ${cap} of ${speciesCapabilities[cap]}`)
            finalCapabilities[cap] = speciesCapabilities[cap]
        }

        if(finalCapabilities["levitate"] === undefined) finalCapabilities["levitate"] = 0;
        if(finalCapabilities["sky"] === undefined) finalCapabilities["sky"] = 0;

        return finalCapabilities;
    }

    _calculateLevel({ exp, milestones, pokemonAdvancementVariant}={}) {
        const json = CONFIG.PTU.data.levelProgression;
        const maxLevel = Math.max(...Object.keys(json));

        pokemonAdvancementVariant ??= game.settings.get("ptu", "variant.pokemonAdvancement");

        if (pokemonAdvancementVariant === "milestones") {
            return Math.clamp(milestones + 1, 1, maxLevel);
        }

        if (exp <= json[1]) { return 1; }
        for (let level = maxLevel; level >= 1; level--) {
            if (exp >= json[level]) return level;
        }
        return 1;
    }

    /** @override */
    _setDefaultChanges() {
        super._setDefaultChanges();
        const changes = { system: {} };
        for (const value of Object.values(this.system.background.increased)) {
            if (value && value != "blank") {
                if (!changes["system"]["skills"]) changes["system"]["skills"] = {}
                if (!changes["system"]["skills"][value]) changes["system"]["skills"][value] = {}
                if (!changes["system"]["skills"][value]['value']) changes["system"]["skills"][value]['value'] = {}
                if (!changes["system"]["skills"][value]['value']['mod']) changes["system"]["skills"][value]['value']['mod'] = {}
                changes["system"]["skills"][value]['value']['mod'][foundry.utils.randomID()] = { mode: 'add', value: 1, source: "Skill Background" };
            }
        }
        for (const value of Object.values(this.system.background.decreased)) {
            if (value && value != "blank") {
                if (!changes["system"]["skills"]) changes["system"]["skills"] = {}
                if (!changes["system"]["skills"][value]) changes["system"]["skills"][value] = {}
                if (!changes["system"]["skills"][value]['value']) changes["system"]["skills"][value]['value'] = {}
                if (!changes["system"]["skills"][value]['value']['mod']) changes["system"]["skills"][value]['value']['mod'] = {}
                changes["system"]["skills"][value]['value']['mod'][foundry.utils.randomID()] = { mode: 'add', value: -1, source: "Skill Background" };
            }
        }
        if (game.settings.get("ptu", "variant.spiritPlaytest")) {
            if (!changes["system"]["modifiers"]) changes["system"]["modifiers"] = {}
            if (!changes["system"]["modifiers"]["acBonus"]) changes["system"]["modifiers"]["acBonus"] = {}
            if (!changes["system"]["modifiers"]["acBonus"]["mod"]) changes["system"]["modifiers"]["acBonus"]["mod"] = {}
            if (!changes["system"]["modifiers"]["evasion"]) changes["system"]["modifiers"]["evasion"] = {}
            if (!changes["system"]["modifiers"]["evasion"]["physical"]) changes["system"]["modifiers"]["evasion"]["physical"] = {}
            if (!changes["system"]["modifiers"]["evasion"]["physical"]["mod"]) changes["system"]["modifiers"]["evasion"]["physical"]["mod"] = {}
            if (!changes["system"]["modifiers"]["evasion"]["special"]) changes["system"]["modifiers"]["evasion"]["special"] = {}
            if (!changes["system"]["modifiers"]["evasion"]["special"]["mod"]) changes["system"]["modifiers"]["evasion"]["special"]["mod"] = {}
            if (!changes["system"]["modifiers"]["evasion"]["speed"]) changes["system"]["modifiers"]["evasion"]["speed"] = {}
            if (!changes["system"]["modifiers"]["evasion"]["speed"]["mod"]) changes["system"]["modifiers"]["evasion"]["speed"]["mod"] = {}
            if (!changes["system"]["modifiers"]["critRange"]) changes["system"]["modifiers"]["critRange"] = {}
            if (!changes["system"]["modifiers"]["critRange"]["mod"]) changes["system"]["modifiers"]["critRange"]["mod"] = {}
            if (!changes["system"]["modifiers"]["saveChecks"]) changes["system"]["modifiers"]["saveChecks"] = {}
            if (!changes["system"]["modifiers"]["saveChecks"]["mod"]) changes["system"]["modifiers"]["saveChecks"]["mod"] = {}
            if (!changes["system"]["modifiers"]["skillBonus"]) changes["system"]["modifiers"]["skillBonus"] = {}
            if (!changes["system"]["modifiers"]["skillBonus"]["mod"]) changes["system"]["modifiers"]["skillBonus"]["mod"] = {}
            switch (this.system.spirit.value) {
                case 5:
                case 4:
                case 3: {
                    changes["system"]["modifiers"]["acBonus"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 1, source: "Spirit" };
                    changes["system"]["modifiers"]["evasion"]["physical"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 1, source: "Spirit" };
                    changes["system"]["modifiers"]["evasion"]["special"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 1, source: "Spirit" };
                    changes["system"]["modifiers"]["evasion"]["speed"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 1, source: "Spirit" };
                    changes["system"]["modifiers"]["critRange"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 1, source: "Spirit" };
                    changes["system"]["modifiers"]["saveChecks"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 2, source: "Spirit" };
                    changes["system"]["modifiers"]["skillBonus"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 2, source: "Spirit" };
                    break;
                }
                case 2: {
                    changes["system"]["modifiers"]["saveChecks"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 2, source: "Spirit" };
                    changes["system"]["modifiers"]["skillBonus"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 2, source: "Spirit" };
                    break;
                }
                case 1: {
                    changes["system"]["modifiers"]["skillBonus"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: 2, source: "Spirit" };
                    break;
                }
                case -1: {
                    changes["system"]["modifiers"]["skillBonus"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -2, source: "Spirit" };
                    break;
                }
                case -2: {
                    changes["system"]["modifiers"]["saveChecks"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -2, source: "Spirit" };
                    changes["system"]["modifiers"]["skillBonus"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -2, source: "Spirit" };
                    break;
                }
                case -3: {
                    changes["system"]["modifiers"]["acBonus"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -1, source: "Spirit" };
                    changes["system"]["modifiers"]["evasion"]["physical"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -1, source: "Spirit" };
                    changes["system"]["modifiers"]["evasion"]["special"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -1, source: "Spirit" };
                    changes["system"]["modifiers"]["evasion"]["speed"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -1, source: "Spirit" };
                    changes["system"]["modifiers"]["critRange"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -1, source: "Spirit" };
                    changes["system"]["modifiers"]["saveChecks"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -2, source: "Spirit" };
                    changes["system"]["modifiers"]["skillBonus"]["mod"][foundry.utils.randomID()] = { mode: 'add', value: -2, source: "Spirit" };
                    break;
                }
            }
        }
        this.system.changes = foundry.utils.mergeObject(
            this.system.changes,
            changes
        );
    }

    /** @override */
    async _preUpdate(changed, options, userId) {
        const skipLevelUp = (()=>{
            if (!game.settings.get("ptu", "automation.levelUpScreen")) return true;
            // Milestone XP mode
            if (game.settings.get("ptu", "variant.pokemonAdvancement") === "milestones") {
                return (changed.system?.level?.milestones ?? null) === null || changed.system.level.milestones === this.system.level.milestones;
            }
            // Normal XP mode
            return (changed.system?.level?.exp ?? null) === null || changed.system.level.exp === this.system.level.exp;
        })();
        if (skipLevelUp)
            return super._preUpdate(changed, options, userId);

        const newLevel = this._calculateLevel({ exp: changed.system.level.exp, milestones: changed.system.level.milestones });
        if (newLevel <= this.system.level.current) return super._preUpdate(changed, options, userId);

        // If the actor has no species yet or the species is being updated, skip the level-up screen.
        if (!this.species || !!changed?.items?.find(i=>i.type=="species")) return super._preUpdate(changed, options, userId);

        const actor = this;

        const result = await new Promise((resolve, _) => {
            const form = new LevelUpForm(actor, {
                newExp: changed.system.level.exp,
                newLevel,
                resolve
            })
            form.render(true);
        });

        if (result) {
            if (result.changed) foundry.utils.mergeObject(changed, result.changed);
            options.ptu ??= {};
            options.ptu[this.id] = {
                oldMaxHp: this.system.health.max,
            };
        }

        await super._preUpdate(changed, options, userId);

        const toAdd = [];
        const toRemove = [];

        if (result?.evolution && result.evolution.slug !== this.species.slug) {
            toAdd.push(result.evolution.toObject());
            const update = {}
            const tokenUpdates = {};

            const curImg = await PokemonGenerator.getImage(this.species, { gender: this.system.gender, shiny: this.system.shiny }) ?? this.img;
            const curTokenImg = await (async () => {
                const tokenImageExtension = game.settings.get("ptu", "generation.defaultTokenImageExtension");
                if (tokenImageExtension === ".webm") {
                    const tokenImg = await PokemonGenerator.getTokenImage(this.species, { gender: this.system.gender, shiny: this.system.shiny });
                    if (tokenImg) return tokenImg;
                    return curImg;
                }
                if(curImg.endsWith(tokenImageExtension)) return curImg;
                const actorImageExtension = game.settings.get("ptu", "generation.defaultImageExtension");
                return curImg.replace(actorImageExtension, tokenImageExtension);
            })();
            const newImg = await PokemonGenerator.getImage(result.evolution, { gender: this.system.gender, shiny: this.system.shiny }) ?? this.img;
            const newTokenImg = await (async () => {
                const tokenImageExtension = game.settings.get("ptu", "generation.defaultTokenImageExtension");
                if (tokenImageExtension === ".webm") {
                    const tokenImg = await PokemonGenerator.getTokenImage(result.evolution, { gender: this.system.gender, shiny: this.system.shiny });
                    if (tokenImg) return tokenImg;
                    return newImg;
                }
                if(newImg.endsWith(tokenImageExtension)) return newImg;
                const actorImageExtension = game.settings.get("ptu", "generation.defaultImageExtension");
                return newImg.replace(actorImageExtension, tokenImageExtension);
            })();

            if (this.img === curImg) update.img = newImg;
            if (this.prototypeToken.texture.src === curTokenImg) {
                update["prototypeToken.texture.src"] = newTokenImg;
                tokenUpdates["texture.src"] = update["prototypeToken.texture.src"];
            }

            if (sluggify(this.name) == this.species.slug) {
                update.name = Handlebars.helpers.capitalizeFirst(result.evolution.name);
                tokenUpdates["name"] = update.name;
            }

            if (this.species.system.size.sizeClass != result.evolution.system.size.sizeClass) {
                const newSize = (() => {
                    const size = result.evolution.system.size.sizeClass;
                    switch (size) {
                        case "Tiny": return { width: 0.5, height: 0.5 };
                        case "Small": return { width: 1, height: 1 };
                        case "Medium": return { width: 1, height: 1 };
                        case "Large": return { width: 2, height: 2 };
                        case "Huge": return { width: 3, height: 3 };
                        case "Gigantic": return { width: 4, height: 4 };
                        default: return { width: 1, height: 1 };
                    }
                })();
                update["prototypeToken.width"] = newSize.width;
                update["prototypeToken.height"] = newSize.height;
                tokenUpdates["width"] = update["prototypeToken.width"];
                tokenUpdates["height"] = update["prototypeToken.height"];
            }

            if (Object.keys(update).length > 0) {
                foundry.utils.mergeObject(changed, foundry.utils.expandObject(update));
            }
            if (Object.keys(tokenUpdates).length > 0) {
                for (const token of this.getActiveTokens()) {
                    await token.document.update(tokenUpdates);
                }
            }
        }

        if (result?.moves.add?.length > 0 || result?.moves.remove?.length > 0) {
            const movesToAdd = result.moves.add;
            const movesToRemove = result.moves.remove;
            if (movesToAdd.length > 0) toAdd.push(...movesToAdd);
            if (movesToRemove.length > 0) toRemove.push(...movesToRemove.map(m => m.id ?? m._id));
        }

        if (result?.abilities?.add?.length > 0) {
            for (const ability of result.abilities.add) {
                const currentAbility = this.itemTypes.ability.find(a => a.slug === ability.slug);
                if (currentAbility && !currentAbility.flags?.ptu?.abilityChosen) {
                    await currentAbility.update({
                        "flags.ptu.abilityChosen": ability.tier
                    });
                }
                else if (!currentAbility) {
                    const newAbility = (await fromUuid(ability.uuid)).toObject();
                    newAbility.flags.ptu = foundry.utils.mergeObject(newAbility.flags?.ptu ?? {}, {
                        abilityChosen: ability.tier
                    });
                    toAdd.push(newAbility);
                }
            }
        }
        if (result?.abilities?.remove?.length > 0) {
            toRemove.push(...result.abilities.remove.map(a => a.id ?? a._id));
        }

        if (toRemove.length > 0) await this.deleteEmbeddedDocuments("Item", toRemove);
        if (toAdd.length > 0) await this.createEmbeddedDocuments("Item", toAdd);
    }

    /** @override */
    async onDayEnd() {
        await super.onDayEnd();
        const actorUpdate = {};
        const itemCreations = [];

        // Handle end-of-day Spirit recharging
        if (game.settings.get("ptu", "variant.spiritPlaytest") && this.trainer !== null) {
            // Spirit gets set to Friendship -2, unless it was at -3. Then it's Friendship -3.

            let newSpirit = this.system.friendship - 2;
            if (this.system.spirit.value <= -3) newSpirit -= 1;

            // if spirit was -2, lose a tick of hit points
            if (this.system.spirit.value <= -2) {
                actorUpdate["system.health.value"] = Math.max(this.system.health.value - this.system.health.tick, 0);
            }

            // if spirit was at -1, add the -1 penalty
            if (this.system.spirit.value <= -1) {
                itemCreations.push(foundry.utils.deepClone((await fromUuid("Compendium.ptu.effects.Item.I42OHlDF6lnNLp2I")).toObject()));
            }

            actorUpdate["system.spirit.value"] = newSpirit;
        }

        if (itemCreations.length > 0) await this.createEmbeddedDocuments("Item", itemCreations);
        if (Object.keys(actorUpdate).length > 0) await this.update(actorUpdate);
    }
}

export { PTUPokemonActor }