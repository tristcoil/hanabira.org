// Pages of the open volume already folded into its word list, so the analysis
// only reads the rest. Shared by the loader (restores it) and the analysis.

export const vocabPages: { epoch: number; pages: Set<number> } = { epoch: 0, pages: new Set() };

export function setVocabPages(epoch: number, pages: Set<number>): void {
  vocabPages.epoch = epoch;
  vocabPages.pages = pages;
}
