import { PTUItem } from '../index.js';

const SKILL_UNLOCK_KEYS = {
    'adept skills unlocked': 'adeptSkills',
    'expert skills unlocked': 'expertSkills',
    'master skills unlocked': 'masterSkills',
    'virtuoso unlocked': 'virtuoso',
};

class PTUEdge extends PTUItem {

    /**
     * Returns the prerequisites array with skill unlock entries resolved to include
     * the current track's level requirement, e.g. "Adept Skills Unlocked (Level 2)".
     */
    get resolvedPrerequisites() {
        const prereqs = this.system.prerequisites ?? [];
        const advancement = game.settings.get("ptu", "variant.trainerAdvancement");
        const progression = CONFIG.PTU.data.trainerProgressions[advancement]
            ?? CONFIG.PTU.data.trainerProgressions["ptr-update"];
        const skillUnlocks = progression.skillUnlocks ?? {};

        return prereqs.map(p => {
            const key = SKILL_UNLOCK_KEYS[p.toLowerCase()];
            if (key !== undefined && skillUnlocks[key] !== undefined) {
                return `${p} (Level ${skillUnlocks[key]})`;
            }
            return p;
        });
    }

}

export { PTUEdge }
