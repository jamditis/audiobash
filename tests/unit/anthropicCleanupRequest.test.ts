// @vitest-environment node
// The handlers run in Electron's main process, where the Anthropic SDK sees Node, not a browser.
import { createRequire } from 'module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

type Handler = (
  _event: unknown,
  data: Record<string, unknown>,
) => Promise<{ success: boolean; text?: string }>;

interface CapturedRequest {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

function messageResponse(model: string, text: string) {
  return new Response(
    JSON.stringify({
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model,
      content: [{ type: 'text', text }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 3 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function registerWithSdk(requests: CapturedRequest[]) {
  const Anthropic = require('@anthropic-ai/sdk').default;
  const { registerTranscriptionHandlers } = require('../../electron/transcriptionHandlers.cjs');
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    requests.push({ url, headers: new Headers(init.headers), body });
    return messageResponse(body.model, 'ls -la');
  });
  const handlers: Record<string, Handler> = {};

  registerTranscriptionHandlers({
    ipcMain: {
      handle: (channel: string, handler: Handler) => {
        handlers[channel] = handler;
      },
    },
    getApiKey: async (provider: string) => `${provider}-test-key`,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    createRequestBudget: () => ({
      runStage: (
        _label: string,
        operation: (context: { signal: AbortSignal; timeoutMs: number }) => Promise<unknown>,
      ) => operation({ signal: new AbortController().signal, timeoutMs: 30_000 }),
    }),
    createOpenAIClient: () => ({
      audio: { transcriptions: { create: async () => ({ text: 'list files' }) } },
    }),
    createAnthropicClient: (apiKey: string) => new Anthropic({ apiKey, fetch }),
  });

  return handlers;
}

function requestData(modelId: string) {
  return {
    requestId: crypto.randomUUID(),
    audioBase64: Buffer.from([0, 1, 2, 255]).toString('base64'),
    prompt: 'Make a command',
    modelId,
  };
}

describe('Claude cleanup request on Anthropic SDK 1.x', () => {
  it.each([
    {
      modelId: 'claude-sonnet',
      model: 'claude-sonnet-5-5',
      beta: 'server-side-fallback-2026-07-01',
      extra: { fallbacks: 'default' },
    },
    { modelId: 'claude-haiku', model: 'claude-haiku-5-5', beta: null, extra: {} },
  ])(
    'sends the $modelId selection on API version 2026-10-21',
    async ({ modelId, model, beta, extra }) => {
      const requests: CapturedRequest[] = [];
      const handlers = registerWithSdk(requests);

      const result = await handlers['transcribe-with-anthropic']({}, requestData(modelId));

      expect(result).toEqual({ success: true, text: 'ls -la' });
      expect(requests).toHaveLength(1);
      const [request] = requests;
      expect(new URL(request.url).pathname).toBe('/v1/messages');
      expect(request.headers.get('anthropic-version')).toBe('2026-10-21');
      expect(request.headers.get('anthropic-beta')).toBe(beta);
      expect(request.headers.get('authorization')).toBe('Bearer anthropic-test-key');
      expect(request.headers.get('x-api-key')).toBeNull();
      expect(request.body).toEqual({
        model,
        max_tokens: 2048,
        output_config: { effort: 'low' },
        messages: [{ role: 'user', content: 'Make a command\n\nlist files' }],
        ...extra,
      });
    },
  );
});
