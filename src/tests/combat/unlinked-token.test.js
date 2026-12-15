/**
 * Integration tests for unlinked-token actor/item resolution in chat messages,
 * and for consistent token-UUID keying of attack outcomes.
 *
 * Requirements:
 *   - Tests marked "requires scene" need an active scene with a loaded canvas.
 *   - Tests 1-3 only need world actors (no scene required).
 */
import { TestRegistry } from "../registry.js";
import { createTestPokemonNoSpecies, createTestPokemon, deleteTestActor } from "../helpers/actors.js";
import { addItemWithRules } from "../helpers/items.js";
import { placeToken, waitForCanvasToken, removeToken } from "../helpers/tokens.js";
import { assert, assertEqual, assertDefined, assertGreaterThan } from "../helpers/assert.js";
import { findItemInCompendium } from "../../util/misc.js";
import { applyDamageFromMessage } from "../../module/message/damage.js";

const CATEGORY = "combat-integration";

/** Skip test with a console warning if no active scene is loaded. */
function requireScene() {
    if (!canvas?.scene) {
        console.warn("PTU Tests | Skipping unlinked-token test — no active scene.");
        return false;
    }
    return true;
}

/** Temporarily enable skipRollDialog, run fn, then restore. */
async function withSkipDialog(fn) {
    const previous = game.settings.get("ptu", "skipRollDialog");
    await game.settings.set("ptu", "skipRollDialog", true);
    try {
        return await fn();
    } finally {
        await game.settings.set("ptu", "skipRollDialog", previous);
    }
}

// ===========================================================================
// TEST – message.actor resolves a world (linked) actor UUID.
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "ChatMessagePTU | message.actor resolves world actor UUID",
    async () => {
        let actor, msg;
        try {
            actor = await createTestPokemonNoSpecies();

            msg = await ChatMessage.create({
                content: "[TEST]",
                flags: {
                    ptu: {
                        attack: {
                            actor: actor.uuid,
                            id: "test-id",
                            name: "Test Move",
                            targets: null,
                        },
                    },
                },
            });

            assertDefined(msg, "ChatMessage.create should succeed");
            assertDefined(msg.actor, "message.actor should resolve for a world actor UUID");
            assertEqual(msg.actor.id, actor.id, "message.actor.id should match the world actor's id");
        } finally {
            if (msg) { try { await msg.delete(); } catch { /* gone */ } }
            await deleteTestActor(actor);
        }
    }
);

// ===========================================================================
// TEST – message.actor resolves an unlinked token's synthetic actor UUID.
// (Requires an active scene)
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "ChatMessagePTU | message.actor resolves unlinked token actor UUID",
    async () => {
        if (!requireScene()) return;

        let actor, tokenDoc, msg;
        try {
            actor = await createTestPokemonNoSpecies();
            // Place an unlinked token — synthetic actor UUID differs from world actor UUID.
            tokenDoc = await placeToken(actor, canvas.scene, { actorLink: false });

            const syntheticActor = tokenDoc.actor;
            assertDefined(syntheticActor, "Unlinked token should have a synthetic actor");
            assert(
                syntheticActor.uuid !== actor.uuid,
                "Synthetic actor UUID should differ from the world actor UUID"
            );

            msg = await ChatMessage.create({
                content: "[TEST]",
                flags: {
                    ptu: {
                        attack: {
                            actor: syntheticActor.uuid,
                            id: "test-id",
                            name: "Test Move",
                            targets: null,
                        },
                    },
                },
            });

            assertDefined(msg, "ChatMessage.create should succeed");
            assertDefined(
                msg.actor,
                `message.actor should resolve the synthetic actor UUID "${syntheticActor.uuid}"`
            );
            assertEqual(
                msg.actor.id,
                syntheticActor.id,
                "message.actor.id should match the synthetic actor's id"
            );
        } finally {
            if (msg) { try { await msg.delete(); } catch { /* gone */ } }
            await removeToken(tokenDoc);
            await deleteTestActor(actor);
        }
    }
);

// ===========================================================================
// TEST – message.item resolves a world actor item UUID via context.item.
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "ChatMessagePTU | message.item resolves world actor item UUID via context",
    async () => {
        let actor, msg;
        try {
            actor = await createTestPokemonNoSpecies();
            // Create a simple move item and use its UUID.
            const moveItem = await addItemWithRules(actor, "move", [], { name: "[TEST] Tackle Stub" });
            actor = game.actors.get(actor.id);

            const item = actor.items.get(moveItem.id);
            assertDefined(item, "Item should exist on actor after creation");

            // A message with context.item (but no attack flag) exercises the item getter's
            // fromUuidSync path.
            msg = await ChatMessage.create({
                content: "[TEST]",
                flags: {
                    ptu: {
                        context: {
                            type: null,
                            item: item.uuid,
                        },
                    },
                },
            });

            assertDefined(msg, "ChatMessage.create should succeed");
            assertDefined(msg.item, "message.item should resolve the item UUID via context");
            assertEqual(msg.item.id, item.id, "message.item.id should match the item id");
        } finally {
            if (msg) { try { await msg.delete(); } catch { /* gone */ } }
            await deleteTestActor(actor);
        }
    }
);

// ===========================================================================
// TEST – Attack roll outcomes are keyed by token UUID, not actor ID.
// (Requires an active scene and compendium access)
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "Attack outcomes | context.outcomes is keyed by token UUID after an attack roll",
    async () => {
        if (!requireScene()) return;

        const scene = canvas.scene;
        let attackerActor, defenderActor, attackerToken, defenderToken, combat;
        let success = false;

        try {
            // Find Tackle from the moves compendium.
            const tackleSrc = await findItemInCompendium({ type: "move", name: "Tackle" });
            if (!tackleSrc) {
                console.warn("PTU Tests | 'Tackle' not found in moves compendium; skipping outcome keying test.");
                return;
            }

            attackerActor = await createTestPokemon("rattata");
            defenderActor = await createTestPokemon("rattata");

            // Add Tackle and guarantee a hit.
            const [tackleMoveItem] = await attackerActor.createEmbeddedDocuments("Item", [tackleSrc.toObject()]);
            await attackerActor.createEmbeddedDocuments("Item", [{
                name: "[TEST] +100 Hit",
                type: "effect",
                system: {
                    rules: [{ key: "FlatModifier", selectors: ["attack-roll"], value: 100, label: "Test Hit" }],
                    duration: { unit: "unlimited" },
                    slug: "test-hit-bonus",
                    enabled: true,
                },
            }]);
            attackerActor = game.actors.get(attackerActor.id);

            attackerToken = await placeToken(attackerActor, scene, { x: 500, y: 500 });
            defenderToken = await placeToken(defenderActor, scene, { x: 600, y: 500 });

            // Start minimal combat so rolls work.
            combat = await foundry.documents.Combat.create({ scene: scene.id });
            await combat.createEmbeddedDocuments("Combatant", [
                { tokenId: attackerToken.id, actorId: attackerToken.actorId },
                { tokenId: defenderToken.id, actorId: defenderToken.actorId },
            ]);
            await combat.startCombat();

            const tackle = attackerActor.items.get(tackleMoveItem.id);
            assertDefined(tackle, "Tackle should be on the attacker actor");

            let attackMsg = null;
            await withSkipDialog(async () => {
                const atk = await waitForCanvasToken(attackerToken);
                const def = await waitForCanvasToken(defenderToken);
                await tackle.roll({
                    token: atk,
                    targets: [def],
                    event: null,
                    callback: async (_rolls, _targets, msg) => { attackMsg = msg; },
                });
            });

            assertDefined(attackMsg, "Attack roll should produce a chat message");

            // The attack roll stores per-target outcomes in two places:
            //   1. context.targets[i].outcome and context.targets[i].token (flags)
            //   2. rolls[0].options.outcomes (roll options), keyed by token UUID

            const contextTargets = attackMsg.flags?.ptu?.context?.targets ?? [];
            assert(contextTargets.length > 0, "context.targets should have at least one entry after targeting a defender");

            const targetEntry = contextTargets[0];
            assertEqual(
                targetEntry.token,
                defenderToken.uuid,
                `context.targets[0].token should be the defender's token UUID "${defenderToken.uuid}"`
            );
            assertDefined(targetEntry.outcome, "context.targets[0].outcome should be set");

            // Roll options outcomes are keyed by token UUID (not actor ID).
            const rollOutcomes = attackMsg.rolls?.[0]?.options?.outcomes ?? {};
            const outcomeKeys = Object.keys(rollOutcomes);
            assert(outcomeKeys.length > 0, "roll.options.outcomes should have at least one entry");

            const defenderTokenUUID = defenderToken.uuid;
            assert(
                outcomeKeys.includes(defenderTokenUUID),
                `roll.options.outcomes should contain the defender's token UUID "${defenderTokenUUID}". Got keys: ${outcomeKeys.join(", ")}`
            );

            // No key should be a bare Foundry document ID (16-char alphanumeric).
            const bareIdPattern = /^[A-Za-z0-9]{16}$/;
            for (const key of outcomeKeys) {
                assert(
                    !bareIdPattern.test(key),
                    `Outcome key "${key}" looks like a bare actor ID, not a full UUID. All keys should be full UUIDs or "base".`
                );
            }

            success = true;
        } finally {
            if (combat) { try { await combat.delete(); } catch { /* gone */ } }
            if (attackerToken) { try { await removeToken(attackerToken); } catch { /* gone */ } }
            if (defenderToken) { try { await removeToken(defenderToken); } catch { /* gone */ } }
            if (attackerActor) { try { await deleteTestActor(attackerActor); } catch { /* gone */ } }
            if (defenderActor) { try { await deleteTestActor(defenderActor); } catch { /* gone */ } }
        }
    }
);

// ===========================================================================
// TEST – message.actor returns null (not throw) for a message with no attack flag.
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "ChatMessagePTU | message.actor returns null when no attack flag is present",
    async () => {
        let msg;
        try {
            msg = await ChatMessage.create({ content: "[TEST]", flags: { ptu: {} } });
            assertEqual(msg.actor, null, "message.actor should be null when flags.ptu.attack is absent");
        } finally {
            if (msg) { try { await msg.delete(); } catch { /* gone */ } }
        }
    }
);

// ===========================================================================
// TEST – Full end-to-end: damage application works from an unlinked token.
//
// This is the primary regression test for the unlinked-token damage fix.
// It verifies that an attack roll made by an unlinked token produces a message
// whose `message.actor` resolves correctly, and that damage can be applied
// from that message to a target — which previously failed because message.actor
// returned null for non-linked token UUIDs.
//
// (Requires an active scene and compendium access)
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "Unlinked token | damage application from unlinked attacker reduces defender HP",
    async () => {
        if (!requireScene()) return;

        const scene = canvas.scene;
        let attackerActor, defenderActor, attackerToken, defenderToken, combat;
        let success = false;

        try {
            const tackleSrc = await findItemInCompendium({ type: "move", name: "Tackle" });
            if (!tackleSrc) {
                console.warn("PTU Tests | 'Tackle' not found; skipping unlinked damage test.");
                return;
            }

            attackerActor = await createTestPokemon("rattata");
            defenderActor = await createTestPokemon("rattata");

            // Add Tackle, +100 accuracy (guarantee hit), +50 damage (make damage meaningful).
            await attackerActor.createEmbeddedDocuments("Item", [
                tackleSrc.toObject(),
                {
                    name: "[TEST] Unlinked Hit Bonus",
                    type: "effect",
                    system: {
                        rules: [{ key: "FlatModifier", selectors: ["attack-roll"], value: 100 }],
                        duration: { unit: "unlimited" },
                        slug: "ul-hit-bonus",
                        enabled: true,
                    },
                },
                {
                    name: "[TEST] Unlinked Dmg Bonus",
                    type: "effect",
                    system: {
                        rules: [{ key: "FlatModifier", selectors: ["damage-roll"], value: 50 }],
                        duration: { unit: "unlimited" },
                        slug: "ul-dmg-bonus",
                        enabled: true,
                    },
                },
            ]);
            attackerActor = game.actors.get(attackerActor.id);

            // Place an UNLINKED attacker token (the synthetic actor UUID is what broke before).
            attackerToken = await placeToken(attackerActor, scene, { x: 900, y: 600, actorLink: false });
            defenderToken = await placeToken(defenderActor, scene, { x: 1000, y: 600 });

            combat = await foundry.documents.Combat.create({ scene: scene.id });
            await combat.createEmbeddedDocuments("Combatant", [
                { tokenId: attackerToken.id, actorId: attackerToken.actorId },
                { tokenId: defenderToken.id, actorId: defenderToken.actorId },
            ]);
            await combat.startCombat();

            // The synthetic actor for the unlinked token.
            const syntheticActor = attackerToken.actor;
            assertDefined(syntheticActor, "Unlinked token should have a synthetic actor");

            const atkCanvas = await waitForCanvasToken(attackerToken);
            const defCanvas = await waitForCanvasToken(defenderToken);

            // Find Tackle on the synthetic actor (it was added to the base world actor above).
            const tackle = syntheticActor.items.find(i =>
                i.type === "move" && (i.slug === "tackle" || i.name === "Tackle")
            );
            assertDefined(tackle, "Tackle should appear on the synthetic actor");

            // ---- Roll attack ----
            let attackMsg = null;
            await withSkipDialog(async () => {
                await tackle.roll({
                    token: atkCanvas,
                    targets: [defCanvas],
                    event: null,
                    callback: async (_rolls, _targets, msg) => { attackMsg = msg; },
                });
            });

            assertDefined(attackMsg, "Attack roll should produce a chat message");

            // Core assertion: the fixed getter must resolve the unlinked actor UUID.
            assertDefined(
                attackMsg.actor,
                `message.actor must not be null for unlinked token UUID "${syntheticActor.uuid}"`
            );
            assertEqual(
                attackMsg.actor.id,
                syntheticActor.id,
                "message.actor.id should match the synthetic actor"
            );

            // message.attack depends on message.actor being non-null.
            assertDefined(attackMsg.attack, "message.attack should resolve (depends on message.actor)");

            const defenderHpBefore = game.actors.get(defenderActor.id).system.health.value
                ?? game.actors.get(defenderActor.id).system.health.max;
            assertGreaterThan(defenderHpBefore, 0, "Defender must start with positive HP");

            const attackOutcome = attackMsg.flags?.ptu?.context?.targets?.[0]?.outcome ?? "hit";
            assert(
                attackOutcome === "hit" || attackOutcome === "crit-hit",
                `Attack should hit with +100 accuracy bonus. Got: '${attackOutcome}'`
            );

            // ---- Roll damage ----
            let damageMsg = null;
            await withSkipDialog(async () => {
                await attackMsg.attack.damage({
                    targets: attackMsg.targets,
                    rollResult: attackMsg.context?.rollResult ?? null,
                    options: attackMsg.context?.options ?? [],
                    event: null,
                    callback: async (_rolls, _targets, msg) => { damageMsg = msg; },
                });
            });

            assertDefined(damageMsg, "Damage roll should produce a chat message");

            // ---- Apply damage ----
            const defTargets = attackMsg.targets.map(t => ({ ...t, outcome: attackOutcome }));
            await applyDamageFromMessage({ message: damageMsg, targets: defTargets, mode: "full" });

            // ---- Verify HP decreased ----
            const defenderHpAfter = game.actors.get(defenderActor.id).system.health.value;
            assert(
                defenderHpAfter < defenderHpBefore,
                `Defender HP must decrease after damage from an unlinked attacker. Before: ${defenderHpBefore}, After: ${defenderHpAfter}`
            );

            success = true;
        } finally {
            if (combat) { try { await combat.delete(); } catch { /* gone */ } }
            if (attackerToken) { try { await removeToken(attackerToken); } catch { /* gone */ } }
            if (defenderToken) { try { await removeToken(defenderToken); } catch { /* gone */ } }
            if (attackerActor) { try { await deleteTestActor(attackerActor); } catch { /* gone */ } }
            if (defenderActor) { try { await deleteTestActor(defenderActor); } catch { /* gone */ } }
        }
    }
);

// ===========================================================================
// TEST – Damage roll outcomes are keyed by token UUID (not actor ID).
//
// Regression test for the bug where damage()'s outcomes dict was keyed by
// token.actorId (short ID) but PTUDamageCheck looked them up by actor.uuid,
// causing all damage-card targets to show "miss" regardless of the attack roll.
//
// (Requires an active scene and compendium access)
// ===========================================================================
TestRegistry.register(
    CATEGORY,
    "Damage outcomes | damage message outcomes are keyed by token UUID and reflect the attack result",
    async () => {
        if (!requireScene()) return;

        const scene = canvas.scene;
        let attackerActor, defenderActor, attackerToken, defenderToken, combat;

        try {
            const tackleSrc = await findItemInCompendium({ type: "move", name: "Tackle" });
            if (!tackleSrc) {
                console.warn("PTU Tests | 'Tackle' not found; skipping damage-outcome keying test.");
                return;
            }

            attackerActor = await createTestPokemon("rattata");
            defenderActor = await createTestPokemon("rattata");

            // Add Tackle with guaranteed hit (+100 accuracy) so we can assert "hit" outcome.
            await attackerActor.createEmbeddedDocuments("Item", [
                tackleSrc.toObject(),
                {
                    name: "[TEST] +100 Hit",
                    type: "effect",
                    system: {
                        rules: [{ key: "FlatModifier", selectors: ["attack-roll"], value: 100, label: "Test Hit" }],
                        duration: { unit: "unlimited" },
                        slug: "dmg-outcome-hit-bonus",
                        enabled: true,
                    },
                },
            ]);
            attackerActor = game.actors.get(attackerActor.id);

            attackerToken = await placeToken(attackerActor, scene, { x: 700, y: 700 });
            defenderToken = await placeToken(defenderActor, scene, { x: 800, y: 700 });

            combat = await foundry.documents.Combat.create({ scene: scene.id });
            await combat.createEmbeddedDocuments("Combatant", [
                { tokenId: attackerToken.id, actorId: attackerToken.actorId },
                { tokenId: defenderToken.id, actorId: defenderToken.actorId },
            ]);
            await combat.startCombat();

            const tackle = attackerActor.items.find(i =>
                i.type === "move" && (i.slug === "tackle" || i.name === "Tackle")
            );
            assertDefined(tackle, "Tackle should be on the attacker");

            // --- Roll attack ---
            let attackMsg = null;
            await withSkipDialog(async () => {
                const atk = await waitForCanvasToken(attackerToken);
                const def = await waitForCanvasToken(defenderToken);
                await tackle.roll({
                    token: atk,
                    targets: [def],
                    event: null,
                    callback: async (_rolls, _targets, msg) => { attackMsg = msg; },
                });
            });
            assertDefined(attackMsg, "Attack should produce a chat message");

            const attackTargets = attackMsg.flags?.ptu?.context?.targets ?? [];
            assert(attackTargets.length > 0, "Attack message should have at least one target");

            const attackOutcome = attackTargets[0]?.outcome;
            assert(
                attackOutcome === "hit" || attackOutcome === "crit-hit",
                `Attack with +100 bonus should hit. Got: '${attackOutcome}'`
            );

            // Damage outcomes are keyed by token.id (short alphanumeric), not token UUID,
            // because Foundry expands dot-notation keys in flags (token UUIDs like
            // "Scene.xxx.Token.yyy" would be nested into { Scene: { ... } }).
            const defenderTokenId = defenderToken.id;

            // --- Roll damage ---
            let damageMsg = null;
            await withSkipDialog(async () => {
                await tackle.damage({
                    targets: attackMsg.targets,
                    rollResult: attackMsg.context?.rollResult ?? null,
                    options: attackMsg.context?.options ?? [],
                    event: null,
                    callback: async (_rolls, _targets, msg) => { damageMsg = msg; },
                });
            });
            assertDefined(damageMsg, "Damage roll should produce a chat message");

            // 1. Damage message flags must have outcomes keyed by token.id (short ID, no dots),
            //    not by actor.id (which could collide for unlinked tokens) or token UUID
            //    (which Foundry would expand due to dot-notation path handling).
            const damageOutcomes = damageMsg.flags?.ptu?.context?.outcomes ?? {};
            const damageOutcomeKeys = Object.keys(damageOutcomes);
            assert(damageOutcomeKeys.length > 0, "damage flags.ptu.context.outcomes should have at least one entry");

            assert(
                damageOutcomeKeys.includes(defenderTokenId),
                `damage flags.ptu.context.outcomes should be keyed by token.id "${defenderTokenId}". Got keys: ${damageOutcomeKeys.join(", ")}`
            );

            // Key must NOT be the actor's short ID (which is different from the token's short ID).
            assert(
                !damageOutcomeKeys.includes(defenderActor.id),
                `Damage outcome key must not be the actor's short ID "${defenderActor.id}"; it should be the token's short ID "${defenderTokenId}"`
            );

            // 2. The outcome value at the token ID must match the attack outcome (hit, not null/miss).
            const damageOutcomeValue = damageOutcomes[defenderTokenId];
            assert(
                damageOutcomeValue === "hit" || damageOutcomeValue === "crit-hit",
                `damage outcomes["${defenderTokenId}"] should be "hit" or "crit-hit", got "${damageOutcomeValue}"`
            );

            // 3. The damage message targets must also carry the correct outcome (not null/miss).
            const damageMsgTargets = damageMsg.flags?.ptu?.context?.targets ?? [];
            assert(damageMsgTargets.length > 0, "Damage message should have at least one context target");

            const damageMsgTarget = damageMsgTargets[0];
            assert(
                damageMsgTarget.outcome === "hit" || damageMsgTarget.outcome === "crit-hit",
                `damage context.targets[0].outcome should be "hit" or "crit-hit", got "${damageMsgTarget.outcome}"`
            );
        } finally {
            if (combat) { try { await combat.delete(); } catch { /* gone */ } }
            if (attackerToken) { try { await removeToken(attackerToken); } catch { /* gone */ } }
            if (defenderToken) { try { await removeToken(defenderToken); } catch { /* gone */ } }
            if (attackerActor) { try { await deleteTestActor(attackerActor); } catch { /* gone */ } }
            if (defenderActor) { try { await deleteTestActor(defenderActor); } catch { /* gone */ } }
        }
    }
);
