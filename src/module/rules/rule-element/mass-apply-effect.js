import { measureDistanceCuboid } from "../../canvas/helpers.js";
import { PTUPredicate } from "../../system/index.js";
import { PredicateField } from "../../system/schema-data-fields.js";
import { RuleElementPTU } from "./base.js";

class MassApplyEffectRuleElement extends RuleElementPTU {
    static defineSchema() {
        const { fields } = foundry.data;
        return {
            ...super.defineSchema(),
            uuid: new fields.StringField({ required: true, nullable: false, blank: false, initial: undefined }),
            mode: new fields.StringField({ required: true, choices: ["party", "allies", "emanation"], initial: "party" }),
            range: new fields.NumberField({ required: false, nullable: true, initial: null }),
            targetPredicate: new PredicateField({ required: false, nullable: false, initial: [] }),
            includeSelf: new fields.BooleanField({ required: false, nullable: false, initial: false }),
        };
    }

    static async description(source) {
        const obj = await fromUuid(source.uuid);
        return (obj?.name ?? "").replace("Effect: ", "");
    }

    constructor(source, item, options = {}) {
        const targetPredicate = source.targetPredicate ?? undefined;
        if(!(targetPredicate instanceof PTUPredicate)) {
            if(targetPredicate === undefined || targetPredicate.length === 0) {
                source.targetPredicate = new PTUPredicate();
            } 
            else {
                if(Array.isArray(targetPredicate)) {
                    source.targetPredicate = new PTUPredicate(...targetPredicate);
                }
                else {
                    source.targetPredicate = new PTUPredicate(targetPredicate);
                }
            }
        }
        super(source, item, options);
    }

    /** A stable key identifying this specific rule element instance. */
    get sourceKey() {
        return `${this.actor.id}/${this.item.id}/${this.sourceIndex ?? 0}`;
    }

    /**
     * Tests whether this rule element should apply its effect to a given target actor.
     * @param {PTUActor} targetActor
     * @returns {boolean}
     */
    testTarget(targetActor) {
        if (!this.includeSelf && targetActor.id === this.actor.id) return false;

        if (this.targetPredicate?.length > 0) {
            const predicate = this.targetPredicate instanceof PTUPredicate
                ? this.targetPredicate
                : new PTUPredicate(...(Array.isArray(this.targetPredicate) ? this.targetPredicate : []));
            const targetOptions = new Set(targetActor.getRollOptions());
            const injectedTargetPredicate = this.resolveInjectedProperties(predicate);
            if (!injectedTargetPredicate.test(targetOptions)) return false;
        }

        switch (this.mode) {
            case "party": return this.#isSameTrainerParty(targetActor);
            case "allies": return targetActor.alliance === this.actor.alliance;
            case "emanation": return this.#isInRange(targetActor);
            default: return false;
        }
    }

    /** True when targetActor belongs to the same trainer's active (non-boxed) party as the source. */
    #isSameTrainerParty(targetActor) {
        // Source trainer: if source is a Pokémon, use its trainer flag; if it's a character, it IS the trainer.
        const sourceTrainerId = this.actor.type === "pokemon"
            ? this.actor.flags?.ptu?.party?.trainer
            : this.actor.id;
        if (!sourceTrainerId) return false;

        const partyData = targetActor.flags?.ptu?.party;
        return targetActor.type === "pokemon" &&
               partyData?.trainer === sourceTrainerId &&
               !partyData?.boxed;
    }

    #isInRange(targetActor) {
        if (!canvas?.ready || !canvas.grid) return false;
        const range = this.range;
        if (range === null || range === undefined) return false;

        const sourceTokens = this.actor.getActiveTokens();
        if (!sourceTokens.length) return false;

        const targetTokens = targetActor.getActiveTokens();
        if (!targetTokens.length) return false;

        for (const sourceToken of sourceTokens) {
            for (const targetToken of targetTokens) {
                const dist = sourceToken.document.distanceTo(targetToken.document, { burst: true });
                if (!isNaN(dist) && dist < range) return true;
            }
        }
        return false;
    }

    /**
     * Creates and attaches the effect item to a target actor.
     * @param {PTUActor} targetActor
     */
    async applyToActor(targetActor) {
        const uuid = this.resolveInjectedProperties(this.uuid);
        let effect;
        try {
            effect = await fromUuid(uuid);
        } catch (error) {
            this.failValidation(`Failed to load effect UUID "${uuid}": ${error.message}`);
            return;
        }

        if (!effect || !(effect instanceof CONFIG.PTU.Item.documentClass)) {
            this.failValidation(`Effect with UUID "${uuid}" not found or is not an item`);
            return;
        }

        const data = effect.toObject();
        data._id = foundry.utils.randomID();
        foundry.utils.setProperty(data, "flags.ptu.massApplyEffect", true);
        foundry.utils.setProperty(data, "flags.ptu.massApplyEffectSource", this.sourceKey);

        await targetActor.createEmbeddedDocuments("Item", [data], { massApplyEffect: true, keepId: true });
    }

    /**
     * Re-evaluates all MassApplyEffect rule elements across all actors and synchronises
     * the applied effect items on each target actor. Only runs on the GM client.
     */
    static async applyToActors() {
        if (!game.user.isGM) return;

        const activeScene = game.scenes?.active;

        // Collect all active MassApplyEffect rule elements, deduplicated by sourceKey
        const sources = [];
        const seenSourceKeys = new Set();

        const collectSources = (actor) => {
            for (const item of actor.items) {
                for (const rule of item.rules) {
                    if (!(rule instanceof MassApplyEffectRuleElement)) continue;
                    if (rule.ignored || !rule.test()) continue;
                    if (seenSourceKeys.has(rule.sourceKey)) continue;
                    seenSourceKeys.add(rule.sourceKey);
                    sources.push(rule);
                }
            }
        };

        // Check all linked actors
        const processedActorIds = new Set();
        for (const actor of game.actors) {
            processedActorIds.add(actor.id);
            collectSources(actor);
        }

        // Check unlinked token actors on the active scene
        if (activeScene) {
            for (const tokenDoc of activeScene.tokens) {
                if (tokenDoc.isLinked) continue;
                const actor = tokenDoc.actor;
                if (!actor || processedActorIds.has(actor.id)) continue;
                processedActorIds.add(actor.id);
                collectSources(actor);
            }
        }

        const activeSourceKeys = new Set(sources.map(r => r.sourceKey));

        // Build the full set of actors to evaluate as potential targets
        const allActors = new Map();
        for (const actor of game.actors) {
            allActors.set(actor.id, actor);
        }
        if (activeScene) {
            for (const tokenDoc of activeScene.tokens) {
                if (tokenDoc.isLinked) continue;
                const actor = tokenDoc.actor;
                if (actor) allActors.set(actor.id, actor);
            }
        }

        for (const [, targetActor] of allActors) {
            const massEffects = targetActor.items.filter(i => i.flags?.ptu?.massApplyEffect);
            const currentSourceKeys = new Set(massEffects.map(i => i.flags.ptu.massApplyEffectSource));

            // Determine which sources should be applying to this actor
            const shouldHaveKeys = new Set();
            for (const rule of sources) {
                if (rule.testTarget(targetActor)) shouldHaveKeys.add(rule.sourceKey);
            }

            // Remove effects whose source is no longer active or no longer targets this actor
            const toRemove = massEffects.filter(i => {
                const src = i.flags.ptu.massApplyEffectSource;
                return !shouldHaveKeys.has(src) || !activeSourceKeys.has(src);
            });
            if (toRemove.length) {
                await targetActor.deleteEmbeddedDocuments("Item", toRemove.map(i => i.id), { massApplyEffect: true });
            }

            // Add effects for newly qualifying sources
            for (const rule of sources) {
                const key = rule.sourceKey;
                if (shouldHaveKeys.has(key) && !currentSourceKeys.has(key)) {
                    await rule.applyToActor(targetActor);
                }
            }
        }
    }
}

export { MassApplyEffectRuleElement };
