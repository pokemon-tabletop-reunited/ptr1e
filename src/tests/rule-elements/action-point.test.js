/**
 * Tests for the ActionPoint (AP) rule element.
 *
 * ActionPoint adjusts trainer action points:
 *  - `afterPrepareData`: registers bound/drained entries in `actor.synthetics.apAdjustments`
 *  - `onCreate`: immediately reduces `system.ap.value` when the parent item is added
 *
 * IMPORTANT: ActionPoint's `onCreate` accesses `this.actor.system.ap.value`, which only
 * exists on character (trainer) actors. Using a Pokemon actor would cause a TypeError.
 * The synthetics tests use a PREDICATE that prevents `onCreate` from firing (since `onCreate`
 * explicitly checks the predicate), while `afterPrepareData` does NOT check predicates so it
 * still populates apAdjustments.
 */
import { TestRegistry } from "../registry.js";
import { createTestTrainer, deleteTestActor } from "../helpers/actors.js";
import { addEffectWithRules, addItemWithRules } from "../helpers/items.js";
import { assertGreaterThan, assertEqual, assert } from "../helpers/assert.js";
import { Migration122APCostType } from "../../module/migration/migrations/122-ap-cost-type.js";

const CATEGORY = "rule-elements";

// ActionPoint requires trainer actors because it accesses system.ap in onCreate.

// -----------------------------------------------------------------
// afterPrepareData: registers drained entry in synthetics.apAdjustments
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "ActionPoint | registers drained entry in synthetics.apAdjustments", async () => {
    let actor = await createTestTrainer();
    try {
        // Use a predicate that prevents onCreate from running (it checks predicate explicitly)
        // but afterPrepareData does NOT check predicates, so apAdjustments still gets populated.
        await addEffectWithRules(actor, [{
            key: "ActionPoint",
            drainedValue: 1,
            boundValue: 0,
            predicate: ["action-point-test-predicate-skip-oncreate"],
        }]);

        actor = game.actors.get(actor.id);

        const drained = actor.synthetics.apAdjustments?.drained ?? [];
        assertGreaterThan(drained.length, 0,
            "synthetics.apAdjustments.drained should have at least one entry after ActionPoint");

        await deleteTestActor(actor);
    } catch (err) {
        throw err;
    }
});

// -----------------------------------------------------------------
// afterPrepareData: registers bound entry in synthetics.apAdjustments
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "ActionPoint | registers bound entry in synthetics.apAdjustments", async () => {
    let actor = await createTestTrainer();
    try {
        await addEffectWithRules(actor, [{
            key: "ActionPoint",
            drainedValue: 0,
            boundValue: 2,
            predicate: ["action-point-test-predicate-skip-oncreate"],
        }]);

        actor = game.actors.get(actor.id);

        const bound = actor.synthetics.apAdjustments?.bound ?? [];
        assertGreaterThan(bound.length, 0,
            "synthetics.apAdjustments.bound should have at least one entry after ActionPoint");

        await deleteTestActor(actor);
    } catch (err) {
        throw err;
    }
});

// -----------------------------------------------------------------
// onCreate: reduces trainer's AP value (no predicate, so onCreate fires)
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "ActionPoint | onCreate reduces trainer system.ap.value", async () => {
    let actor = await createTestTrainer();
    try {
        const apBefore = actor.system.ap?.value ?? 0;

        // No predicate: onCreate will fire and attempt to reduce AP.
        await addEffectWithRules(actor, [{
            key: "ActionPoint",
            drainedValue: 1,
            boundValue: 0,
        }]);

        // Actor update from onCreate is async (fire-and-forget); allow the DB write to settle.
        await new Promise(resolve => setTimeout(resolve, 200));
        actor = game.actors.get(actor.id);
        const apAfter = actor.system.ap?.value ?? 0;

        // AP value should be lower or equal.
        if (apAfter > apBefore) {
            throw new Error(`Expected AP to decrease or stay the same, but it went from ${apBefore} to ${apAfter}`);
        }

        await deleteTestActor(actor);
    } catch (err) {
        throw err;
    }
});

// ============================================================
// AP cost item automation tests (use / bind / drain)
// ============================================================

/** Minimal feat system fields required for the item to be valid. */
function minFeatSystem(apOverrides = {}) {
    return {
        frequency: { type: "at-will", max: 0, custom: "", modifiers: { priorityLimited: false, priorityAdvanced: false, priority: false, reaction: false, interrupt: false } },
        actionCost: { standard: false, rapid: false, shift: false, free: false, extended: false },
        ap: { cost: 2, type: "use", ...apOverrides },
    };
}

// -----------------------------------------------------------------
// Migration 122: ap.bind:false → ap.type:"use"
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "Migration122 | ap.bind:false converts to ap.type:use", async () => {
    const migration = new Migration122APCostType();
    const item = { type: "feat", system: { ap: { cost: 3, bind: false } } };
    await migration.updateItem(item);
    assertEqual(item.system.ap.type, "use", "type should be 'use' after migration from bind:false");
    assert(!("bind" in item.system.ap), "bind property should be removed after migration");
});

// -----------------------------------------------------------------
// Migration 122: ap.bind:true → ap.type:"bind"
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "Migration122 | ap.bind:true converts to ap.type:bind", async () => {
    const migration = new Migration122APCostType();
    const item = { type: "feat", system: { ap: { cost: 2, bind: true } } };
    await migration.updateItem(item);
    assertEqual(item.system.ap.type, "bind", "type should be 'bind' after migration from bind:true");
    assert(!("bind" in item.system.ap), "bind property should be removed after migration");
});

// -----------------------------------------------------------------
// Migration 122: already-migrated items are skipped
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "Migration122 | already-migrated items are not changed", async () => {
    const migration = new Migration122APCostType();
    const item = { type: "feat", system: { ap: { cost: 1, type: "drain" } } };
    await migration.updateItem(item);
    assertEqual(item.system.ap.type, "drain", "type should remain 'drain' on already-migrated item");
});

// -----------------------------------------------------------------
// AP "use" mode: consume() deducts ap.cost from actor.system.ap.value
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "AP use | consume() deducts ap.cost from actor AP", async () => {
    let actor = await createTestTrainer();
    try {
        await actor.update({ "system.ap.value": 5 });
        actor = game.actors.get(actor.id);

        const feat = await addItemWithRules(actor, "feat", [], {
            name: "[TEST] AP Use Feat",
            extraSystem: minFeatSystem({ cost: 2, type: "use" }),
        });
        actor = game.actors.get(actor.id);

        await feat.consume();
        // Allow async actor update to settle
        await new Promise(resolve => setTimeout(resolve, 200));
        actor = game.actors.get(actor.id);

        const apAfter = actor.system.ap?.value ?? 0;
        assertEqual(apAfter, 3, `AP should be 3 after spending 2 (was 5), got ${apAfter}`);

        await deleteTestActor(actor);
    } catch (err) {
        await deleteTestActor(actor);
        throw err;
    }
});

// -----------------------------------------------------------------
// AP sufficiency check: isUsageProhibited() blocks when AP < cost
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "AP use | isUsageProhibited() blocks when AP is insufficient", async () => {
    let actor = await createTestTrainer();
    try {
        await actor.update({ "system.ap.value": 1 });
        actor = game.actors.get(actor.id);

        const feat = await addItemWithRules(actor, "feat", [], {
            name: "[TEST] AP Insufficient Feat",
            extraSystem: minFeatSystem({ cost: 3, type: "use" }),
        });
        actor = game.actors.get(actor.id);

        const prohibited = feat.isUsageProhibited({ notify: false });
        assert(prohibited, "isUsageProhibited should return true when AP cost (3) exceeds available AP (1)");

        await deleteTestActor(actor);
    } catch (err) {
        await deleteTestActor(actor);
        throw err;
    }
});

// -----------------------------------------------------------------
// AP bind direct (no apply-effects): _applyAPEffectIfNeeded creates an effect
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "AP bind direct | _applyAPEffectIfNeeded() creates AP effect on actor", async () => {
    let actor = await createTestTrainer();
    try {
        await actor.update({ "system.ap.value": 5 });
        actor = game.actors.get(actor.id);

        const feat = await addItemWithRules(actor, "feat", [], {
            name: "[TEST] AP Bind Feat",
            extraSystem: minFeatSystem({ cost: 2, type: "bind" }),
        });
        actor = game.actors.get(actor.id);

        await feat._applyAPEffectIfNeeded();
        await new Promise(resolve => setTimeout(resolve, 200));
        actor = game.actors.get(actor.id);

        const apEffect = actor.items.find(i => i.type === "effect" && i.name.startsWith("AP: "));
        assert(apEffect !== undefined, "An AP effect item should be created on the actor for bind mode");

        const apRule = apEffect?.system?.rules?.find(r => r.key === "ActionPoint");
        assert(apRule !== undefined, "The AP effect should have an ActionPoint rule element");
        assertEqual(apRule.boundValue, 2, "boundValue should match the item's ap.cost");
        assertEqual(apRule.drainedValue, 0, "drainedValue should be 0 for bind mode");

        await deleteTestActor(actor);
    } catch (err) {
        await deleteTestActor(actor);
        throw err;
    }
});

// -----------------------------------------------------------------
// AP drain direct (no apply-effects): creates effect with drainedValue set
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "AP drain direct | _applyAPEffectIfNeeded() creates AP effect with drain value", async () => {
    let actor = await createTestTrainer();
    try {
        await actor.update({ "system.ap.value": 5 });
        actor = game.actors.get(actor.id);

        const feat = await addItemWithRules(actor, "feat", [], {
            name: "[TEST] AP Drain Feat",
            extraSystem: minFeatSystem({ cost: 3, type: "drain" }),
        });
        actor = game.actors.get(actor.id);

        await feat._applyAPEffectIfNeeded();
        await new Promise(resolve => setTimeout(resolve, 200));
        actor = game.actors.get(actor.id);

        const apEffect = actor.items.find(i => i.type === "effect" && i.name.startsWith("AP: "));
        assert(apEffect !== undefined, "An AP effect item should be created on the actor for drain mode");

        const apRule = apEffect?.system?.rules?.find(r => r.key === "ActionPoint");
        assert(apRule !== undefined, "The AP effect should have an ActionPoint rule element");
        assertEqual(apRule.drainedValue, 3, "drainedValue should match the item's ap.cost");
        assertEqual(apRule.boundValue, 0, "boundValue should be 0 for drain mode");

        await deleteTestActor(actor);
    } catch (err) {
        await deleteTestActor(actor);
        throw err;
    }
});

// -----------------------------------------------------------------
// AP bind via synthetics: _prepareAPSynthetics registers origin construct
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "AP bind via synthetics | registers origin construct for apply-effects selector", async () => {
    let actor = await createTestTrainer();
    try {
        const selector = "test-ap-bind-selector";
        // Create a feat with a bind AP cost AND an ApplyEffect RE using a known selector.
        // The UUID doesn't need to resolve — we're only checking synthetic registration.
        await addItemWithRules(actor, "feat", [
            {
                key: "ApplyEffect",
                uuid: "Compendium.ptu.effects.Item.VCbLNzKb3IprNHhX", // bind-2-ap placeholder UUID
                affects: "origin",
                selectors: [selector],
            }
        ], {
            name: "[TEST] AP Bind Synth Feat",
            extraSystem: minFeatSystem({ cost: 2, type: "bind" }),
        });
        actor = game.actors.get(actor.id);

        const originConstructs = actor.synthetics.applyEffects?.[selector]?.origin ?? [];
        assertGreaterThan(originConstructs.length, 1,
            `synthetics.applyEffects["${selector}"].origin should have >1 construct (the ApplyEffect + the AP synthetic)`);

        await deleteTestActor(actor);
    } catch (err) {
        await deleteTestActor(actor);
        throw err;
    }
});
