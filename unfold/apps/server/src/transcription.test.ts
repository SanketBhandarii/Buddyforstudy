import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./gemini.js', () => ({ generateJson: vi.fn() }));
vi.mock('./groq.js', () => ({ groqAvailable: vi.fn(), groqTranscribeAudio: vi.fn() }));
import { generateJson } from './gemini.js';
import { groqAvailable, groqTranscribeAudio } from './groq.js';
import { transcribeQuestion } from './transcription.js';
beforeEach(() => vi.resetAllMocks());
describe('recorded questions', () => {
  it('uses the recognizer transcript without inventing a page-related question', async () => {
    vi.mocked(groqAvailable).mockReturnValue(true);
    vi.mocked(groqTranscribeAudio).mockResolvedValue('  Why does heat flow?  ');
    expect(await transcribeQuestion(Buffer.from('audio'), 'audio/wav')).toBe('Why does heat flow?');
    expect(generateJson).not.toHaveBeenCalled();
  });
  it('sends actual audio to the fallback transcription model', async () => {
    vi.mocked(generateJson).mockResolvedValue({ json: { transcript: 'Explain conduction electrons.' } } as any);
    expect(await transcribeQuestion(Buffer.from('audio'), 'audio/wav')).toBe('Explain conduction electrons.');
    const request = vi.mocked(generateJson).mock.calls[0]![0];
    expect(request.parts[0]).toEqual({ inlineData: { mimeType: 'audio/wav', data: Buffer.from('audio').toString('base64') } });
    expect(request.system).toContain('Do not answer');
  });
  it('preserves an empty transcript so silence cannot become an answer', async () => {
    vi.mocked(generateJson).mockResolvedValue({ json: { transcript: '' } } as any);
    expect(await transcribeQuestion(Buffer.from('audio'), 'audio/wav')).toBe('');
  });
  it('rejects oversized clips before calling a provider', async () => {
    await expect(transcribeQuestion(Buffer.alloc(3_000_001), 'audio/wav')).rejects.toThrow('60 seconds');
    expect(generateJson).not.toHaveBeenCalled();
  });
});
