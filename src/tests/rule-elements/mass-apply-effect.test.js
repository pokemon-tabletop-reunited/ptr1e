import { MassApplyEffectRuleElement } from "../../module/rules/rule-element/mass-apply-effect.js";
import { TestRegistry } from "../registry.js";
import { createTestPokemonNoSpecies, deleteTestActor } from "../helpers/actors.js";
import { addEffectWithRules } from "../helpers/items.js";
import { assertDefined, assert } from "../helpers/assert.js";
import { findItemInCompendium } from "../../util/misc.js";

const CATEGORY = "rule-elements";

// -----------------------------------------------------------------
// Static: rule element is registered and not ignored
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "MassApplyEffect | rule element is registered and not ignored", async () => {
    let actor = await createTestPokemonNoSpecies();
    try {
        const effectItem = await findItemInCompendium({ type: "effect", name: "Burned" });
        if (!effectItem) throw new Error("Could not find 'Burned' in the effects compendium.");

        await addEffectWithRules(actor, [{
            key: "MassApplyEffect",
            uuid: effectItem.uuid,
            mode: "party",
        }]);

        actor = game.actors.get(actor.id);
        const rule = actor.rules.find(r => r instanceof MassApplyEffectRuleElement);
        assertDefined(rule, "MassApplyEffect rule element should be present on actor.rules");
        assert(!rule.ignored, "MassApplyEffect rule element should not be ignored");
    } finally {
        await deleteTestActor(actor);
    }
});

// -----------------------------------------------------------------
// Party mode: applies effect to party actors and respects includeSelf
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "MassApplyEffect | party mode applies effect to party actors", async () => {
    let sourceActor = await createTestPokemonNoSpecies({ system: { alliance: "opposition" } });
    let targetActor = await createTestPokemonNoSpecies({ system: { alliance: "party" } });
    try {
        const effectItem = await findItemInCompendium({ type: "effect", name: "Burned" });
        if (!effectItem) throw new Error("Could not find 'Burned' in the effects compendium.");

        await addEffectWithRules(sourceActor, [{
            key: "MassApplyEffect",
            uuid: effectItem.uuid,
            mode: "allies",
            includeSelf: false,
        }]);

        await MassApplyEffectRuleElement.applyToActors();

        targetActor = game.actors.get(targetActor.id);
        const applied = targetActor.items.find(i => i.flags?.ptu?.massApplyEffect);
        assertDefined(applied, "Effect should have been applied to the party-alliance target actor");

        // The source actor (opposition) should NOT have received the effect
        sourceActor = game.actors.get(sourceActor.id);
        const appliedToSource = sourceActor.items.find(i => i.flags?.ptu?.massApplyEffect);
        assert(!appliedToSource, "Effect should not be applied to the source (opposition) actor");
    } finally {
        await deleteTestActor(sourceActor);
        await deleteTestActor(targetActor);
    }
});

// -----------------------------------------------------------------
// Party mode: removes effect when source item is removed
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "MassApplyEffect | party mode removes effect when source item is deleted", async () => {
    let sourceActor = await createTestPokemonNoSpecies({ system: { alliance: "opposition" } });
    let targetActor = await createTestPokemonNoSpecies({ system: { alliance: "party" } });
    try {
        const effectItem = await findItemInCompendium({ type: "effect", name: "Burned" });
        if (!effectItem) throw new Error("Could not find 'Burned' in the effects compendium.");

        const sourceItem = await addEffectWithRules(sourceActor, [{
            key: "MassApplyEffect",
            uuid: effectItem.uuid,
            mode: "allies",
        }]);

        await MassApplyEffectRuleElement.applyToActors();

        targetActor = game.actors.get(targetActor.id);
        assertDefined(
            targetActor.items.find(i => i.flags?.ptu?.massApplyEffect),
            "Effect should be applied initially"
        );

        // Delete the source item, then re-sync
        await sourceItem.delete();
        await MassApplyEffectRuleElement.applyToActors();

        targetActor = game.actors.get(targetActor.id);
        assert(
            !targetActor.items.find(i => i.flags?.ptu?.massApplyEffect),
            "Effect should be removed after source item is deleted"
        );
    } finally {
        await deleteTestActor(sourceActor);
        await deleteTestActor(targetActor);
    }
});

// -----------------------------------------------------------------
// Deletion protection: cannot manually delete a mass-apply-effect item
// -----------------------------------------------------------------
TestRegistry.register(CATEGORY, "MassApplyEffect | mass-apply-effect items cannot be manually deleted", async () => {
    let sourceActor = await createTestPokemonNoSpecies({ system: { alliance: "opposition" } });
    let targetActor = await createTestPokemonNoSpecies({ system: { alliance: "party" } });
    try {
        const effectItem = await findItemInCompendium({ type: "effect", name: "Burned" });
        if (!effectItem) throw new Error("Could not find 'Burned' in the effects compendium.");

        await addEffectWithRules(sourceActor, [{
            key: "MassApplyEffect",
            uuid: effectItem.uuid,
            mode: "allies",
        }]);

        await MassApplyEffectRuleElement.applyToActors();

        targetActor = game.actors.get(targetActor.id);
        const applied = targetActor.items.find(i => i.flags?.ptu?.massApplyEffect);
        assertDefined(applied, "Effect should have been applied");

        // Attempt deletion without the bypass context flag
        await targetActor.deleteEmbeddedDocuments("Item", [applied.id]);

        targetActor = game.actors.get(targetActor.id);
        assertDefined(
            targetActor.items.find(i => i.id === applied.id),
            "Mass-apply-effect item should still be present (deletion should have been blocked)"
        );
    } finally {
        await deleteTestActor(sourceActor);
        await deleteTestActor(targetActor);
    }
});
