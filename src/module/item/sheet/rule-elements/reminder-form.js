import { RuleElementForm } from './base.js';

class ReminderForm extends RuleElementForm {
    /** @override */
    get template() {
        return "systems/ptu/static/templates/item/rules/reminder.hbs";
    }

    /** @override */
    async getData() {
        const data = await super.getData();

        if (this.rule.predicate === undefined) this.updateItem({ predicate: [] });

        return {
            ...data,
            selectorIsArray: Array.isArray(this.rule.selectors),
            predicationIsMultiple: Array.isArray(this.rule.predicate) && this.rule.predicate.every(p => typeof p === "string"),
            messagePredicationIsMultiple: Array.isArray(this.rule.messagePredicate) && this.rule.messagePredicate.every(p => typeof p === "string"),
        };
    }

    /** @override */
    async activateListeners(html) {
        html.querySelector("[data-action=toggle-selector]")?.addEventListener("click", () => {
            const selector = this.rule.selectors;
            const newValue = Array.isArray(selector) ? selector.at(0) ?? "" : [selector ?? ""].filter((s) => !!s);
            this.updateItem({ selectors: newValue });
        });

        html.querySelector("[data-action=toggle-predicate]")?.addEventListener("click", () => {
            const predicate = this.rule.predicate;
            const newValue = Array.isArray(predicate) ? {"and": predicate.length ? predicate : []} : predicate?.["and"]?.length ? predicate["and"] : [];
            this.updateItem({ predicate: newValue });
        });

        html.querySelector("[data-action=toggle-message-predicate]")?.addEventListener("click", () => {
            const messagePredicate = this.rule.messagePredicate;
            const newValue = Array.isArray(messagePredicate) ? {"and": messagePredicate.length ? messagePredicate : []} : messagePredicate?.["and"]?.length ? messagePredicate["and"] : [];
            this.updateItem({ messagePredicate: newValue });
        });
    }

    /** @override */
    _updateObject(formData) {
        if (Array.isArray(formData.selectors)) {
            formData.selectors = formData.selectors.map(s => s.value).filter(s => !!s);
        }

        if (Array.isArray(formData.predicate) && formData.predicate.every(p => !!p.value)) {
            formData.predicate = formData.predicate.map(s => s.value).filter(s => !!s);
        }

        if(Array.isArray(formData.messagePredicate) && formData.messagePredicate.every(p => !!p.value)) {
            formData.messagePredicate = formData.messagePredicate.map(s => s.value).filter(s => !!s);
        }

        if (typeof formData.message === "string") {
            formData.message = formData.message.trim();
            if (formData.message === "") delete formData.message;
        }

        if (typeof formData.frequency === "string") {
            formData.frequency = formData.frequency.trim() || undefined;
        }

        // Parse complex (non-tagify) predicate strings back to objects so they don't get
        // double-encoded on the next render.
        for (const field of ["predicate", "messagePredicate"]) {
            if (typeof formData[field] === "string") {
                if (formData[field].trim() === "") {
                    delete formData[field];
                } else {
                    try { formData[field] = JSON.parse(formData[field]); }
                    catch { /* sheet.js will surface the syntax error */ }
                }
            }
        }
    }
}

export { ReminderForm };
