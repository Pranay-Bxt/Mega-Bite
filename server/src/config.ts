import path from 'node:path';

export type Config = {
  port: number;
  ollamaUrl: string;
  dataDir: string;
  uploadsDir: string;
  webDist: string;
};

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const root = path.resolve(env.APP_ROOT ?? process.cwd());
  return {
    port: Number(env.PORT ?? 3000),
    ollamaUrl: env.OLLAMA_URL ?? 'http://127.0.0.1:11434',
    dataDir: path.resolve(root, env.DATA_DIR ?? 'data'),
    uploadsDir: path.resolve(root, env.UPLOADS_DIR ?? 'uploads'),
    webDist: path.resolve(root, env.WEB_DIST ?? 'web/dist'),
  };
}
