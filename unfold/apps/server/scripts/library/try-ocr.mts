// Reads the text of a few library pages with the page-text reader and says what the model answered (for a page the
// ingestion could not read). Spends a few cents under SPEND_WHO.
//   pnpm exec tsx scripts/library/try-ocr.mts <bookId> <chapter> <page>[,<page>...] [hi|en]
import { libFiles } from '../../src/library/files.js';
import { rel } from '../../src/library/ingest/paths.js';
import { readPageText } from '../../src/library/ingest/ocr.js';

const [bookId, ch, pages, lang = 'hi'] = process.argv.slice(2);
for (const p of pages!.split(',').map(Number)) {
  const jpeg = await libFiles.read(rel.page(bookId!, Number(ch), p));
  if (!jpeg) { console.log(`p${p}: no image`); continue; }
  try {
    const r = await readPageText(jpeg, lang as 'hi' | 'en', `try-ocr ${bookId} ch${ch} p${p}`);
    console.log(`p${p}: ${r.text.length} characters, $${r.usage.costUsd.toFixed(4)} (${r.usage.model}, ${r.usage.outTokens} tokens)\n${r.text.slice(0, 300)}\n`);
  } catch (e: any) { console.log(`p${p}: FAILED ${String(e?.message || e).slice(0, 300)}`); }
}
