// Checks the request shapes the Decisions API accepts for a PDF, and how fast it answers about one.
//   cd apps/server && LB_ENV_FILE=<main checkout>/apps/server/.env.local SPEND_LEDGER=... SPEND_WHO=models \
//     pnpm exec tsx scripts/decide-probe.mts
// It builds a one-page PDF in memory (no file is read), sends it with a few block shapes straight to the endpoint
// and then through decide(), and prints what came back. Costs a fraction of a cent.
import { config } from '../src/config.js';
import { decide } from '../src/decide.js';

/** A minimal valid one-page PDF with a few lines of Helvetica text. */
export function tinyPdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const stream = `BT /F1 18 Tf 72 720 Td 24 TL ${lines.map((l) => `(${esc(l)}) Tj T*`).join(' ')} ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pdf = tinyPdf(['Chapter 11: Electricity', "Ohm's law: V = I R", 'A 4 ohm resistor carries 0.5 A, so V = 2 V.']);
  const questions = {
    ohm: { type: 'noul', instructions: "Does the document state Ohm's law?" },
    volts: { type: 'noul', instructions: 'Does the document say the voltage is 9 V?' },
  };
  const shapes: Record<string, any> = {
    'document data+mime_type': { type: 'document', data: pdf.toString('base64'), mime_type: 'application/pdf' },
    'pdf data+mime_type': { type: 'pdf', data: pdf.toString('base64'), mime_type: 'application/pdf' },
    'document without mime_type': { type: 'document', data: pdf.toString('base64') },
  };
  for (const [name, block] of Object.entries(shapes)) {
    const t0 = Date.now();
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/decisions', { method: 'POST', headers: { 'x-goog-api-key': config.apiKey, 'content-type': 'application/json' }, body: JSON.stringify({ model: config.decisionModel, input: [block], questions }) });
    const j: any = await res.json().catch(() => ({}));
    console.log(`${name}: HTTP ${res.status} in ${Date.now() - t0} ms`, res.ok ? JSON.stringify({ ohm: j.answers?.ohm?.noul, volts: j.answers?.volts?.noul, usage: j.usage }) : JSON.stringify(j.error).slice(0, 300));
  }
  const t0 = Date.now();
  const d = await decide([{ pdf }], { ohm: { type: 'yesno', ask: "Does the document state Ohm's law?" }, volts: { type: 'yesno', ask: 'Does the document say the voltage is 9 V?' } }, { label: 'decide-probe', noFallback: true });
  console.log(`decide() with a pdf block: via ${d.via} in ${Date.now() - t0} ms, ohm ${d.answers.ohm.yes.toFixed(3)}, volts ${d.answers.volts.yes.toFixed(3)}, ${d.inTokens} tokens`);
}
