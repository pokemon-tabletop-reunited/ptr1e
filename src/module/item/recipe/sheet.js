import { PTUItemSheet } from "../index.js";

class PTURecipeSheet extends PTUItemSheet {

    /** @override */
    activateListeners(html) {
        super.activateListeners(html);

        if (!this.isEditable) return;

        html.find('.add-ingredient').click(async (event) => {
            event.preventDefault();
            const ingredients = foundry.utils.duplicate(this.item.system.ingredients ?? []);
            ingredients.push({ name: "", quantity: 1 });
            await this.item.update({ "system.ingredients": ingredients });
        });

        html.find('.remove-ingredient').click(async (event) => {
            event.preventDefault();
            const index = Number(event.currentTarget.dataset.index);
            const ingredients = foundry.utils.duplicate(this.item.system.ingredients ?? []);
            ingredients.splice(index, 1);
            await this.item.update({ "system.ingredients": ingredients });
        });

        html.find('.ingredient-name, .ingredient-qty').on('change', async (event) => {
            event.preventDefault();
            const index = Number(event.currentTarget.dataset.index);
            const field = event.currentTarget.dataset.field;
            const value = field === "quantity" ? Number(event.currentTarget.value) : event.currentTarget.value;
            const ingredients = foundry.utils.duplicate(this.item.system.ingredients ?? []);
            if (ingredients[index] !== undefined) {
                ingredients[index][field] = value;
                await this.item.update({ "system.ingredients": ingredients });
            }
        });
    }
}

export { PTURecipeSheet }
