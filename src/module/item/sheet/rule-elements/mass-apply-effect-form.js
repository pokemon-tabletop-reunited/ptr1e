import { RuleElementForm } from './base.js';

class MassApplyEffectForm extends RuleElementForm {
    /** @override */
    get template() {
        return "systems/ptu/static/templates/item/rules/mass-apply-effect.hbs";
    }

    /** @override */
    async getData() {
        const data = await super.getData();
        const uuid = this.rule.uuid ? String(this.rule.uuid) : null;
        const granted = uuid ? await fromUuid(uuid) : null;

        if (this.rule.predicate === undefined) this.updateItem({ predicate: [] });
        if (this.rule.targetPredicate === undefined) this.updateItem({ targetPredicate: [] });

        return {
            ...data,
            granted,
            predicationIsMultiple: Array.isArray(this.rule.predicate) && this.rule.predicate.every(p => typeof p === "string"),
            targetPredicationIsMultiple: Array.isArray(this.rule.targetPredicate) && this.rule.targetPredicate.every(p => typeof p === "string"),
            isEmanation: this.rule.mode === "emanation",
        };
    }

    /** @override */
    activateListeners(html) {
        html.querySelector("[data-action=toggle-predicate]")?.addEventListener("click", () => {
            const predicate = this.rule.predicate;
            const newValue = Array.isArray(predicate)
                ? { "and": predicate.length ? predicate : [] }
                : predicate?.["and"]?.length ? predicate["and"] : [];
            this.updateItem({ predicate: newValue });
        });

        html.querySelector("[data-action=toggle-target-predicate]")?.addEventListener("click", () => {
            const targetPredicate = this.rule.targetPredicate;
            const newValue = Array.isArray(targetPredicate)
                ? { "and": targetPredicate.length ? targetPredicate : [] }
                : targetPredicate?.["and"]?.length ? targetPredicate["and"] : [];
            this.updateItem({ targetPredicate: newValue });
        });
    }

    /** @override */
    _updateObject(formData) {
        if (typeof formData.uuid === "string") {
            formData.uuid = formData.uuid.trim();
            if (formData.uuid === "") delete formData.uuid;
        }

        if (formData.range !== undefined && formData.range !== "") {
            formData.range = this.coerceNumber(formData.range);
        } else {
            delete formData.range;
        }

        if (!formData.includeSelf) delete formData.includeSelf;

        if (Array.isArray(formData.predicate) && formData.predicate.every(p => !!p.value)) {
            formData.predicate = formData.predicate.map(s => s.value).filter(s => !!s);
        }

        if (Array.isArray(formData.targetPredicate) && formData.targetPredicate.every(p => !!p.value)) {
            formData.targetPredicate = formData.targetPredicate.map(s => s.value).filter(s => !!s);
        }

        // Parse complex (non-tagify) predicate strings back to objects so they don't get
        // double-encoded on the next render.
        for (const field of ["predicate", "targetPredicate"]) {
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

export { MassApplyEffectForm };
