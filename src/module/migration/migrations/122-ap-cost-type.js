import { MigrationBase } from "../base.js";

const AFFECTED_TYPES = ["feat", "move", "ability", "contestmove", "edge", "pokeedge", "capability", "item", "spiritaction"];

export class Migration122APCostType extends MigrationBase {
    static version = 0.122;

    async updateItem(item) {
        if (!AFFECTED_TYPES.includes(item.type)) return;
        if (!item.system?.ap) return;
        if (typeof item.system.ap.bind !== "boolean") return; // already migrated

        item.system.ap.type = item.system.ap.bind ? "bind" : "use";
        delete item.system.ap.bind;
    }
}
