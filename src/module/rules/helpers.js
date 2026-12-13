function extractModifiers(synthetics, selectors, options = {}) {
    const { modifierAdjustments, statisticsModifiers } = synthetics;
    const modifiers = Array.from(new Set(selectors))
        .flatMap((s) => statisticsModifiers[s] ?? [])
        .flatMap((d) => d(options) ?? []);
    for (const modifier of modifiers) {
        modifier.adjustments = extractModifierAdjustments(modifierAdjustments, selectors, modifier.slug);
    }

    return modifiers;
}

function extractModifierAdjustments(
    adjustmentsRecord,
    selectors,
    slug
) {
    const adjustments = Array.from(new Set(selectors.flatMap((s) => adjustmentsRecord[s] ?? [])));
    return adjustments.filter((a) => [slug, null].includes(a.slug));
}

function extractNotes(rollNotes, selectors) {
    return selectors.flatMap(s => (rollNotes[s] ?? []).map(n => n.clone()));
}

function extractDamageDice(deferredDice, selectors, options = {}) {
    return selectors
        .flatMap(s => deferredDice[s] ?? [])
        .flatMap(d => d(options) ?? []);
}

async function extractHealOnDamageDealt({ origin, item, domains, options, damageTotal }) {
    if (!origin) return [];

    const fullOptions = [...options, ...origin.getSelfRollOptions("origin")];
    const resolvables = item?.type === "move" ? { move: item } : {};

    // Deduplicate across domains so a construct registered under multiple
    // selectors (e.g. "damage-dealt" AND "{id}-damage-dealt") only fires once.
    const seen = new Set();
    const constructs = domains.flatMap(s =>
        Object.entries(origin.synthetics.healOnDamageDealt?.[s] ?? {})
            .filter(([id]) => !seen.has(id) && seen.add(id))
            .map(([, fn]) => fn)
    );

    return (
        await Promise.all(constructs.map(d => d({ test: fullOptions, resolvables, damageTotal })))
    ).flatMap(e => e ?? []);
}

async function extractEphemeralEffects({ affects, origin, target, item, domains, options }) {
    if (!(origin && target)) return [];

    const affectsInverse = affects === "target" ? "origin" : "target";
    const [effectsFrom, effectsTo] = affects === "target" ? [origin, target] : [target, origin];
    const fullOptions = [...options, ...effectsTo.getSelfRollOptions(affects), ...(item?.getRollOptionsWithTarget?.(target, domains) ?? [])];
    const resolvables = item?.type == "move" ? { move: item } : {};
    const ee = [];
    ee.push(...domains.flatMap(s => effectsFrom.synthetics.ephemeralEffects[s]?.[affects] ?? []));
    ee.push(...domains.flatMap(s => effectsTo.synthetics.ephemeralEffects[`${s}-received`]?.[affectsInverse] ?? []));
    return (
        await Promise.all(
            ee.map(d => d({ test: fullOptions, resolvables }))
        )
    ).flatMap(e => e ?? [])
}

async function extractApplyEffects({ affects, origin, target, item, domains, options, roll }) {
    if (!(origin && target)) return [];

    const [effectsFrom, effectsTo] = affects === "target" ? [origin, target] : [target, origin];
    const fullOptions = [...options, ...effectsTo.getSelfRollOptions(affects), ...(item?.getRollOptionsWithTarget?.(target, domains) ?? [])];
    const resolvables = item?.type == "move" ? { move: item } : {};
    return (
        await Promise.all(
            domains
                .flatMap(s => effectsFrom.synthetics.applyEffects[s]?.[affects] ?? [])
                .map(d => d({ test: fullOptions, resolvables, roll }))
        )
    ).flatMap(e => e ?? [])
}

async function extractReminders({ affects, origin, target, item, domains, options, roll }) {
    if (!(origin && target)) return [];

    const [effectsFrom, effectsTo] = affects === "target" ? [origin, target] : [target, origin];
    const fullOptions = [...options, ...effectsTo.getSelfRollOptions(affects), ...(item?.getRollOptionsWithTarget?.(target, domains) ?? [])];
    const resolvables = item?.type == "move" ? { move: item } : {};

    // Deduplicate constructs by reminderId before calling them so a Reminder RE
    // registered under multiple selectors only fires once.
    const seen = new Set();
    const uniqueConstructs = domains
        .flatMap(s => Object.entries(effectsTo.synthetics.reminders?.[s]?.[affects] ?? {}))
        .filter(([id]) => !seen.has(id) && seen.add(id))
        .map(([, fn]) => fn);

    return (
        await Promise.all(uniqueConstructs.map(d => d({ test: fullOptions, resolvables, roll })))
    ).flatMap(e => e ?? [])
}

function extractRollSubstitutions(substitutions, domains, rollOptions) {
    return domains
        .flatMap((d) => foundry.utils.deepClone(substitutions?.[d] ?? []))
        .filter((s) => s.predicate?.test(rollOptions) ?? true);
}

async function processPreUpdateActorHooks(changed, { pack }) {
    const actorId = String(changed._id);
    const actor = pack ? await game.packs.get(pack)?.getDocument(actorId) : game.actors.get(actorId);
    if (!(actor instanceof CONFIG.PTU.Actor.documentClass)) return;

    if (!game.settings.get("ptu", "development.allowUnlinkedTokens") && actor.prototypeToken.actorLink !== true && !(foundry.utils.getProperty(actor || {}, "flags.item-piles.data.enabled") || foundry.utils.getProperty(foundry.utils.flattenObject(changed), "flags.item-piles.data.enabled"))) {
        changed.prototypeToken ??= {};
        changed.prototypeToken.actorLink = true;
    }

    // Run preUpdateActor rule element callbacks
    const rules = actor.rules.filter((r) => !!r.preUpdateActor);
    if (rules.length === 0) return;

    actor.flags.ptu.rollOptions = actor.clone(changed, { keepId: true }).flags.ptu.rollOptions;
    const createDeletes = (
        await Promise.all(
            rules.map(
                (r) =>
                    actor.items.has(r.item.id) ? r.preUpdateActor() : { create: [], delete: [] })
        )
    ).reduce(
        (combined, cd) => ({
            create: [...combined.create, ...cd.create],
            delete: Array.from(new Set([...combined.delete, ...cd.delete])),
        }),
        { create: [], delete: [] }
    );
    createDeletes.delete = createDeletes.delete.filter((id) => actor.items.has(id));

    await actor.createEmbeddedDocuments("Item", createDeletes.create, { keepId: true, render: false });
    await actor.deleteEmbeddedDocuments("Item", createDeletes.delete, { render: false });
}

/**
 * Extract apply-effects with weather-targeting affects ("allies", "enemies", "all")
 * from the origin actor's synthetics.
 *
 * Returns an array of `{ effectData, affects }` objects — one per resolved effect.
 *
 * @param {object} params
 * @param {PTUActor} params.origin
 * @param {PTUItem|null} params.item
 * @param {string[]} params.domains
 * @param {string[]} params.options
 * @param {number} [params.roll]
 * @returns {Promise<Array<{effectData: object, affects: "allies"|"enemies"|"all"}>>}
 */
async function extractWeatherBoundEffects({ origin, item, domains, options, roll }) {
    if (!origin) return [];

    const fullOptions = [...options, ...origin.getSelfRollOptions("origin"), ...(item?.getRollOptionsWithTarget?.(origin, domains) ?? [])];
    const resolvables = item?.type === "move" ? { move: item } : {};

    const results = [];
    for (const affects of ["allies", "enemies", "all"]) {
        const constructs = domains.flatMap(s => origin.synthetics.applyEffects[s]?.[affects] ?? []);
        const resolved = (await Promise.all(constructs.map(d => d({ test: fullOptions, resolvables, roll })))).filter(Boolean);
        for (const effectData of resolved) {
            results.push({ effectData, affects });
        }
    }
    return results;
}

export { extractEphemeralEffects, extractApplyEffects, extractReminders, extractHealOnDamageDealt, extractDamageDice, extractNotes, extractModifierAdjustments, extractRollSubstitutions, extractModifiers, extractWeatherBoundEffects, processPreUpdateActorHooks }

globalThis.extractEphemeralEffects = extractEphemeralEffects;
globalThis.extractReminders = extractReminders;
globalThis.extractDamageDice = extractDamageDice;
globalThis.extractNotes = extractNotes;
globalThis.extractModifierAdjustments = extractModifierAdjustments;
globalThis.extractRollSubstitutions = extractRollSubstitutions;
globalThis.extractModifiers = extractModifiers;
