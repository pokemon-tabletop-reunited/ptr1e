import { sluggify } from '../../../util/misc.js';
import { PTUCondition, PTUItem } from '../index.js';
import { PTUAttackCheck } from '../../system/check/attack.js';
import { PTUDamageCheck } from '../../system/check/damage.js';
import { resolveDbFormula } from '../../../util/value-resolver.js';
import { sendUsageMessage } from '../../message/usage.js';
import { RuleElements } from "../../rules/index.js";
class PTUMove extends PTUItem {
    get rollable() {
        return !(isNaN(Number(this.system.ac ?? undefined)) && !this.isDamaging);
    }

    get usable() {
        return !this.rollable && this.system.frequency?.type !== "static";
    }

    get showInTokenPanel() {
        return this.flags.ptu?.showInTokenPanel ?? true;
    }

    /** @override */
    get rollOptions() {
        const options = super.rollOptions;
        if(this.isDamaging && this.damageBase.isStab) {
            options.all['move:is-stab'] = true;
            options.item['move:is-stab'] = true;
        }
        if (this.isDamaging && !this.damageBase.isFormula && this.damageBase.isStab && !!options.all[`move:damage-base:${this.damageBase.preStab}`]) {
            delete this.flags.ptu.rollOptions.all[`move:damage-base:${this.damageBase.preStab}`];
            delete this.flags.ptu.rollOptions.item[`move:damage-base:${this.damageBase.preStab}`];

            this.flags.ptu.rollOptions.all[`move:damage-base:${this.damageBase.postStab}`] = true;
            this.flags.ptu.rollOptions.item[`move:damage-base:${this.damageBase.postStab}`] = true;

            options.all[`move:damage-base:${this.damageBase.postStab}`] = true;
            options.item[`move:damage-base:${this.damageBase.postStab}`] = true;
        }
        for(const keyword of this.system.keywords) {
            options.all[`move:${sluggify(keyword)}`] = true;
            options.item[`move:${sluggify(keyword)}`] = true;
        }
        return options;
    }

    /** @override */
    get realId() {
        return this.system.isStruggle
            ? `struggle-${this.system.type.toLocaleLowerCase(game.i18n.lang)}-${this.system.category.toLocaleLowerCase(game.i18n.lang)}${this.system.isRangedStruggle ? "-ranged" : ""}`
            : super.realId;
    }

    get isDamaging() {
        const raw = String(this.system.damageBase ?? "").trim();
        if (!raw) return false;
        if (raw === "--") return false;
        if (!isNaN(Number(raw))) return true;
        // non-numeric and non-arithmetic without a {{...}} token = not a valid formula
        if ((/[^0-9 +\-\*\/\(\)]/i).test(raw) && !/\{\{.*\}\}/.test(raw)) return false;
        return true;
    }

    get isFiveStrike() {
        return (!!this.rollOptions.item["move:range:five-strike"]) || (!!this.rollOptions.item["move:five-strike"]);
    }

    /**
     * Numeric DB value suitable for UI display — formula resolved with no target (using fallback defaults), STAB applied.
     * Returns null if undamaging or formula is unresolvable.
     * @returns {number|null}
     */
    get dbPreviewNumber() {
        const db = this.damageBase;
        if (!db) return null;
        if (!db.isFormula) return db.postStab;
        const resolved = resolveDbFormula(db.formula, {});
        if (resolved === null) return null;
        return resolved + (db.isStab ? 2 : 0);
    }

    get damageBase() {
        if (!this.isDamaging) return null;
        const raw = String(this.system.damageBase).trim();
        if (isNaN(Number(raw))) {
            // Formula DB — preStab/postStab are resolved at roll time
            return {
                preStab: null,
                postStab: null,
                isStab: !this.system.isStruggle && !!this.actor?.types.includes(this.system.type),
                isFormula: true,
                formula: raw,
            };
        }
        const result = {
            preStab: Number(this.system.damageBase),
            postStab: 0,
            isStab: false,
            isFormula: false,
        }
        result.postStab = result.preStab + (!this.system.isStruggle && this.actor?.types.includes(this.system.type) ? 2 : 0);
        result.isStab = result.preStab !== result.postStab;
        return result;
    }

    get learnedFrom() {
        if (this.flags?.ptu?.learnedFrom !== undefined) return this.flags.ptu.learnedFrom;
        if (this.system.isStruggle) return null;
        if (this.actor === null) return null;
        const species = this.actor?.species;
        if (!species) return null;
        // check if this move is granted by something
        if (this.grantedBy !== null) return "grant";
        // check if this move is a level-up move
        if (species.system?.moves?.level?.some(move => move.slug == this.slug)) return "level";
        // check if this move is an egg move
        if (species.system?.moves?.egg?.some(move => move.slug == this.slug)) return "egg";
        // check if this move is on the TM list
        if (species.system?.moves?.machine?.some(move => move.slug == this.slug)) return "tm";
        // check if this move is a tutor move
        if (species.system?.moves?.tutor?.some(move => move.slug == this.slug)) return "tutor";
        return "unknown";
    }

    /**
     * The selector array used by the check system to locate modifiers for this move.
     * Mirrors the logic formerly in PTUActor#prepareAttack().
     */
    get selectors() {
        const selectors = [
            `${this.id}-attack`,
            `${this.slug}-attack`,
            `${this.system.category.toLocaleLowerCase(game.i18n.lang)}-attack`,
            `${this.system.type.toLocaleLowerCase(game.i18n.lang)}-attack`,
            `${this.system.frequency?.type ?? "at-will"}-attack`,
            "attack-roll",
            "attack",
            "all"
        ];
        if (this.system.isStruggle) selectors.push("struggle-attack");

        const rangeType = (() => {
            const range = this.system.range;
            if (range?.includes("Melee")) return "melee";
            if (range?.includes("Self")) return "self";
            return "ranged";
        })();
        if (rangeType) selectors.push(`${rangeType}-attack`);

        return selectors;
    }

    /**
     * @deprecated Access the move item directly instead of going through a wrapper's `.item`.
     * @returns {PTUMove} this
     */
    get item() {
        foundry.utils.logCompatibilityWarning(
            "PTUMove#item is deprecated. The collection now contains PTUMove items directly; use the move itself.",
            { since: "2.0", until: "3.0", stack: false }
        );
        return this;
    }

    /**
     * @deprecated Use move.name directly.
     * @returns {string}
     */
    get label() {
        foundry.utils.logCompatibilityWarning(
            "PTUMove#label is deprecated. Use move.name instead.",
            { since: "2.0", until: "3.0", stack: false }
        );
        return this.name;
    }

    /**
     * Roll an accuracy check for this move, running the full PTUAttackCheck pipeline.
     * @param {object} [params={}]
     * @param {Event}   [params.event]
     * @param {any[]}   [params.targets]
     * @param {any}     [params.token]
     * @param {Function} [params.callback]
     * @returns {Promise<AttackRoll|null>}
     */
    async roll(params = {}) {
        const actor = this.actor;
        if (!actor) return null;

        const attackRollOptions = this.getRollOptions("attack");
        const rollOptions = [...actor.getRollOptions(this.selectors), ...attackRollOptions];

        const check = new PTUAttackCheck({
            source: {
                actor,
                item: this,
                token: params.token ?? null,
                options: rollOptions
            },
            targets: params.targets ?? [...game.user.targets],
            selectors: this.selectors,
            event: params.event,
        });

        return await check.executeAttack(params.callback ?? null, null);
    }

    /**
     * Roll damage for this move, running the full PTUDamageCheck pipeline.
     * @param {object} [params={}]
     * @param {Event}   [params.event]
     * @param {any[]}   [params.targets]  Array of {actor, token, outcome} objects from a prior attack message.
     * @param {any}     [params.token]
     * @param {string[]} [params.options]
     * @param {number}  [params.rollResult]
     * @param {Function} [params.callback]
     * @returns {Promise<DamageRoll|null>}
     */
    async damage(params = {}) {
        const actor = this.actor;
        if (!actor) return null;

        const domains = this.selectors.map(s => s.replace("attack", "damage"));
        const accuracyRollResult = params.rollResult;

        const preTargets = params.targets?.length > 0 ? params.targets : [...game.user.targets];
        const targets = [];
        let outcomes = {};
        if (preTargets.length > 0 && !(preTargets[0] instanceof Actor)) {
            for (const target of preTargets) {
                if (!target.token?.object) continue;
                targets.push(target.token.object);
                outcomes[target.token.id] = target.outcome;
            }
            if (targets.length === 0) {
                targets.push(...game.user.targets);
                outcomes = null;
            }
        }

        const check = new PTUDamageCheck({
            source: {
                actor,
                item: this,
                token: params.token ?? null,
                options: params.options ?? []
            },
            targets,
            outcomes,
            selectors: domains,
            event: params.event,
            accuracyRollResult
        });

        return await check.executeDamage(params.callback ?? null, null);
    }

    /** @override */
    prepareBaseData() {
        super.prepareBaseData();

        const rollOptions = {
            all: {
                [`move:type:${sluggify(this.system.type)}`]: true,
                [`move:category:${sluggify(this.system.category)}`]: true,
                [`move:frequency:${this.system.frequency?.type ?? "at-will"}`]: true,
            },
        }

        const ranges = this.system.range?.split(",").map(r => r.trim()) ?? [];
        for (const range of ranges) {
            rollOptions.all[`move:range:${sluggify(range)}`] = true;
        }

        if (this.isDamaging && !this.damageBase.isFormula) {
            rollOptions.all[`move:damage-base:${this.damageBase.postStab}`] = true;
            rollOptions.all[`move:damage-base:pre-stab:${this.damageBase.preStab}`] = true;
        }
        if (!isNaN(Number(this.system.ac))) rollOptions.all[`move:ac:${this.system.ac}`] = true;
        rollOptions.item = rollOptions.all;

        this.flags.ptu = foundry.utils.mergeObject(this.flags.ptu, {rollOptions});
        this.flags.ptu.rollOptions.attack = Object.keys(this.flags.ptu.rollOptions.all).reduce((obj, key) => {
            obj[key.replace("move:", "attack:").replace("item:", "attack:")] = true;
            return obj;
        }, {});
    }

    /** @override */
    getRollOptionsWithTarget(target, domains = []) {
        if (!target) return [];
        const toReturn = new Set();
        
        // calculate effectiveness
        const effectiveness = target?.iwr?.all?.[sluggify(this.system.type)] ?? 1;
        if (effectiveness > 1) {
            toReturn.add("move:super-effective");
        } else if (effectiveness < 1) {
            toReturn.add("move:not-very-effective");
        }
        
        return Array.from(new Set(toReturn)).sort();
    }

    /** @override */
    prepareRuleElements(options={}) {
        if (!this.actor) throw new Error("PTU | Item must have an actor to prepare rule elements");
        if (!this.actor.canHostRuleElements) return (this.rules = []);
        super.prepareRuleElements(options);
        
        // add an Apply Effect for this move if it has a reference effect and no other rules
        // This is to support legacy items that don't have the apply effects set up for them
        // and instead relied on the use() auto-applying the reference effect
        // TODO: replace this with a migration script and remove the referenceEffect field
        if (this.system.frequency?.type !== "static" && this.referenceEffect && (this.system.rules?.length ?? 0) === 0) {
            try {
                const { ApplyEffect } = RuleElements.builtin;
                const affects = this.range.includes("Self") ? "origin" : "target";
                this.rules.push(new ApplyEffect({
                    key: "ApplyEffect",
                    ignored: false,
                    predicate: "",
                    uuid: this.referenceEffect,
                    affects,
                    selectors: [`${this.id}-apply-effects`],
                }, this, { ...options, sourceIndex: -1 }));
            } catch (error) {
                console.error("Failed to prepare ApplyEffect rule element:", error);
            }
        }
        return this.rules;
    }

    /** @override */
    async use(options = {}) {
        if (this.isUsageProhibited()) return;
        // Rollable moves: run the attack check, then optionally chain damage.
        if (this.rollable) {
            return await this.roll({
                event: options.event,
                targets: options.targets,
                token: options.token,
                callback: async (rolls, targets, msg, event) => {
                    await this.consume();

                    if (!this.isDamaging) {
                        // The message may be flagged resolved=true when autoRollDamage is
                        // enabled and targets are present. Reset it so the Apply Effects
                        // button is shown for status moves (attack-only, no damage roll).
                        if (msg.flags?.ptu?.resolved) await msg.update({ "flags.ptu.resolved": false });
                        return;
                    }

                    if (!game.settings.get("ptu", "autoRollDamage")) return;

                    const params = {
                        event,
                        options: msg.context?.options ?? [],
                        actor: msg.actor,
                        targets: msg.targets,
                        rollResult: msg.context?.rollResult ?? null,
                    };
                    const result = await this.damage(params);
                    if (result === null) {
                        await msg.update({ "flags.ptu.resolved": false });
                    }
                }
            });
        }

        if (this.system.frequency?.type === "static") return;

        const conditions = new Set(this.actor.getFilteredRollOptions("condition"))
        if (conditions.has("condition:confused")) {
            await PTUCondition.HandleConfusion(this, this.actor);
        }

        // Send a usage message so that ApplyEffect Rule Elements with the
        // "apply-effects" selector have an entry point for this move.
        await sendUsageMessage({ item: this, actor: this.actor });
    }
}

export { PTUMove }