import { Weather } from "../apps/weather.js";

/**
 * Map ApplyEffect `affects` value + origin alliance to a Weather mode string.
 *
 * @param {"allies"|"enemies"|"all"} affects
 * @param {"party"|"opposition"|null} [originAlliance]
 * @returns {"players"|"opposition"|"all"}
 */
function computeWeatherMode(affects, originAlliance) {
    if (affects === "all") return "all";
    const isParty = originAlliance === "party";
    if (affects === "allies") return isParty ? "players" : "opposition";
    // enemies
    return isParty ? "opposition" : "players";
}

/**
 * Post a "pending weather effect" chat message with an Apply-to-Weather button.
 * The button is rendered enabled for GMs and disabled for non-GMs.
 *
 * @param {object} params
 * @param {PTUActor} params.origin
 * @param {object[]} params.pendingEffects  Array of `{ effectData, affects }` objects.
 */
async function sendPendingWeatherMessage({ origin, pendingEffects }) {
    if (!pendingEffects.length) return;

    const weatherEntries = pendingEffects.map(({ effectData, affects }) => ({
        effectData,
        mode: computeWeatherMode(affects, origin.system.alliance),
        originActorUUID: origin.uuid,
    }));

    const content = await foundry.applications.handlebars.renderTemplate(
        "systems/ptu/static/templates/chat/weather-apply.hbs",
        {
            effects: weatherEntries.map(e => ({
                name: e.effectData.name,
                img: e.effectData.img,
                mode: e.mode,
            })),
        }
    );

    await ChatMessage.create({
        content,
        speaker: ChatMessage.getSpeaker({ actor: origin }),
        flags: {
            ptu: {
                context: { type: "weather-apply" },
                weatherApply: {
                    entries: weatherEntries,
                    applied: false,
                },
            },
        },
    });
}

/**
 * Apply all pending weather effects from a weather-apply chat message.
 * Only callable by GM users.
 *
 * @param {ChatMessage} message
 */
async function applyPendingWeatherEffects(message) {
    if (!game.user.isGM) return;

    const data = message.flags?.ptu?.weatherApply;
    if (!data || data.applied) return;

    for (const { effectData, mode, originActorUUID } of data.entries ?? []) {
        await Weather.addEffect(effectData, { mode, originActorUUID });
    }
    // onChange on the settings fires updateGameState → applyWeatherEffectsToActors.

    await message.update({ "flags.ptu.weatherApply.applied": true });
}

export { sendPendingWeatherMessage, applyPendingWeatherEffects, computeWeatherMode };
