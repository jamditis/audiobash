import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { delimiter, join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const {
  listShells,
  resolveShell,
  readGitBashCwd,
  buildCdCommand,
} = require('../../electron/shellQuote.cjs');

const originalPlatform = process.platform;
let root: string;

function install(...parts: string[]): string {
  const file = join(root, ...parts);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, '');
  chmodSync(file, 0o755);
  return file;
}

function usePlatform(platform: string): void {
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'audiobash-shell-'));
  vi.stubEnv('SystemRoot', join(root, 'Windows'));
  vi.stubEnv('ProgramFiles', join(root, 'Program Files'));
  vi.stubEnv('LOCALAPPDATA', join(root, 'Local'));
  vi.stubEnv('PATH', [join(root, 'Windows', 'System32'), join(root, 'bin')].join(delimiter));
});

afterEach(() => {
  usePlatform(originalPlatform);
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe('selected shell on Windows', () => {
  beforeEach(() => usePlatform('win32'));

  it('starts the executable of each installed shell', () => {
    const pwsh = install('Program Files', 'PowerShell', '7', 'pwsh.exe');
    const cmd = install('Windows', 'System32', 'cmd.exe');
    const bash = install('Program Files', 'Git', 'bin', 'bash.exe');

    expect(resolveShell('powershell')).toMatchObject({ path: 'powershell.exe', missing: null });
    expect(resolveShell('pwsh')).toMatchObject({ path: pwsh, missing: null });
    expect(resolveShell('cmd')).toMatchObject({ path: cmd, missing: null });
    expect(resolveShell('bash')).toMatchObject({ path: bash, missing: null });
  });

  it('uses the default and names the selected shell when it is not installed', () => {
    expect(resolveShell('pwsh')).toEqual({
      id: 'powershell',
      label: 'Windows PowerShell',
      path: 'powershell.exe',
      missing: 'PowerShell 7',
    });
  });

  it('does not take the WSL launcher for Git Bash', () => {
    install('Windows', 'System32', 'bash.exe');
    expect(resolveShell('bash').missing).toBe('Git Bash');
    const bash = install('bin', 'bash.exe');
    expect(resolveShell('bash').path).toBe(bash);
  });

  it('quotes a directory for both PowerShell hosts', () => {
    const pwsh = install('Program Files', 'PowerShell', '7', 'pwsh.exe');
    for (const shell of ['powershell.exe', pwsh]) {
      expect(buildCdCommand(shell, "C:\\O'Brien").command).toBe(
        "Set-Location -LiteralPath 'C:\\O''Brien'",
      );
    }
  });
});

describe('Git Bash directory', () => {
  const title = (dir: string) => `\x1b]0;MINGW64:${dir}\x07\r\nme@pc MINGW64 ~\r\n$ `;

  it('reads the last prompt title as a Windows path', () => {
    expect(readGitBashCwd(title('/c/work') + title('/d/my files/app'))).toBe('D:\\my files\\app');
    expect(readGitBashCwd(title('/c'))).toBe('C:\\');
  });

  it('ignores output without a Windows folder', () => {
    expect(readGitBashCwd(title('/usr/bin'))).toBeNull();
    expect(readGitBashCwd('/c/work $ ')).toBeNull();
  });
});

describe.skipIf(originalPlatform === 'win32')('selected shell on macOS and Linux', () => {
  beforeEach(() => {
    usePlatform('linux');
    vi.stubEnv('SHELL', '/bin/zsh');
  });

  it('starts the selected shell instead of $SHELL', () => {
    const bash = install('bin', 'bash');
    expect(resolveShell('bash')).toMatchObject({ path: bash, missing: null });
    expect(resolveShell('system').path).toBe('/bin/zsh');
  });

  it.each([undefined, 'powershell', '/tmp/evil'])('uses the default for the id %s', (id) => {
    expect(resolveShell(id)).toMatchObject({ id: 'system', path: '/bin/zsh', missing: null });
    expect(listShells().some((shell: { id: string }) => shell.id === id)).toBe(false);
  });
});
