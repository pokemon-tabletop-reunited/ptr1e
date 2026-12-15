import { PTUCONFIG } from "../config/index.js"
import { GamePTU } from "../game-ptu.js"
import { registerSettings } from "../../module/system/index.js"
import { registerHandlebarsHelpers } from "../handlebars.js"
import { registerSheets } from "../sheets.js"
import { registerTemplates } from "../templates.js"
import { measureDistances } from "../../module/canvas/helpers.js"
import { registerGithubSync, ptr1eGH } from "../../module/apps/github-sync/index.js"
import TokenRulerPTU from '../../module/canvas/ruler.js'
import { ContentSetRedirects } from "./content-set-redirects.js"
import { buildActorPrereqContext, checkSinglePrereq } from "../../util/prereq-checker.js"

export const Init = {
    listen() {
        Hooks.on("init", () => {
            // Add your init hooks here
            console.log("PTU System | Initializing Pokemon Tabletop Reunited System")

            // Add actor() to window
            window.actor = function () {
                return canvas.tokens.controlled[0].actor;
            }

            // Add PTUCONFIG to CONFIG
            CONFIG.PTU = PTUCONFIG

            CONFIG.User.documentClass = PTUCONFIG.User.documentClass;

            // Set custom combat settings
            CONFIG.Combat.initiative = PTUCONFIG.combat.initiative;
            CONFIG.Combat.documentClass = PTUCONFIG.combat.documentClass;
            CONFIG.Combat.defeatedStatusId = PTUCONFIG.combat.defeatedStatusId;
            CONFIG.Combatant.documentClass = PTUCONFIG.combatant.documentClass;
            CONFIG.ui.combat = PTUCONFIG.combat.uiClass;
            
            // Register combat config hooks to inject League Battle setting
            PTUCONFIG.combat.sheetClass.registerHooks();

            // Define custom Entity classes
            CONFIG.Actor.documentClass = PTUCONFIG.Actor.proxy;
            CONFIG.Item.documentClass = PTUCONFIG.Item.proxy;

            // Register typed JournalEntryPage document classes
            CONFIG.JournalEntryPage.documentClasses ??= {};
            for (const [type, cls] of Object.entries(PTUCONFIG.JournalEntryPage.documentClasses)) {
                CONFIG.JournalEntryPage.documentClasses[type] = cls;
            }

            // Disable Active Effects
            CONFIG.ActiveEffect.documentClass = PTUCONFIG.ActiveEffect.documentClass

            // Define Status Effects
            CONFIG.statusEffects = PTUCONFIG.statusEffects;

            // Define Custom Token Object Class
            CONFIG.Token.objectClass = PTUCONFIG.Token.objectClass;
            CONFIG.Token.documentClass = PTUCONFIG.Token.documentClass;

            // Use a custom TokenRuler for color-coded movement
            CONFIG.Token.rulerClass = TokenRulerPTU;

            // Define Custom Roll classes
            CONFIG.Dice.rolls ??= []
            CONFIG.Dice.rolls.push(...PTUCONFIG.Dice.rolls);

            // Define Custom Chat 
            CONFIG.ui.chat = PTUCONFIG.ui.chatlog.documentClass;
            CONFIG.ChatMessage.documentClass = PTUCONFIG.ChatMessage.documentClass;

            // Define other custom UI classes
            CONFIG.ui.hotbar = PTUCONFIG.ui.hotbar.documentClass;

            CONFIG.checkSinglePrereq = checkSinglePrereq;
            CONFIG.buildActorPrereqContext = buildActorPrereqContext;

            // Insert templates into DOM tree so Applications can render into
            if (document.querySelector("body") !== null) {
                // Template element for effects-panel
                const body = document.querySelector("body");
                const template = document.createElement("template");
                template.setAttribute("id", "ptu-token-panel");
                body?.appendChild(template);
            }

            // Register stuff with the Foundry client
            registerSheets();
            // registerFonts();
            registerHandlebarsHelpers();
            // registerKeybindings();
            registerSettings();
            registerTemplates();

            // GitHub Sync — in-app commit/PR workflow for content contributors
            registerGithubSync({
                systemId: "ptu",
                apiUrl: "https://vecna.ddns.net/ptr1e-github-foundry-sync",
                documentTypes: {
                    move:         "ptu.moves",
                    ability:      "ptu.abilities",
                    feat:         "ptu.feats",
                    edge:         "ptu.edges",
                    effect:       "ptu.effects",
                    condition:    "ptu.effects",
                    species:      "ptu.species",
                    item:         "ptu.items",
                    recipe:       "ptu.items",
                    capability:   "ptu.capabilities",
                    pokeedge:     "ptu.poke-edges",
                    reference:    "ptu.references",
                    spiritaction: "ptu.spirit-actions",
                    journal:      "ptu.journals",
                },
                // Reuse PTU's existing devMode setting rather than registering a new one
                devModeSettingKey: "devMode",
                getReferencedDocuments: ptr1eGH.getReferencedDocuments,
                transform: ptr1eGH.transform,
            });

            if(game.settings.get("ptu", "devMode")) CONFIG.ui.items.prototype._onDragStart = _onDragStart;

            // Register Constants
            CONST = {
                ...CONST,
                STATS_FACTOR: 0.5,
                STATS_SIGMA: 3.5,
            }
            Object.seal(CONST);

            // Create and populate initial game.ptu interface
            GamePTU.onInit();
        })

        // Register UUID redirects for active content sets (must run before ready)
        ContentSetRedirects.listen();
        Hooks.on("canvasInit", function () {
            // Extend Diagonal Measurement
            foundry.grid.SquareGrid.prototype.measureDistances = measureDistances;
        });
    }
}

/** @override */
function _onDragStart(event) {
    if ( ui.context ) ui.context.close({animate: false});
    const li = event.currentTarget.closest(".directory-item");
    const item = game.items.get(li.dataset.entryId);
    if ( !item ) return;
    const dragData = {
        type: item.documentName,
        data: item.toObject()
    }
    event.dataTransfer.setData("text/plain", JSON.stringify(dragData));
  }