import { mkdtempSync, rmSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Runs the real main process with Electron and node-pty replaced, so it proves that the selection
// reaches the spawned PTY.
const require = createRequire(import.meta.url);
const Module = require('module');
const mainPath = require.resolve('../../electron/main.cjs');
const originalLoad = Module._load;
const userData = mkdtempSync(join(tmpdir(), 'audiobash-main-'));
const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
const spawn = vi.fn(() => ({ pid: 1, onData: vi.fn(), onExit: vi.fn(), kill: vi.fn() }));

// Answers every property and call that main.cjs makes on Electron at startup.
function stub(overrides: Record<string, unknown> = {}): unknown {
  return new Proxy(function () {}, {
    get: (_, key) => {
      if (key in overrides) return overrides[key as string];
      if (key === 'then' || typeof key === 'symbol') return undefined;
      return stub();
    },
    apply: () => stub(),
    construct: () => stub() as object,
  });
}

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);

describe.skipIf(process.platform === 'win32')('shell setting in the main process', () => {
  beforeAll(async () => {
    vi.stubEnv('SHELL', '/bin/sh');
    const electron = stub({
      app: stub({
        getPath: () => userData,
        getAppPath: () => userData,
        isPackaged: false,
        isQuitting: false,
        requestSingleInstanceLock: () => true,
        whenReady: () => Promise.resolve(),
      }),
      ipcMain: {
        on: vi.fn(),
        handle: (channel: string, handler: never) => handlers.set(channel, handler),
      },
    });
    Module._load = function (id: string, ...rest: unknown[]) {
      if (id === 'electron') return electron;
      if (id === 'node-pty') return { spawn };
      return originalLoad.call(this, id, ...rest);
    };
    require(mainPath);
    await vi.waitFor(() => expect(spawn).toHaveBeenCalled());
  });

  beforeEach(() => spawn.mockClear());

  afterAll(() => {
    Module._load = originalLoad;
    delete require.cache[mainPath];
    vi.unstubAllEnvs();
    rmSync(userData, { recursive: true, force: true });
  });

  it('starts the selected shell and reports it', async () => {
    expect(await invoke('set-shell', 'bash')).toEqual({ success: true });
    await invoke('create-terminal', 'tab-2');

    expect(spawn.mock.calls[0]).toEqual([expect.stringMatching(/\/bash$/), [], expect.anything()]);
    expect(await invoke('get-terminal-context', 'tab-2')).toMatchObject({ shell: 'bash' });
    expect(await invoke('get-terminal-context', 'tab-1')).toMatchObject({ shell: 'sh' });
    expect(await invoke('get-shell-settings')).toMatchObject({ selected: 'bash' });
  });

  it('refuses an executable path from the renderer', async () => {
    expect(await invoke('set-shell', '/tmp/evil')).toEqual({ success: false });
    expect(await invoke('get-shell-settings')).toMatchObject({ selected: 'bash' });
  });
});
