class Weather extends Application {
    /** @type {Map<string, CONFIG.PTU.Item.baseEffect>} */
    static globalEffects = new Map();

    static get defaultOptions() {
        return foundry.utils.mergeObject(super.defaultOptions, {
            classes: ["ptu", "weather"],
            title: "Weather",
            template: "systems/ptu/static/templates/apps/weather.hbs",
            width: 450,
            height: 300,
            resizable: true,
            dragDrop: [{ dragSelector: ".window-title", dropSelector: null }],
        });
    }

    static _initializeGlobalEffects() {
        Weather.globalEffects.clear();
        const effects = game.settings.get("ptu", "weatherEffects");
        for (const effect of effects) {
            const data = effect._id ? effect : { ...effect, _id: foundry.utils.randomID() };
            const item = new CONFIG.PTU.Item.proxy(data, { temporary: true });
            const updates = {};
            if (item.system.mode === undefined) updates["system.mode"] = 'disabled';
            if (item.system.global === undefined) updates["system.global"] = true;
            item.updateSource(updates);
            Weather.globalEffects.set(item.id, item);
        }
    }

    constructor() {
        super();
        Weather._initializeGlobalEffects();
    }

    getData() {
        const data = super.getData();

        data.effects = [];
        for (const effect of Weather.globalEffects.values()) {
            data.effects.push({
                id: effect.id,
                name: effect.name,
                icon: effect.img,
                mode: effect.system.mode,
            });
        }

        data.modeOptions = CONFIG.PTU.data.weather.modeOptions;

        return data;
    }

    activateListeners(html) {
        super.activateListeners(html);

        html.find("select[name='mode']").on("change", this._onModeChange.bind(this));

        html.find(".item-control.effect-to-chat").on("click", (event) => {
            const effectId = event.currentTarget.dataset.effectId;
            const effect = Weather.globalEffects.get(effectId);
            return effect?.sendToChat?.();
        });
        html.find(".item-control.effect-delete").on("click", (event) => {
            const effectId = event.currentTarget.dataset.effectId;
            this.removeEffect(effectId);
        });
    }

    async _onModeChange(event) {
        const effectId = event.target.closest(".effect").dataset.id;
        const effect = Weather.globalEffects.get(effectId);
        if (!effect) return;

        effect.updateSource({ "system.mode": event.target.value });

        await game.settings.set("ptu", "weatherEffects", Array.from(Weather.globalEffects.values(), effect => effect.toObject()));
        this.render(true);
    }

    async _onDrop(event) {
        const data = JSON.parse(event.dataTransfer.getData("text/plain"));

        if (data.type !== "Item") return;

        const item = await fromUuid(data.uuid);
        if (!item || !(item instanceof CONFIG.PTU.Item.baseEffect)) return;

        await Weather.addEffect(item);
        this.render(true);
    }

    /**
     * @param {CONFIG.PTU.Item.baseEffect | {system: CONFIG.PTU.Item.baseEffect['system']} | {uuid: string}} effect
     * @param {object} [options]
     * @param {"disabled"|"all"|"players"|"opposition"} [options.mode]  Initial mode (defaults to "disabled").
     * @param {string} [options.originActorUUID]  UUID of the actor that caused this effect to be applied.
     */
    static async addEffect(effect, { mode, originActorUUID } = {}) {
        let tempItem;

        if (effect instanceof CONFIG.PTU.Item.baseEffect) {
            const data = { ...effect.toObject(), _id: effect.id ?? foundry.utils.randomID() };
            tempItem = new CONFIG.PTU.Item.proxy(data, { temporary: true });
            if (effect.uuid) tempItem.updateSource({ "flags.core.sourceId": effect.uuid });
        }
        else if (typeof effect === "object" && "system" in effect) {
            const data = effect._id ? effect : { ...effect, _id: foundry.utils.randomID() };
            tempItem = new CONFIG.PTU.Item.proxy(data, { temporary: true });
        }
        else if ("uuid" in effect) {
            const item = await fromUuid(effect.uuid);
            if (!item) return;
            tempItem = new CONFIG.PTU.Item.proxy(item.toObject(), { temporary: true });
            tempItem.updateSource({ "flags.core.sourceId": item.uuid });
        }
        else {
            console.warn("Invalid weather effect", effect);
            return;
        }

        const effectId = tempItem.id;
        Weather.globalEffects.set(effectId, tempItem);

        // Keyword replacement: if the new effect has the "Weather" keyword, remove any existing
        // weather effect that also has that keyword before adding the new one.
        if (tempItem.system?.keywords?.includes("Weather")) {
            for (const [existingId, existingEffect] of Weather.globalEffects) {
                if (existingId === effectId) continue;
                if (existingEffect.system?.keywords?.includes("Weather")) {
                    Weather.globalEffects.delete(existingId);
                }
            }
        }

        const sourceUpdates = { "system.mode": mode ?? "disabled", "system.global": true };
        if (originActorUUID) sourceUpdates["flags.ptu.originActorUUID"] = originActorUUID;
        tempItem.updateSource(sourceUpdates);

        await game.settings.set("ptu", "weatherEffects", Array.from(Weather.globalEffects.values(), e => e.toObject()));
        for (const app of Object.values(ui.windows)) {
            if (app instanceof Weather) app.render(false);
        }
    }

    /**
     * @param {string} effectId
     */
    async removeEffect(effectId) {
        const effect = Weather.globalEffects.get(effectId);
        if (!effect) return;
        Weather.globalEffects.delete(effectId);

        await game.settings.set("ptu", "weatherEffects", Array.from(Weather.globalEffects.values(), effect => effect.toObject()));
        // onChange fires updateGameState → applyWeatherEffectsToActors; no explicit call needed.
        this.render(true);
    }

    /**
     * Syncs real Effect items to/from actors based on the current weather configuration and the active scene's tokens.
     * Only runs on the GM client since it writes to the database.
     */
    static async applyWeatherEffectsToActors() {
        if (!game.user.isGM) return;

        const activeScene = game.scenes.active;

        // If there is no active scene, remove all weather items from linked actors
        if (!activeScene) {
            for (const actor of game.actors) {
                const weatherItems = actor.items.filter(i => i.flags?.ptu?.weatherEffect);
                if (weatherItems.length) {
                    await actor.deleteEmbeddedDocuments("Item", weatherItems.map(i => i.id), { weatherEffect: true });
                }
            }
            return;
        }

        const activeEffects = Array.from(Weather.globalEffects.values())
            .filter(e => e.system.mode !== 'disabled');

        const linkedActorIds = new Set();
        const actorsToProcess = [];

        for (const tokenDoc of activeScene.tokens) {
            const actor = tokenDoc.actor;
            if (!actor) continue;

            // Deduplicate linked actors (multiple tokens may share one actor)
            if (tokenDoc.isLinked) {
                if (linkedActorIds.has(actor.id)) continue;
                linkedActorIds.add(actor.id);
            }

            actorsToProcess.push(actor);
        }

        // Apply correct weather items to each actor on the active scene
        for (const actor of actorsToProcess) {
            const shouldHave = activeEffects.filter(effect => {
                switch (effect.system.mode) {
                    case "all": return true;
                    case "players": return actor.alliance === "party";
                    case "opposition": return actor.alliance === "opposition";
                    default: return false;
                }
            });

            const shouldHaveIds = new Set(shouldHave.map(e => e.id));
            const currentWeather = actor.items.filter(i => i.flags?.ptu?.weatherEffect);
            const currentIds = new Set(currentWeather.map(i => i.flags.ptu.weatherEffectId));

            const toRemove = currentWeather.filter(i => !shouldHaveIds.has(i.flags.ptu.weatherEffectId));
            if (toRemove.length) {
                await actor.deleteEmbeddedDocuments("Item", toRemove.map(i => i.id), { weatherEffect: true });
            }

            const toAdd = shouldHave.filter(e => !currentIds.has(e.id));
            if (toAdd.length) {
                const itemData = toAdd.map(effect => {
                    const data = effect.toObject();
                    data._id = foundry.utils.randomID();
                    foundry.utils.setProperty(data, "flags.ptu.weatherEffect", true);
                    foundry.utils.setProperty(data, "flags.ptu.weatherEffectId", effect.id);
                    return data;
                });
                await actor.createEmbeddedDocuments("Item", itemData, { weatherEffect: true, keepId: true });
            }
        }

        // Remove weather items from linked actors that no longer have tokens on the active scene
        for (const actor of game.actors) {
            if (linkedActorIds.has(actor.id)) continue;
            const weatherItems = actor.items.filter(i => i.flags?.ptu?.weatherEffect);
            if (weatherItems.length) {
                await actor.deleteEmbeddedDocuments("Item", weatherItems.map(i => i.id), { weatherEffect: true });
            }
        }
    }

    static async updateGameState() {
        Weather._initializeGlobalEffects();
        await Weather.applyWeatherEffectsToActors();
        if (game.user.isGM) ui.notifications.info("Weather Effects Updated!");
    }

    /**
     * Called each combat round to decrement round-based duration on global weather effects.
     * Effects whose `system.duration.unit === "rounds"` and `system.duration.value > 0` are
     * decremented; they are removed from the weather when the counter reaches 0.
     */
    static async onCombatRound() {
        if (!game.user.isGM) return;

        let changed = false;
        const toRemove = [];

        for (const [id, effect] of Weather.globalEffects) {
            const duration = effect.system?.duration;
            if (!duration || duration.unit !== "rounds" || duration.value <= 0) continue;

            const newValue = duration.value - 1;
            if (newValue <= 0) {
                toRemove.push(id);
            } else {
                effect.updateSource({ "system.duration.value": newValue });
                changed = true;
            }
        }

        for (const id of toRemove) {
            Weather.globalEffects.delete(id);
            changed = true;
        }

        if (changed) {
            await game.settings.set("ptu", "weatherEffects", Array.from(Weather.globalEffects.values(), e => e.toObject()));
            await Weather.applyWeatherEffectsToActors();
            for (const app of Object.values(ui.windows)) {
                if (app instanceof Weather) app.render(false);
            }
        }
    }

    static openWeatherMenu() {
        for(const apps of Object.values(ui.windows)) {
            if(apps instanceof Weather) {
                apps.bringToTop();
                return;
            }
        }
        new Weather().render(true);
    }
}

export { Weather };