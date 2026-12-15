import { sluggify } from "../../util/misc.js";

const CORE_KEYWORD_JOURNAL_UUID = "Compendium.ptu.journals.JournalEntry.keywordsReferenc";

function addPageToCache(page) {
  if (page.type !== "keyword") return;
  const key = sluggify(page.name);
  const existing = CONFIG.PTU.keywordPages.get(key);
  if (!existing) {
    CONFIG.PTU.keywordPages.set(key, [page]);
  } else {
    const idx = existing.findIndex(p => p._id === page._id);
    if (idx >= 0) existing[idx] = page;
    else existing.push(page);
  }
}

function removePageFromCache(page) {
  if (page.type !== "keyword") return;
  const key = sluggify(page.name);
  const existing = CONFIG.PTU.keywordPages.get(key);
  if (!existing) return;
  const filtered = existing.filter(p => p._id !== page._id);
  if (filtered.length) CONFIG.PTU.keywordPages.set(key, filtered);
  else CONFIG.PTU.keywordPages.delete(key);
}

export const Keywords = {
  listen: async () => {
    Hooks.on("init", () => {
      game.ptu.registerReadyAsync(async () => {
        CONFIG.PTU.keywordPages = new Map();
        const keywordJournal = await fromUuid(CORE_KEYWORD_JOURNAL_UUID);
        if (keywordJournal) {
          for (const page of keywordJournal.pages.contents) {
            addPageToCache(page);
          }
        }
        // iterate over all keyword journals in the homebrew settings and add their pages to the cache
        for (const journalId of game.settings.get("ptu", "keywordJournals") ?? []) {
          const journal = await fromUuid(journalId);
          if (journal) {
            for (const page of journal.pages.contents) {
              addPageToCache(page);
            }
          }
        }
      });

      // Keep the keyword pages cache in sync when keyword pages are created/updated/deleted
      Hooks.on("createJournalEntryPage", (page) => {
        if (!CONFIG.PTU.keywordPages) return;
        if (![CORE_KEYWORD_JOURNAL_UUID, ...(game.settings.get("ptu", "keywordJournals") ?? [])].includes(page.parent?.uuid)) return;
        addPageToCache(page);
      });

      Hooks.on("updateJournalEntryPage", (page) => {
        if (!CONFIG.PTU.keywordPages) return;
        if (![CORE_KEYWORD_JOURNAL_UUID, ...(game.settings.get("ptu", "keywordJournals") ?? [])].includes(page.parent?.uuid)) return;
        addPageToCache(page);
      });

      Hooks.on("deleteJournalEntryPage", (page) => {
        if (!CONFIG.PTU.keywordPages) return;
        if (![CORE_KEYWORD_JOURNAL_UUID, ...(game.settings.get("ptu", "keywordJournals") ?? [])].includes(page.parent?.uuid)) return;
        removePageFromCache(page);
      });
    });
  }
};