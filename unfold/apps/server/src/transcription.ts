import { generateJson } from './gemini.js';
import { groqAvailable, groqTranscribeAudio } from './groq.js';

/** Transcription is deliberately independent of lesson content: never infer a question from the page. */
export async function transcribeQuestion(bytes: Buffer, mime: string): Promise<string> {
  if (!bytes.length || bytes.length > 3_000_000) throw new Error('Please record a question of up to 60 seconds.');
  let transcript = '';
  if (groqAvailable()) transcript = await groqTranscribeAudio(bytes, mime).catch(() => '');
  if (!transcript) {
    const result = await generateJson<{ transcript: string }>({
      model: 'ask', label: 'question-transcription', temperature: 0, maxTokens: 700,
      system: 'Transcribe only the audible words in this recording. Accept Indian English accents and preserve Hindi or mixed-language speech as spoken. Do not answer, complete, translate, or guess a question. For silence, noise, or unintelligible speech return an empty transcript. Return JSON {"transcript":"..."}.',
      parts: [{ inlineData: { mimeType: mime, data: bytes.toString('base64') } }, { text: 'Transcribe this recording faithfully.' }],
      schema: { type: 'object', properties: { transcript: { type: 'string' } }, required: ['transcript'] },
    });
    transcript = String(result.json?.transcript || '');
  }
  return transcript.replace(/\s+/g, ' ').trim();
}
