import { MassApplyEffectRuleElement } from "../../module/rules/rule-element/mass-apply-effect.js";

export const MassApplyEffectHooks = {
    listen() {
        const applyDebounced = foundry.utils.debounce(() => MassApplyEffectRuleElement.applyToActors(), 150);

        // A new token appeared on the scene – could enter an emanation or be a new party member
        Hooks.on("createToken", (_tokenDoc, _options, _userId) => {
            if (!game.user.isGM) return;
            applyDebounced();
        });

        // A token was removed – clean up any effects it may have held as a source or target
        Hooks.on("deleteToken", (_tokenDoc, _options, _userId) => {
            if (!game.user.isGM) return;
            applyDebounced();
        });

        // A token moved – re-evaluate emanation distances
        Hooks.on("updateToken", (_tokenDoc, changes, _options, _userId) => {
            if (!game.user.isGM) return;
            if (!("x" in changes || "y" in changes || "elevation" in changes)) return;
            applyDebounced();
        });

        // An item was added to an actor – may introduce a new MassApplyEffect RE
        Hooks.on("createItem", (item, options, _userId) => {
            if (!game.user.isGM) return;
            if (!item.parent) return;
            if (options.massApplyEffect) return; // Avoid re-entrancy from our own creations
            applyDebounced();
        });

        // An item was removed from an actor – may have been a source; clean up orphan effects
        Hooks.on("deleteItem", (item, options, _userId) => {
            if (!game.user.isGM) return;
            if (!item.parent) return;
            if (options.massApplyEffect) return; // Avoid re-entrancy from our own deletions
            applyDebounced();
        });

        // An item was updated – RE may have been enabled, disabled, or its rules changed
        Hooks.on("updateItem", (item, changes, _options, _userId) => {
            if (!game.user.isGM) return;
            if (!item.parent) return;
            const flat = foundry.utils.flattenObject(changes);
            const relevant = Object.keys(flat).some(k =>
                k === "system.enabled" || k.startsWith("system.rules")
            );
            if (!relevant) return;
            applyDebounced();
        });

        // An actor was removed – clean up any effects it sourced
        Hooks.on("deleteActor", (_actor, _options, _userId) => {
            if (!game.user.isGM) return;
            applyDebounced();
        });

        // Actor alliance changed – may gain/lose party membership
        Hooks.on("updateActor", (_actor, changes, _options, _userId) => {
            if (!game.user.isGM) return;
            if (!foundry.utils.hasProperty(changes, "system.alliance")) return;
            applyDebounced();
        });

        // Active scene changed – token presence and positions are now different
        Hooks.on("updateScene", (_scene, changes, _options, _userId) => {
            if (!game.user.isGM) return;
            if (!changes.active) return;
            applyDebounced();
        });

        // Initial sync when the game is ready
        Hooks.once("ready", () => {
            if (!game.user.isGM) return;
            MassApplyEffectRuleElement.applyToActors();
        });
    }
};
