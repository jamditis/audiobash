import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/components/PaneManager', () => ({ default: () => null }));
vi.mock('../../src/components/VoiceOverlay', () => ({ default: () => null }));
vi.mock('../../src/components/Settings', () => ({ default: () => null }));
vi.mock('../../src/components/StatusIndicator', () => ({ default: () => null }));
vi.mock('../../src/components/ConsoleErrorViewer', () => ({ default: () => null }));

import App from '../../src/App';

const setShell = vi.fn(() => Promise.resolve({ success: true }));
const getTerminalShell = vi.fn();

beforeEach(() => {
  setShell.mockClear();
  localStorage.clear();
  const methods: Record<string, unknown> = { setShell, getTerminalShell };
  // Listeners return their cleanup function; every other call resolves to nothing.
  const electron = new Proxy(methods, {
    get: (target, key: string) =>
      target[key] ?? (key.startsWith('on') ? () => () => {} : () => Promise.resolve(undefined)),
  });
  Object.defineProperty(window, 'electron', { value: electron, configurable: true });
});

afterEach(cleanup);

describe('terminal shell in the window', () => {
  it('names the shell that runs and says when the selected one is not installed', async () => {
    getTerminalShell.mockResolvedValue({
      id: 'powershell',
      label: 'Windows PowerShell',
      missing: 'PowerShell 7',
    });
    render(<App />);

    const notice = await screen.findByRole('status');
    expect(notice.textContent).toContain(
      'PowerShell 7 is not installed. This terminal uses Windows PowerShell.',
    );
    expect(screen.getAllByText('Windows PowerShell')).toHaveLength(2); // title bar and tab

    fireEvent.click(screen.getByText('Dismiss'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('moves the selection of an older release to the main process once', async () => {
    getTerminalShell.mockResolvedValue({ id: 'cmd', label: 'Command Prompt', missing: null });
    localStorage.setItem('audiobash-shell', 'cmd');
    render(<App />);

    await waitFor(() => expect(localStorage.getItem('audiobash-shell')).toBeNull());
    expect(setShell).toHaveBeenCalledExactlyOnceWith('cmd');
  });
});
