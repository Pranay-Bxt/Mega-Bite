export class OllamaUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OllamaUnavailableError';
  }
}

export type ChatRequest = { model: string; prompt: string; imageBase64?: string; format: object; temperature?: number };
export type OllamaClient = {
  chat(req: ChatRequest): Promise<string>;
  ping(): Promise<boolean>;
};

export const CHAT_TIMEOUT_MS = 180_000;

export function createOllamaClient(baseUrl: string, fetchImpl: typeof fetch = fetch): OllamaClient {
  const base = baseUrl.replace(/\/$/, '');
  return {
    async chat({ model, prompt, imageBase64, format, temperature = 0.1 }) {
      let res: Response;
      try {
        res = await fetchImpl(`${base}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
          body: JSON.stringify({
            model,
            stream: false,
            keep_alive: '10m',
            format,
            options: { temperature },
            messages: [{ role: 'user', content: prompt, ...(imageBase64 ? { images: [imageBase64] } : {}) }],
          }),
        });
      } catch (e: any) {
        if (e?.name === 'TimeoutError') throw new Error('The model took longer than 3 minutes');
        throw new OllamaUnavailableError(`Ollama not reachable: ${e?.message ?? e}`);
      }
      if (res.status === 404) throw new Error(`Model not found. Run: ollama pull ${model}`);
      if (!res.ok) throw new Error(`Ollama error ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const body: any = await res.json();
      return String(body?.message?.content ?? '');
    },
    async ping() {
      try {
        const r = await fetchImpl(`${base}/api/tags`, { signal: AbortSignal.timeout(2000) });
        return r.ok;
      } catch {
        return false;
      }
    },
  };
}
