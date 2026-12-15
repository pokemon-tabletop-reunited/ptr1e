import { PokemonGenerator } from "../module/actor/pokemon/generator.js"
import { GithubSyncManager } from "../module/apps/github-sync/manager.js"
import { CompendiumBrowser } from "../module/apps/compendium-browser/index.js"
import { MigrationSummary } from "../module/apps/migration-summary.js"
import { TokenPanel } from "../module/apps/token-panel.js"
import { StatusEffects } from "../module/canvas/status-effect.js"
import { MigrationList } from "../module/migration/index.js"
import { MigrationRunner } from "../module/migration/runner/index.js"
import { EffectTracker } from "../module/system/effect-tracker.js"
import { findItemInCompendium, querySpeciesCompendium } from "../util/misc.js"
import { resolveInjectedProperties, resolveValue } from "../util/value-resolver.js"
import { dexSync } from "./macros/dex-sync.js"
import { pokedex } from "./macros/pokedex.js"
import { applyRest } from "./macros/rest.js"
import { changeRotomForm } from "./macros/rotom-form-change.js"
import { TypeMatrix } from "../module/apps/type-matrix.js";
import { Weather } from "../module/apps/weather.js";
import { PTUPokemonTrainingSheet } from "../module/apps/pokemon-training/index.js";
import { PTUXpPoolSheet } from "../module/apps/xp-pool-sheet/sheet.js";
import { PTUTests } from "../tests/index.js";
import { PTUSessionEndApp } from "../module/apps/session-tracker/index.js";


const ASYNC_READY_HOOKS = [];

const GamePTU = {
    onInit() {
        const initData = {
            species: {
                query: querySpeciesCompendium,
                generator: PokemonGenerator
            },
            item: {
                get: (name, type) => findItemInCompendium({ type, name }),
            },
            StatusEffects,
            forms: {
                massGenerator: undefined
            },
            effectTracker: new EffectTracker(),
            resolver: {
                resolveInjectedProperties,
                resolveValue
            },
            migration: {
                MigrationList,
                MigrationRunner,
                MigrationSummary
            },
            weather: Weather,
            pokemonTraining: PTUPokemonTrainingSheet,
            xpPoolSheet: PTUXpPoolSheet,
            macros: {
                changeRotomForm,
                pokedex,
                applyRest,
                dexSync,
                initializeWorldNotes: (async () => {
                    if (game.folders.getName("Actor Notes")) {
                        return game.settings.set("ptu", "worldNotesFolder", game.folders.getName("Actor Notes").id)
                    }
        
                    const folder = await Folder.create({ name: "Actor Notes", type: "JournalEntry" });
                    return game.settings.set("ptu", "worldNotesFolder", folder.id)
                }),
                openPokemonTraining: (actor) => {
                    if (!actor) {
                        if (game.user.character === null) {
                            ui.notifications.error("No Character was set for this user.", { localize: true });
                            return;
                        }
                        actor = game.user.character;
                    }
                    new PTUPokemonTrainingSheet({actor}).render(true);
                }
            },
            tokenPanel: new TokenPanel(),
            github: GithubSyncManager,
            /**
             * Trigger the end-of-session friendship check.
             * Fires the `ptu.sessionEnd` hook (which the SessionTrackerHooks
             * listener uses to open the PTUSessionEndApp for the GM).
             */
            sessionEnd() {
                Hooks.callAll("ptu.sessionEnd");
            },
            registerReadyAsync(hook) {
                ASYNC_READY_HOOKS.push(hook);
            }
        }

        Weather._initializeGlobalEffects();

        game.ptu = foundry.utils.mergeObject(game.ptu ?? {}, initData)

        CONFIG.PTU.data.typeEffectiveness = game.settings.get("ptu", "type.typeEffectiveness") ?? CONFIG.PTU.data.typeEffectiveness;
    },
    onSetup() {},
    async onReady() {
        game.ptu.compendiumBrowser = new CompendiumBrowser();
        game.ptu.typeMatrix = new TypeMatrix()

        const actorPreparationPromises = [];

        // run all the ASYNC_READY_HOOKS
        for (const hook of ASYNC_READY_HOOKS) {
            actorPreparationPromises.push(hook());
        }

        // Pre-load all spirit actions for phantom display on actor sheets.
        // The cache is an array of Item documents; sheets filter to unowned ones.
        game.ptu.spiritActionCache = null;
        const spiritActionPack = game.packs.get("ptu.spirit-actions");
        if (spiritActionPack) {
            actorPreparationPromises.push(spiritActionPack.getDocuments().then(docs => {
                game.ptu.spiritActionCache = docs;
            }).catch(err => {
                console.error("PTU | Failed to load spirit action cache:", err);
            }));
        }

        // Pre-load all Maneuver moves for phantom display on actor sheets.
        game.ptu.maneuverCache = null;
        const movesPack = game.packs.get("ptu.moves");
        if (movesPack) {
            actorPreparationPromises.push(movesPack.getDocuments().then(docs => {
                game.ptu.maneuverCache = docs.filter(d => d.system?.keywords?.includes("Maneuver"));
            }).catch(err => {
                console.error("PTU | Failed to load maneuver cache:", err);
            }));
        }

        // re-prepare all actors
        await Promise.allSettled(actorPreparationPromises);

        // Re-prepare all actors for many reasons, including temporary species, keywords and phantom items.
        for (const actor of game.actors) {
            actor.refreshPreparedData();
        }
        // Also re-prepare synthetic actors (unlinked tokens on the active scene)
        for (const token of canvas.tokens?.placeables ?? []) {
            if (!token.actor?.isToken) continue;
            token.actor.reset();
        }
        // Re-prepare all items so they pick up keyword effects and rules
        for (const item of game.items.values()) {
            item.reset();
        }
        await game.ptu.tokenPanel.refresh({force: true});

        Hooks.on("targetToken", (user, _token, _targeted) => {
            if (user.id === game.user.id) game.ptu.tokenPanel.refresh();
        });

        if (game.user.isGM) {
            if (!game.settings.get("ptu", "worldNotesFolder") || game.folders.get(game.settings.get("ptu", "worldNotesFolder")) === null) {
                game.ptu.macros.initializeWorldNotes();
            }
        }

        // Expose integration test suite
        game.ptu.tests = PTUTests;
    }
}

export { GamePTU }