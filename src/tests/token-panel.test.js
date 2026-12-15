/**
 * Integration tests for the Token Panel.
 *
 * These tests verify that the Token Panel's `getData()` correctly separates
 * Maneuver-tagged moves from regular attacks, and that the toggle flags work.
 *
 * Requirements:
 *   - An active scene must be loaded (canvas ready) for the full getData() test.
 *   - The actor-level split test does not require a scene.
 */
import { TestRegistry } from "./registry.js";
import { createTestPokemonNoSpecies, deleteTestActor } from "./helpers/actors.js";
import { addItemWithRules } from "./helpers/items.js";
import { placeToken, waitForCanvasToken, removeToken } from "./helpers/tokens.js";
import { assert, assertEqual, assertDefined } from "./helpers/assert.js";

const CATEGORY = "token-panel";

/** Skip test with a console warning if no active scene is loaded. */
function requireScene() {
    if (!canvas?.scene) {
        console.warn("PTU Tests | Skipping token-panel test — no active scene.");
        return false;
    }
    return true;
}

// ===========================================================================
// TEST 1 – Actor attacks: Maneuver keyword present on a Maneuver move.
// (No scene needed — exercises the data model, not the panel UI.)
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "Token Panel | Maneuver move has 'Maneuver' keyword in actor.attacks",
    async () => {
        let actor;
        try {
            actor = await createTestPokemonNoSpecies();

            // Add a regular move.
            await addItemWithRules(actor, "move", [], {
                name: "[TEST] Regular Move",
                extraSystem: { keywords: ["Target 1"] },
            });

            // Add a Maneuver-tagged move.
            await addItemWithRules(actor, "move", [], {
                name: "[TEST] Maneuver Move",
                extraSystem: { keywords: ["Maneuver", "Target 1"] },
            });

            actor = game.actors.get(actor.id);
            assertDefined(actor.attacks, "actor.attacks should be defined");

            const allMoves = [...actor.attacks.values()];
            const maneuverMoves = allMoves.filter(m => m.system.keywords?.includes("Maneuver"));
            const regularMoves = allMoves.filter(m => !m.system.keywords?.includes("Maneuver") && !m.system.isStruggle);

            assert(maneuverMoves.length >= 1, "At least one Maneuver-tagged move should be present in actor.attacks");
            assert(regularMoves.length >= 1, "At least one regular move should be present in actor.attacks");

            // The split logic used by getData():
            const splitManeuvers = allMoves.filter(m => !m.system.isStruggle && m.system.keywords?.includes("Maneuver"));
            const splitAttacks = allMoves.filter(m => !m.system.isStruggle && !m.system.keywords?.includes("Maneuver"));

            assert(
                splitManeuvers.every(m => m.system.keywords?.includes("Maneuver")),
                "All moves in splitManeuvers should have the Maneuver keyword"
            );
            assert(
                splitAttacks.every(m => !m.system.keywords?.includes("Maneuver")),
                "No move in splitAttacks should have the Maneuver keyword"
            );

            // Cross-check: nothing appears in both lists.
            const maneuverIds = new Set(splitManeuvers.map(m => m.id ?? m.realId));
            for (const move of splitAttacks) {
                assert(
                    !maneuverIds.has(move.id ?? move.realId),
                    `Move "${move.name}" should not appear in both attacks and maneuvers`
                );
            }
        } finally {
            await deleteTestActor(actor);
        }
    }
);

// ===========================================================================
// TEST 2 – Token Panel getData() correctly splits Maneuver moves.
// (Requires an active scene so a token can be selected.)
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "Token Panel | getData() puts Maneuver moves in maneuvers[], not attacks[]",
    async () => {
        if (!requireScene()) return;

        let actor, tokenDoc;
        const previousShowTokenPanel = game.user.settings.showTokenPanel;
        let success = false;

        try {
            actor = await createTestPokemonNoSpecies();

            await addItemWithRules(actor, "move", [], {
                name: "[TEST] Regular Move TP",
                extraSystem: { keywords: ["Target 1"] },
            });
            await addItemWithRules(actor, "move", [], {
                name: "[TEST] Maneuver Move TP",
                extraSystem: { keywords: ["Maneuver", "Target 1"] },
            });

            actor = game.actors.get(actor.id);

            tokenDoc = await placeToken(actor, canvas.scene, { x: 700, y: 700 });
            const canvasToken = await waitForCanvasToken(tokenDoc);
            assertDefined(canvasToken, "Canvas token must exist");

            // Select the token so it appears in canvas.tokens.controlled.
            canvasToken.control({ releaseOthers: true });

            // Ensure the panel will return data.
            if (!game.user.settings.showTokenPanel) {
                await game.user.setFlag("ptu", "settings.showTokenPanel", true);
            }

            const data = await game.ptu.tokenPanel.getData();
            assertDefined(data.actor, "getData() should return an actor after selecting a token");

            const { attacks, maneuvers } = data;
            assertDefined(attacks, "getData() should return an attacks array");
            assertDefined(maneuvers, "getData() should return a maneuvers array");

            // No Maneuver move should appear in attacks[].
            const maneuverInAttacks = attacks.some(a => a.keywords?.includes("Maneuver"));
            assert(!maneuverInAttacks, "Maneuver-tagged moves should not appear in getData().attacks");

            // No regular move should appear in maneuvers[].
            const regularInManeuvers = maneuvers.some(m => !m.keywords?.includes("Maneuver"));
            assert(!regularInManeuvers, "Regular moves should not appear in getData().maneuvers");

            // The Maneuver move should actually be in maneuvers[].
            const maneuverMoveFound = maneuvers.some(m => m.name === "[TEST] Maneuver Move TP");
            assert(maneuverMoveFound, "The Maneuver-tagged test move should appear in getData().maneuvers");

            // The regular move should actually be in attacks[].
            const regularMoveFound = attacks.some(a => a.name === "[TEST] Regular Move TP");
            assert(regularMoveFound, "The regular test move should appear in getData().attacks");

            canvasToken.release();
            success = true;
        } finally {
            // Restore showTokenPanel setting if we changed it.
            if (!previousShowTokenPanel) {
                await game.user.setFlag("ptu", "settings.showTokenPanel", false);
            }
            await removeToken(tokenDoc);
            await deleteTestActor(actor);
        }
    }
);

// ===========================================================================
// TEST 3 – show.maneuvers defaults to falsy (hidden) in getData().
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "Token Panel | show.maneuvers defaults to hidden in getData()",
    async () => {
        if (!requireScene()) return;

        let actor, tokenDoc;
        const previousShowTokenPanel = game.user.settings.showTokenPanel;

        try {
            actor = await createTestPokemonNoSpecies();
            tokenDoc = await placeToken(actor, canvas.scene, { x: 800, y: 700 });
            const canvasToken = await waitForCanvasToken(tokenDoc);
            canvasToken.control({ releaseOthers: true });

            if (!game.user.settings.showTokenPanel) {
                await game.user.setFlag("ptu", "settings.showTokenPanel", true);
            }

            // Clear the maneuvers show flag so we test the default.
            const currentShow = game.user.getFlag("ptu", "TokenPanel.show") ?? {};
            const { maneuvers: _removed, ...rest } = currentShow;
            await game.user.setFlag("ptu", "TokenPanel.show", rest);

            const data = await game.ptu.tokenPanel.getData();
            assert(!data.show.maneuvers, "show.maneuvers should default to falsy (hidden) when flag is not set");

            canvasToken.release();
        } finally {
            if (!previousShowTokenPanel) {
                await game.user.setFlag("ptu", "settings.showTokenPanel", false);
            }
            await removeToken(tokenDoc);
            await deleteTestActor(actor);
        }
    }
);
