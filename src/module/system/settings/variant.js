import { PTUSettingsMenu } from "./base.js";

const VariantSettingsConfig = {
    "useSessionBasedRecovery": {
        name: "PTU.Settings.Variant.UseSessionBasedRecovery.Name",
        hint: "PTU.Settings.Variant.UseSessionBasedRecovery.Hint",
        type: Boolean,
        default: false
    },
    "useTutorPoints": {
        name: "PTU.Settings.Variant.UseTutorPoints.Name",
        hint: "PTU.Settings.Variant.UseTutorPoints.Hint",
        type: Boolean,
        default: true
    },
    "useDexExp": {
        name: "PTU.Settings.Variant.UseDexExp.Name",
        hint: "PTU.Settings.Variant.UseDexExp.Hint",
        type: Boolean,
        default: false,
        requiresReload: true
    },
    "spiritPlaytest": {
        name: "PTU.Settings.Variant.SpiritPlaytest.Name",
        hint: "PTU.Settings.Variant.SpiritPlaytest.Hint",
        type: Boolean,
        default: true,
        requiresReload: true
    },
    "improvedStatsRework": {
        name: "PTU.Settings.Variant.ImprovedStatsRework.Name",
        hint: "PTU.Settings.Variant.ImprovedStatsRework.Hint",
        type: Boolean,
        default: true,
        requiresReload: true
    },
    "statCalculation": {
        name: "PTU.Settings.Variant.StatCalculation.Name",
        hint: "PTU.Settings.Variant.StatCalculation.Hint",
        type: String,
        choices: {
            "original": "PTU.Settings.Variant.StatCalculation.Original",
            "rework": "PTU.Settings.Variant.StatCalculation.StatRework",
            "improved-rework": "PTU.Settings.Variant.StatCalculation.ImprovedStatRework",
        },
        default: "improved-rework",
        requiresReload: true
    },
    "advancementRework": {
        name: "PTU.Settings.Variant.AdvancementRework.Name",
        hint: "PTU.Settings.Variant.AdvancementRework.Hint",
        type: Boolean,
        default: false,
        requiresReload: true,
        hide: true
    },
    "trainerAdvancement": {
        name: "PTU.Settings.Variant.trainerAdvancement.Name",
        hint: "PTU.Settings.Variant.trainerAdvancement.Hint",
        type: String,
        choices: {
            "original": "PTU.Settings.Variant.trainerAdvancement.Original",
            "data-revamp": "PTU.Settings.Variant.trainerAdvancement.DataRevamp",
            "short-track": "PTU.Settings.Variant.trainerAdvancement.ShortTrack",
            "ptr-update": "PTU.Settings.Variant.trainerAdvancement.PTRUpdate",
            "long-track": "PTU.Settings.Variant.trainerAdvancement.LongTrack",
        },
        default: "ptr-update",
        requiresReload: true,
    },
    "pokemonAdvancement": {
        name: "PTU.Settings.Variant.PokemonAdvancement.Name",
        hint: "PTU.Settings.Variant.PokemonAdvancement.Hint",
        type: String,
        choices: {
            "exp": "PTU.Settings.Variant.PokemonAdvancement.Exp",
            "milestones": "PTU.Settings.Variant.PokemonAdvancement.Milestones",
            "level-tied": "PTU.Settings.Variant.PokemonAdvancement.LevelTied"
        },
        default: "exp",
    },
    "useContestRules": {
        name: "PTU.Settings.Variant.UseContestRules.Name",
        hint: "PTU.Settings.Variant.UseContestRules.Hint",
        type: Boolean,
        default: true,
        requiresReload: true
    },
    "usePP": {
        name: "PP Variant",
        hint: "Enable the PP (Power Points) variant rule. Items gain a PP cost and actors have a PP pool of 64.",
        type: Boolean,
        default: false,
    },
    "controllabelLevelCapFormula": {
        name: "PTU.Settings.Variant.ControllabelLevelCapFormula.Name",
        hint: "PTU.Settings.Variant.ControllabelLevelCapFormula.Hint",
        type: String,
        choices: {
            "none": "PTU.Settings.Variant.ControllabelLevelCapFormula.None",
            "directTrainerLevel": "PTU.Settings.Variant.ControllabelLevelCapFormula.DirectTrainerLevel",
            "friendshipSpirit": "PTU.Settings.Variant.ControllabelLevelCapFormula.FriendshipSpirit",
            "simplifiedFriendship": "PTU.Settings.Variant.ControllabelLevelCapFormula.SimplifiedFriendship"
        },
        default: "friendshipSpirit",
        requiresReload: true
    },
    "levelCapAffectsLoafing": {
        name: "PTU.Settings.Variant.LevelCapAffectsLoafing.Name",
        hint: "PTU.Settings.Variant.LevelCapAffectsLoafing.Hint",
        type: Boolean,
        default: false,
        requiresReload: false,
    }
}

export class VariantSettings extends PTUSettingsMenu {
    static namespace = "variant";

    static get settings() {
        return VariantSettingsConfig;
    }

    static get SETTINGS() {
        return Object.keys(VariantSettingsConfig);
    }

    /** @override */
    async _updateObject(event, data) {
        await super._updateObject(event, data);

        if(game.settings.get("ptu", "variant.trainerAdvancement") === "data-revamp" && game.settings.get("ptu", "variant.useDexExp")) {
            return game.settings.set("ptu", "variant.useDexExp", false);
        }
    }
}