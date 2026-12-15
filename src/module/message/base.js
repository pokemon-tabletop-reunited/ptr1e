class ChatMessagePTU extends ChatMessage {
    constructor(data = {}, context = {}) {
        data.flags = foundry.utils.mergeObject(foundry.utils.expandObject(data.flags ?? {}), { core: {}, ptu: {} });
        super(data, context);
    }

    get actor() {
        const attack = this.flags.ptu.attack;
        if (!attack) return null;
        const actorUUID = "actor" in attack ? attack.actor : null;
        if (!actorUUID) return null;

        return fromUuidSync(actorUUID) ?? null;
    }

    get target() {
        const context = this.flags.ptu.context;
        if (!context) return null;
        const targetUUID = "target" in context ? context.target?.token : null;
        if (!targetUUID) return null;

        const match = /^Scene\.(\w+)\.Token\.(\w+)$/.exec(targetUUID ?? "") ?? [];
        const scene = game.scenes.get(match[1] ?? "");
        const token = scene?.tokens.get(match[2] ?? "");
        const actor = token?.actor;

        return actor ? { actor, token } : null;
    }

    get targets() {
        const context = this.flags.ptu.context;
        if (!context) return null;
        const targets = context.targets ?? [];
        if (!targets) return null;

        return targets.map(target => {
            const match = /^Scene\.(\w+)\.Token\.(\w+)$/.exec(target.token ?? "") ?? [];
            const scene = game.scenes.get(match[1] ?? "");
            const token = scene?.tokens.get(match[2] ?? "");
            const actor = token?.actor;

            const outcome = this.outcomes?.[token?.id ?? ""] ?? target.outcome ?? null;

            return actor && token ? { actor, token, dc: target.dc, outcome } : null;
        }).filter(t => t);
    }

    get context() {
        const context = this.flags.ptu.context;
        return context ?? null;
    }

    get isRoll() {
        const type = this.flags.ptu?.context?.type;
        if (type) return true;
        return this.rolls?.length > 0;
    }

    get isDamageRoll() {
        const type = this.flags.ptu?.context?.type;
        return type === "damage-roll";
    }

    get isCheckRoll() {
        return this.rolls[0] instanceof CONFIG.PTU.Dice.rollDocuments.check;
    }

    get item() {
        const attack = this.attack;
        if (attack) return attack;

        const context = this.context;
        if (context?.item) {
            return fromUuidSync(context.item) ?? null;
        }

        return null;
    }

    get attack() {
        const actor = this.actor;
        if (!actor?.system.attacks) return null;

        const attack = actor.system.attacks.get(this.flags.ptu.attack.id);
        return attack ?? null;
    }

    get token() {
        if (!game.scenes) return null;
        const sceneId = this.speaker.scene ?? "";
        const tokenId = this.speaker.token ?? "";
        return game.scenes.get(sceneId)?.tokens.get(tokenId) ?? null;
    }

    /** @returns {User | undefined} */
    get user() {
        return this.author;
    }

    get outcome() {
        return this.rolls[0]?.options?.outcome ?? null;
    }

    get outcomes() {
        return this.flags.ptu?.context?.outcomes ?? null;
    }

    getRollData() {
        const { actor, item } = this;
        return { ...actor?.getRollData(), ...item?.getRollData() };
    }

    activateListeners($html) {
        // Add click handler for dice formula to toggle dice tooltip in Foundry v13
        const $diceFormulas = $html.find('.dice-formula');
        
        $diceFormulas.off('click').on('click', function(event) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            
            // Debounce - prevent rapid clicks and turning off the tooltip right away
            if ($(this).data('clicking')) return;
            $(this).data('clicking', true);
            setTimeout(() => $(this).data('clicking', false), 200);
            
            // Find the dice-tooltip in the same dice-result
            const $tooltip = $(this).siblings('.dice-tooltip');
            
            if ($tooltip.length > 0) {
                $tooltip.toggleClass('expanded-roll');
                console.log('Toggled dice tooltip, now expanded:', $tooltip.hasClass('expanded-roll'));
            }
        });

        $html.find("button.use").on("click", async event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            const item = await fromUuid(this.flags.ptu.origin.item);
            if (!item) return;

            await item?.use();
        });
        $html.find("button.apply-capture").on("click", async event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            const item = await fromUuid(this.flags.ptu.origin.uuid);
            if (!item) return;

            await item?.applyCapture(this.flags.ptu.context);
        });
        $html.find(".button[data-action='mute-reminder']").on("click", async event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            const $btn = $(event.currentTarget);
            const remFlag = this.flags.ptu?.reminder ?? null;
            if (!remFlag) return;

            try {
                const actorDoc = remFlag.actor ? await fromUuid(remFlag.actor) : (this.actor ?? null);
                if (!actorDoc) return ui.notifications.error("PTU | Could not find actor for reminder");
                if (!(game.user.isGM || actorDoc.testUserPermission(game.user, "OWNER"))) return ui.notifications.warn("PTU.Notifications.NotAuthorized");

                const remId = remFlag.id ?? `${remFlag.actor ?? ""}:${remFlag.item ?? ""}:${remFlag.ruleKey ?? ""}:${remFlag.sourceIndex ?? ""}`;
                const currentCombat = game.combat?.id ?? null;
                const muteMap = (actorDoc.getFlag?.("ptu", "mutedReminders") ?? {});
                muteMap[remId] = { combatId: currentCombat };

                try {
                    await actorDoc.setFlag("ptu", "mutedReminders", muteMap);
                }
                catch (err) {
                    console.error("PTU | Failed to set muted reminder flag", err);
                }

                $btn.prop("disabled", true).addClass("muted").text(game.i18n.localize ? game.i18n.localize("PTU.UI.Muted") : "Muted");
            }
            catch (err) {
                console.error("PTU | Error muting reminder", err);
            }
        });
        $html.find("button.contested-check").on("click", async event => {
            event.preventDefault();
            event.stopImmediatePropagation();

            const total = this.rolls[0]?.total;
            const target = this.targets.find(t => t.actor.isOwner);
            if (!target || total === undefined || total === null) return;

            const {actor, token} = this.flags.ptu.origin;
            const tokenDocument = await fromUuid(token);

            const skill = this.context.skill;
            const skillOptions = Object.keys(target.actor.system.skills).sort().map(s=>({ value: s, label: `PTU.Skills.${s}` }));

            const dialog = new Dialog({
                title: game.i18n.format("PTU.Dialog.ContestedCheck.Title", {name: target.actor.name, skill: game.i18n.localize(`PTU.Skills.${skill}`)}),
                content: await foundry.applications.handlebars.renderTemplate("systems/ptu/static/templates/apps/contested-check.hbs", {
                    skill,
                    skillOptions,
                }),
                buttons: {
                    submit: {
                        icon: '<i class="fas fa-check"></i>',
                        label: game.i18n.localize("PTU.Dialog.ContestedCheck.Submit"),
                        callback: async ($html, event) => {
                            const formData = $html.find("select").map((_, select) => ({ name: select.name, value: select.value })).get().reduce((obj, { name, value }) => {
                                obj[name] = value;
                                return obj;
                            }, {});

                            const contestedSkill = target.actor.attributes.skills[formData.skill];
                            if(!contestedSkill) return;
                            
                            await contestedSkill.roll({
                                event,
                                targets: [tokenDocument.object],
                                dc: {
                                    slug: game.i18n.format("PTU.Check.SkillCheck", { skill: game.i18n.localize(`PTU.Skills.${skill}`) }),
                                    value: total,
                                    uuids: {
                                        actor: actor,
                                        token: token
                                    }
                                },
                                callback: async (rolls, targets, msg, event) => {
                                    const contestedTotal = rolls[0]?.total;
                                    if(contestedTotal === undefined || contestedTotal === null) return;

                                    const outcome = total > contestedTotal ? "hit" : "miss";

                                    this.rolls[0].options.outcomes = {
                                        [target.token.uuid]: outcome
                                    };
                                    this.rolls[0].options.targets = [
                                        {
                                            actor: target.actor.uuid,
                                            token: target.token.uuid,
                                            outcome: outcome,
                                            dc: {
                                                slug: game.i18n.format("PTU.Check.SkillCheck", { skill: game.i18n.localize(`PTU.Skills.${formData.skill}`) }),
                                                value: contestedTotal,
                                            }
                                        }
                                    ]

                                    await this.update({
                                        "flags.ptu.context.outcomes": {
                                            [target.token.uuid]: outcome
                                        },
                                        "rolls": [JSON.stringify(this.rolls[0])]
                                    })
                                }
                            })
                        }
                    },
                    cancel: {
                        icon: '<i class="fas fa-times"></i>',
                        label: game.i18n.localize("PTU.Dialog.ContestedCheck.Cancel"),
                    }
                },
                default: "submit"
            })
            dialog.render(true);
        });
    }
}

export { ChatMessagePTU, PTUChatMessageProxy }

const PTUChatMessageProxy = new Proxy(ChatMessagePTU, {
    construct(_target, args) {
        const rolls = args[0].rolls;
        const type = args[0].flags?.ptu?.context?.type;
        if (type == "attack-roll") return new CONFIG.PTU.ChatMessage.documentClasses.attack(...args);
        if (type == "damage-roll") return new CONFIG.PTU.ChatMessage.documentClasses.damage(...args);

        return new ChatMessagePTU(...args);
    }
})