import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import PaneManager, { type PaneManagerHandle } from '../../src/components/PaneManager';
import { ThemeProvider } from '../../src/themes';

vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    options = {};
    output = document.createElement('pre');

    open(container: HTMLElement) {
      this.output.dataset.testid = 'terminal-output';
      container.appendChild(this.output);
    }

    write(text: string) {
      this.output.append(text);
    }

    dispose() {
      this.output.remove();
    }

    focus() {}
    loadAddon() {}
    onData() {}
    onSelectionChange() {}
  },
}));

afterEach(() => vi.unstubAllGlobals());

it('keeps terminal scrollback and new output when switching away and back', async () => {
  type TerminalListener = (tabId: string, data: string) => void;
  const listeners = new Set<TerminalListener>();
  vi.stubGlobal('electron', {
    onTerminalData: (listener: TerminalListener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onTerminalClosed: () => () => {},
    resizeTerminal: vi.fn(),
    signalTerminalReady: vi.fn(),
  });
  const writeToFirstTerminal = (data: string) => {
    for (const listener of listeners) listener('tab-1', data);
  };
  const paneManager = createRef<PaneManagerHandle>();
  const { container } = render(
    <ThemeProvider>
      <PaneManager
        ref={paneManager}
        initialTerminalId="tab-1"
        terminalIds={['tab-1', 'tab-2']}
        isRecording={false}
        cliNotificationsEnabled={false}
        fontSize={14}
        onCreateTerminal={vi.fn()}
        onCloseTerminal={vi.fn()}
        onFocusTerminal={vi.fn()}
      />
    </ThemeProvider>,
  );

  const output = await screen.findByTestId('terminal-output');
  const lines = Array.from({ length: 150 }, (_, index) => `Terminal output line ${index + 1}\n`);
  act(() => writeToFirstTerminal(lines.join('')));

  act(() => paneManager.current?.focusByTerminalId('tab-2'));
  expect(container.querySelector('[data-terminal-input="tab-2"]')).toHaveFocus();
  expect(output).not.toBeInTheDocument();
  act(() => writeToFirstTerminal('Output while the tab is hidden\n'));

  act(() => paneManager.current?.focusByTerminalId('tab-1'));
  expect(container.querySelector('[data-terminal-input="tab-1"]')).toHaveFocus();
  expect(screen.getByTestId('terminal-output')).toBe(output);
  expect(output.textContent).toBe(lines.join('') + 'Output while the tab is hidden\n');
});
