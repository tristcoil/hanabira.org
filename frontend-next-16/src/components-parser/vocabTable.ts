/**
 * The AI vocabulary list (llm-api vocabulary-list) is a Markdown table whose
 * first column is the word in dictionary form (express-llm gpt_prompts.js
 * vocabularyListPrompt). These pure helpers pull those words out so the
 * learner's state can sit on every row.
 */

/** The word in one first-column cell: emphasis and code marks dropped, and a
 *  reading the model added in brackets (食べる（たべる）) cut off. */
export function vocabCellWord(cell: string): string {
  return cell.replace(/[*`]/g, "").replace(/[（(【[].*$/, "").trim();
}

/** Words of every table in the Markdown, in row order: the first cell of
 *  each body row; header and separator rows are skipped. */
export function vocabTableWords(markdown: string): string[] {
  const words: string[] = [];
  // A table's rows before its separator row are its header.
  let inHeader = true;
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("|")) {
      inHeader = true;
      continue;
    }
    if (/^\|[\s:|-]+$/.test(line)) {
      inHeader = false;
      continue;
    }
    if (inHeader) continue;
    const word = vocabCellWord(line.slice(1).split("|")[0] ?? "");
    if (word) words.push(word);
  }
  return words;
}
