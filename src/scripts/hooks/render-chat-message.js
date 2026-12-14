import { applyEffectsFromUsage } from "../../module/message/usage.js";
import { applyPendingWeatherEffects } from "../../module/message/weather-apply.js";

export const RenderChatMessage = {
    listen() {
        Hooks.on("renderChatMessageHTML", async (message, html) => {
            // Only handle PTU chat messages
            if (!(message instanceof CONFIG.PTU.ChatMessage.documentClass)) return;

            const $html = $(html);

            // Add tooltipster to tooltip tags
            $html.find('.tag.tooltip').tooltipster({
                theme: `tooltipster-shadow ball-themes ball-theme-default`,
                position: 'top'
            });

            // Handle specific message types
            if (message instanceof CONFIG.PTU.ChatMessage.documentClasses.damage) {
                await message.renderDamageHTML($html);
            } else if (message instanceof CONFIG.PTU.ChatMessage.documentClasses.attack) {
                await message.renderAttackHTML($html);
            }

            // Wire up the "Apply Effects" button on usage messages (no-roll items/moves).
            if (message.flags?.ptu?.context?.type === "usage") {
                const $applyButton = $html.find(".button.apply-effects[data-action='apply-effects']");

                $applyButton.on("click", async event => {
                    event.preventDefault();
                    await applyEffectsFromUsage({ message });
                });

                // Hide the button until we confirm applicable effects exist for the origin actor.
                $applyButton.hide();

                (async () => {
                    const originUUID = message.flags?.ptu?.origin?.actor;
                    const originActor = originUUID ? await fromUuid(originUUID) : null;

                    if (!originActor?.synthetics?.applyEffects) return;

                    // Use the domains stored at send-time — this correctly handles phantom items
                    // (non-materialized spirit actions) whose UUIDs cannot be resolved via fromUuid().
                    const domains = message.flags?.ptu?.context?.domains ?? ["apply-effects"];

                    const hasEffects = domains.some(domain => {
                        const entry = originActor.synthetics.applyEffects[domain];
                        return (entry?.target?.length > 0) || (entry?.origin?.length > 0) || (entry?.allies?.length > 0) || (entry?.enemies?.length > 0) || (entry?.all?.length > 0);
                    });

                    if (hasEffects) $applyButton.show();
                })();
            }

            // Wire up the "Apply to Weather" button on weather-apply messages.
            if (message.flags?.ptu?.context?.type === "weather-apply") {
                const $weatherButton = $html.find(".button.apply-to-weather[data-action='apply-to-weather']");
                if (!game.user.isGM) {
                    $weatherButton.prop("disabled", true);
                } else if (message.flags?.ptu?.weatherApply?.applied) {
                    $weatherButton.prop("disabled", true);
                } else {
                    $weatherButton.on("click", async event => {
                        event.preventDefault();
                        await applyPendingWeatherEffects(message);
                        $weatherButton.prop("disabled", true);
                    });
                }
            }

            // Append reminder UI for reminder messages
            if (message.flags.ptu?.reminder) {
                try {
                    const reminderHtml = await foundry.applications.handlebars.renderTemplate("systems/ptu/static/templates/chat/reminder.hbs", { message });
                    const $container = $html.find(".message-content");
                    if ($container.length) $container.append(reminderHtml);
                    else $html.append(reminderHtml);

                    // Hide mute button unless the current user can update the actor referenced by the reminder
                    const remFlag = message.flags.ptu?.reminder ?? {};
                    const actorDoc = remFlag.actor ? await fromUuid(remFlag.actor) : null;
                    if (actorDoc && !(game.user.isGM || actorDoc.testUserPermission(game.user, "OWNER"))) {
                        $html.find(".button[data-action='mute-reminder']").remove();
                    }
                }
                catch (err) {
                    console.error("PTU | Failed to render reminder UI", err);
                }
            }

            // Handle button actions for base ChatMessagePTU
            $html.find(".buttons .button[data-action]").on("click", async event => {
                event.preventDefault();

                const $button = $(event.currentTarget);
                const action = $button.data("action");

                switch (action) {
                    case "damage": {
                        const { actor } = message;
                        if (!actor) return;
                        if (!game.user.isGM && !actor.isOwner) return;

                        const attack = message.attack;
                        if (!attack) return;

                        const options = actor.getRollOptions(["all", "attack-roll"]);

                        const rollArgs = { event, options, rollResult: message.context.rollResult ?? null, };

                        return attack.damage?.(rollArgs);
                    }
                    case "revert-damage": {
                        const appliedDamageFlag = message.flags.ptu?.appliedDamage;
                        if (!appliedDamageFlag) return;

                        const actorOrToken = await fromUuid(appliedDamageFlag.uuid);
                        const actor = actorOrToken.actor ?? (actorOrToken instanceof Actor) ? actorOrToken : null;
                        if (!actor) return;
                        await actor.undoDamage(appliedDamageFlag);

                        $html.find("span.statements").addClass("reverted");
                        $html.find(".buttons .button[data-action='revert-damage']").remove();
                        return await message.update({ "flags.ptu.appliedDamage.isReverted": true });
                    }
                }
            });

            // Handle reverted damage display
            if (message.flags.ptu?.appliedDamage && message.flags.ptu.appliedDamage?.isReverted) {
                $html.find("span.statements").addClass("reverted");
                $html.find(".buttons .button[data-action='revert-damage']").remove();
            }

            // Handle IWR tooltips
            if (message.flags.ptu?.appliedDamage) {
                const iwrInfo = $html.find(".iwr")[0];
                if (iwrInfo) {
                    const iwrApplications = (() => {
                        try {
                            const parsed = JSON.parse(iwrInfo?.dataset.applications ?? "null");
                            return Array.isArray(parsed) &&
                                parsed.every(
                                    (a) =>
                                        a instanceof Object &&
                                        "category" in a &&
                                        typeof a.category === "string" &&
                                        "type" in a &&
                                        typeof a.type === "string" &&
                                        (
                                            (
                                                "adjustment" in a &&
                                                typeof a.adjustment === "number"
                                            )
                                            ||
                                            (
                                                "modifier" in a &&
                                                typeof a.modifier === "number"
                                            )
                                        )
                                )
                                ? parsed
                                : null;
                        } catch {
                            return null;
                        }
                    })();

                    if (iwrApplications) {
                        $(iwrInfo).tooltipster({
                            theme: "crb-hover",
                            maxWidth: 400,
                            content: await foundry.applications.handlebars.renderTemplate("systems/ptu/static/templates/chat/iwr-breakdown.hbs", {
                                applications: iwrApplications,
                            }),
                            contentAsHTML: true,
                        });
                    }
                }
            }

            // Activate listeners for this message
            message.activateListeners($html);
        });
    }
}; 