import type { Scene } from '@living-book/scene';

type Narration = { text: string; audioBase64?: string };

export class NarrationLoader {
  private cache = new Map<string, Narration>();
  private pending = new Map<string, Promise<Narration>>();

  load(experienceId: string, scene: Scene, index: number, voice: string): Promise<Narration> {
    const key = JSON.stringify([experienceId, scene.steps[index], voice]);
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    const pending = this.pending.get(key);
    if (pending) return pending;
    const request = fetch(`/api/experiences/${experienceId}/explain`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stepIndex: index, voice }), signal: AbortSignal.timeout(60000),
    }).then(async (response) => {
      if (!response.ok) throw new Error('Explanation unavailable');
      const data = await response.json();
      const result = { text: String(data.explanation || ''), audioBase64: data.audioBase64 as string | undefined };
      if (result.text) {
        if (this.cache.size >= 30) this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(key, result);
      }
      return result;
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, request);
    return request;
  }
}
