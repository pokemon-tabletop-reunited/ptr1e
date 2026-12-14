import { PTUSkills, PTUActor } from "../index.js";
import { calculateEvasions, calculatePTStatTotal, calculateOldStatTotal, calculateStatTotal, calcLevelCap } from "../helpers.js";
import { calculateTrainerCapabilities } from "./capabilities.js";
import { PTUModifier } from "../modifiers.js";
import { sluggify } from "../../../util/misc.js";

class PTUTrainerActor extends PTUActor {

    get allowedItemTypes() {
        return ["feat", "edge", "move", "contestmove", "ability", "item", "pokeball", "capability", "effect", "condition", "dexentry", "recipe"]
    }

    get apl() {
        // the average level of the top 3 party members
        const party = game.actors.filter(a => a.hasPlayerOwner && a.flags?.ptu?.party?.trainer === this.id && !a.flags?.ptu?.party?.boxed);
        const topParty = party.sort((a, b) => b.system.level.current - a.system.level.current).slice(0, 3);
        const totalLevel = topParty.reduce((sum, actor) => sum + actor.system.level.current, 0);
        return topParty.length > 0 ? totalLevel / topParty.length : 0;
    }

    get trainerTierNum() {
        return this._calculateTrainerTier();
    }

    get trainerTier() {
        // based on the trainer's level and variant.trainerAdvancement
        const level = this.system.level.current;
        const advancement = game.settings.get("ptu", "variant.trainerAdvancement");
        const progression = CONFIG.PTU.data.trainerProgressions[advancement] ?? CONFIG.PTU.data.trainerProgressions["ptr-update"];
        // count how many tiers are below or at the level
        let tier = 0;
        for (const t of Object.keys(progression.tier)) {
            if (level >= t && t > tier) tier = t;
        }
        return progression.tier[tier] ?? "Unknown";
    }

    /**
     * Get EXP Training data without side effects and duplicating other data effects
     * Calculates trainer level and milestone data for Pokemon EXP Training Level Cap
     * 
     * This method should function even if the actor has not yet been prepared.
     * 
     * @returns {Object} Object with level, milestones, milestoneMultiplier, and expTrainingLevelCap
     */
    getExpTrainingData() {
        const level = this._calculateLevel();
        const trainerTier = this._calculateTrainerTier();
        const trainerTierMultiplier = 2 * trainerTier;

        return {
            level,
            trainerTier,
            trainerTierMultiplier,
            expTrainingLevelCap: level * trainerTierMultiplier
        };
    }

    _calculateTrainerTier() {
        // based on the trainer's level and variant.trainerAdvancement
        const level = this._calculateLevel();
        const advancement = game.settings.get("ptu", "variant.trainerAdvancement");
        const progression = CONFIG.PTU.data.trainerProgressions[advancement] ?? CONFIG.PTU.data.trainerProgressions["ptr-update"];
        // count how many tiers are below or at the level
        let tier = 0;
        for (const t of Object.keys(progression.tier)) {
            if (level >= t) tier++;
        }
        return tier;
    }

    _calculateDexExp() {
        return game.settings.get("ptu", "variant.useDexExp") == true
            ? (this.system.dex?.owned?.length || 0)
            : 0;
    }

    _calculateLevel({ exp, milestones, dexExp, trainerAdvancementVariant, pokemonAdvancementVariant }={}) {
        trainerAdvancementVariant ??= game.settings.get("ptu", "variant.trainerAdvancement");
        dexExp ??= this._calculateDexExp();

        const levelUpRequirement = trainerAdvancementVariant === "short-track" ? 20 : 10;

        const maxLevel = CONFIG.PTU.data.trainerProgressions[trainerAdvancementVariant]?.cap ?? 50; 

        return Math.clamp(
            1
            + Number(this.system.level.milestones)
            + Math.trunc((Number(this.system.level.miscexp) / levelUpRequirement) + (Number(dexExp) / levelUpRequirement)),
            1,
            maxLevel
        );
    }

    _calculateStatTotal({levelModifier, ...other}={}) {
        levelModifier ??= 1;
        const trainerAdvancement = game.settings.get("ptu", "variant.trainerAdvancement");
        const tlModifier = CONFIG.PTU.data.trainerProgressions[trainerAdvancement]?.tlModifier ?? 1;
        return super._calculateStatTotal({levelModifier: levelModifier * tlModifier, ...other});
    }

    _calculateSkillRanks() {
        const skills = foundry.utils.deepClone(this.system.skills)
        for (let [key, skill] of Object.entries(skills)) {
            skill.slug = key;
            skill.value.total = skill.value.value + skill.value.mod;
            skill.rank = PTUSkills.getRankSlug(skill.value.total);
            skill.modifier.total = skill.modifier.value + skill.modifier.mod + (this.system.modifiers.skillBonus?.total ?? 0);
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

            contests.stats[stat].dice = contests.stats[stat].stats.total + contests.voltage.value;
        }

        contests.appeal.mod ??= 0;
        contests.appeal.total = contests.appeal.value + contests.appeal.mod;

        return contests;
    }
 
    /** @override */
    prepareBaseData() {
        super.prepareBaseData();

        const system = this.system;

        // Add Skill Background traits
        for (const skill of Object.values(system.background.pathetic)) {
            if (system.skills[skill]) {
                system.skills[skill].value.mod -= 1;
            }
        }
        const { adept, novice } = system.background;
        if (system.skills[adept]) {
            system.skills[adept].value.mod += 2;
        }
        if (system.skills[novice]) {
            system.skills[novice].value.mod += 1;
        }

        system.level.dexexp = this._calculateDexExp();
        system.level.current = this._calculateLevel();

        // Set attributes which are underrived data
        this.attributes = {
            // "skills": Object.fromEntries(
            //     Object.entries(system.skills)
            //         .map(([key, value]) => ([key, value.value.total]))
            // ),
            level: { current: system.level.current },
            health: { current: system.health.value, temp: system.tempHp, injuries: system.health.injuries },
            skills: {}
        }
    }

    /** @override */
    onPrepareDerivedData() {
        super.onPrepareDerivedData?.();
        const system = this.system;

        // Prepare data with Mods
        for (let [key, mod] of Object.entries(system.modifiers)) {
            // Skip these modifiers
            if (["hardened", "flinch_count", "immuneToEffectDamage", "typeOverwrite", "capabilities"].includes(key)) continue;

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

        system.skills = this._calculateSkillRanks();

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

        // Use Data
        system.levelUpPoints = (() => {
            switch (game.settings.get("ptu", "variant.trainerAdvancement")) {
                case "original": return system.level.current;
                case "data-revamp": return system.level.current * 2;
                case "short-track": {
                    let points = system.level.current * 2;
                    if (system.level.current >= 5) points += 5;
                    if (system.level.current >= 10) points += 5;
                    if (system.level.current >= 15) points += 5;
                    if (system.level.current >= 20) points += 5;
                    if (system.level.current == 25) points += 15;
                    return points;
                };
                case "ptr-update": {
                    let points = system.level.current;
                    if (system.level.current >= 5) points += 3;
                    if (system.level.current >= 10) points += 5;
                    if (system.level.current >= 20) points += 5;
                    if (system.level.current >= 25) points += 3;
                    if (system.level.current >= 35) points += 5;
                    return points;
                }
                case "long-track": return system.level.current;
            }
        })() + system.modifiers.statPoints.total + 9;

        system.stats = this._calcBaseStats();
        const result = this._calculateStatTotal();

        system.stats = result.stats;
        system.levelUpPoints = system.levelUpPoints - result.pointsSpend;

        system.health.total = 10 + (system.level.current * (["data-revamp", "short-track"].includes(game.settings.get("ptu", "variant.trainerAdvancement")) ? 4 : (game.settings.get("ptu", "variant.trainerAdvancement") === "long-track" ? 1 : 2))) + (system.stats.hp.total * 3);
        system.health.max = system.health.injuries > 0 ? Math.trunc(system.health.total * (1 - ((system.modifiers.hardened ? Math.min(system.health.injuries, 5) : system.health.injuries) / 10))) : system.health.total;

        system.health.percent = Math.round((system.health.value / system.health.max) * 100);
        system.health.totalPercent = Math.round((system.health.value / system.health.total) * 100);
        system.health.tick = Math.floor(system.health.total / 10);

        system.evasion = calculateEvasions(system, this.flags?.ptu, this.items);
        system.capabilities = calculateTrainerCapabilities(system.skills, this.items, (system.stats.spd.stage.value + system.stats.spd.stage.mod), system.modifiers.capabilities, this.rollOptions.conditions?.["slowed"]);

        system.feats = {
            total: this.items.filter(x => x.type == "feat" && !x.system.free).length,
            max: (() => {
                const advancement = game.settings.get("ptu", "variant.trainerAdvancement");
                const progression = CONFIG.PTU.data.trainerProgressions[advancement]
                    ?? CONFIG.PTU.data.trainerProgressions["ptr-update"];
                const level = Number(system.level.current);

                // If the progression has per-level feature data, use it
                if (progression.features) {
                    let total = 0;
                    for (let lv = 1; lv <= level; lv++) total += progression.features[lv] ?? 0;
                    return total;
                }

                // Fallback to legacy hardcoded logic for progressions without per-level data
                switch (advancement) {
                    case "original": return 4 + Math.ceil(level / 2);
                    case "data-revamp": return 4 + level;
                    case "short-track": {
                        let feats = 4 + level;
                        if (level >= 5) feats += 1;
                        if (level >= 10) feats += 1;
                        if (level >= 15) feats += 1;
                        if (level >= 20) feats += 1;
                        if (level == 25) feats += 3;
                        return feats;
                    }
                    case "long-track": return 4 + Math.ceil(level / 2);
                    default: return 4 + Math.ceil(level / 2);
                }
            })() + (system.modifiers.featPoints?.total ?? 0)
        }

        system.edges = {
            total: this.items.filter(x => x.type == "edge" && !x.system.free).length,
            max: (() => {
                const advancement = game.settings.get("ptu", "variant.trainerAdvancement");
                const progression = CONFIG.PTU.data.trainerProgressions[advancement]
                    ?? CONFIG.PTU.data.trainerProgressions["ptr-update"];
                const level = Number(system.level.current);

                // If the progression has per-level edge data, use it
                if (progression.edges) {
                    let total = 0;
                    for (let lv = 1; lv <= level; lv++) total += progression.edges[lv] ?? 0;
                    return total;
                }

                // Fallback to legacy hardcoded logic for progressions without per-level data
                switch (advancement) {
                    case "original": {
                        let edges = 4 + Math.floor(level / 2);
                        if (level >= 2) edges += 1;
                        if (level >= 6) edges += 1;
                        if (level >= 12) edges += 1;
                        return edges;
                    }
                    case "data-revamp": {
                        let edges = 4 + level;
                        if (level >= 2) edges += 1;
                        if (level >= 6) edges += 1;
                        if (level >= 12) edges += 1;
                        return edges;
                    }
                    case "short-track": {
                        let edges = 4 + level;
                        if (level >= 2) edges += 1;
                        if (level >= 6) edges += 1;
                        if (level >= 10) edges += 1;
                        if (level >= 12) edges += 1;
                        if (level >= 15) edges += 1;
                        if (level >= 20) edges += 2;
                        if (level == 25) edges += 3;
                        return edges;
                    }
                    case "long-track": {
                        let edges = 4 + Math.floor(level / 2);
                        if (level >= 10) edges += 1;
                        if (level >= 20) edges += 1;
                        return edges;
                    }
                    default: {
                        let edges = 4 + Math.floor(level / 2);
                        if (level >= 2) edges += 1;
                        return edges;
                    }
                }
            })() + (system.modifiers.edgePoints?.total ?? 0)
        }

        system.ap.bound = Number(this.synthetics.apAdjustments.bound.map(b => b.value).reduce((a, b) => a + b, 0)) || 0
        system.ap.drained = Number(this.synthetics.apAdjustments.drained.map(d => d.value).reduce((a, b) => a + b, 0)) || 0
        system.ap.max = this.baseMaxAp - system.ap.bound - system.ap.drained

        system.initiative = { value: system.stats.spd.total + system.modifiers.initiative.total };

        // Contests
        this.contests = this._calculateContestStats();

        this.attributes.health.max = system.health.max;

        // Max level the trainer can control at minimum friendship (friendship = 0)
        system.level.minControlLevel = calcLevelCap({ trainerLevel: this.system.level.current ?? 0, friendship: 0 });
        // Max level the trainer can control at maximum friendship (friendship = 5)
        system.level.maxControlLevel = calcLevelCap({ trainerLevel: this.system.level.current ?? 0, friendship: 5 });
    }

    get baseMaxAp() {
        return 5 + Math.floor(this.system.level.current / 5);
    }

    async onSceneEnd() {
        await super.onSceneEnd();

        const updates = {};
        // restore all AP that isn't drained or still bound
        if (this.system?.ap?.value ?? 0 < this.system?.ap?.max ?? 0) {
            updates["system.ap.value"] = this.system?.ap?.max ?? 0;
        }
        if (Object.keys(updates).length) await this.update(updates);
    }

    async onDayEnd() {
        await super.onDayEnd();

        const updates = {};
        // restore all AP that isn't still bound
        if ((this.system?.ap?.value ?? 0) < (this.system?.ap?.max ?? 0)) {
            updates["system.ap.value"] = this.system?.ap?.max ?? 0
        }
        if (Object.keys(updates).length) await this.update(updates);
    }

    _calcBaseStats() {
        const stats = foundry.utils.duplicate(this.system.stats);

        for (const stat of Object.keys(stats)) {
            if (stat === "hp") stats[stat].base = 10;
            else stats[stat].base = 5;

            stats[stat].value = stats[stat].base + this.system.modifiers?.baseStats?.[stat]?.total ?? 0;
        }

        return stats;
    }

    /** @override */
    _setDefaultChanges() {
        super._setDefaultChanges();
        const changes = { system: {} };
        for (const value of Object.values(this.system.background.pathetic)) {
            if (value && value != "blank") {
                if (!changes["system"]["skills"]) changes["system"]["skills"] = {}
                if (!changes["system"]["skills"][value]) changes["system"]["skills"][value] = {}
                if (!changes["system"]["skills"][value]['value']) changes["system"]["skills"][value]['value'] = {}
                if (!changes["system"]["skills"][value]['value']['mod']) changes["system"]["skills"][value]['value']['mod'] = {}
                changes["system"]["skills"][value]['value']['mod'][foundry.utils.randomID()] = { mode: 'add', value: -1, source: "Pathetic Background Skills" };
            }
        }
        const { adept, novice } = this.system.background;
        if (adept && adept != "blank") {
            if (!changes["system"]["skills"]) changes["system"]["skills"] = {}
            if (!changes["system"]["skills"][adept]) changes["system"]["skills"][adept] = {}
            if (!changes["system"]["skills"][adept]['value']) changes["system"]["skills"][adept]['value'] = {}
            if (!changes["system"]["skills"][adept]['value']['mod']) changes["system"]["skills"][adept]['value']['mod'] = {}
            changes["system"]["skills"][adept]['value']['mod'][foundry.utils.randomID()] = { mode: 'add', value: 2, source: "Adept Background Skill" };
        }
        if (novice && novice != "blank") {
            if (!changes["system"]["skills"]) changes["system"]["skills"] = {}
            if (!changes["system"]["skills"][novice]) changes["system"]["skills"][novice] = {}
            if (!changes["system"]["skills"][novice]['value']) changes["system"]["skills"][novice]['value'] = {}
            if (!changes["system"]["skills"][novice]['value']['mod']) changes["system"]["skills"][novice]['value']['mod'] = {}
            changes["system"]["skills"][novice]['value']['mod'][foundry.utils.randomID()] = { mode: 'add', value: 1, source: "Novice Background Skill" };
        }
        changes.system.maxAp = {
            1: {
                source: "Level",
                mode: "add",
                value: this.baseMaxAp,
            }
        }
        let maxApIndex = 2
        this.synthetics.apAdjustments.bound.filter(b => Number(b.value)).forEach(b => {
            changes.system.maxAp[maxApIndex++] = {
                source: `${fromUuidSync(b.sourceUuid).name} (Bound)`,
                mode: "add",
                value: - b.value
            }
        })
        this.synthetics.apAdjustments.drained.filter(b => Number(b.value)).forEach(b => {
            changes.system.maxAp[maxApIndex++] = {
                source: `${fromUuidSync(b.sourceUuid).name} (Drained)`,
                mode: "add",
                value: - b.value
            }
        })
        this.system.changes = foundry.utils.mergeObject(
            this.system.changes,
            changes
        );
    }
}


export { PTUTrainerActor }