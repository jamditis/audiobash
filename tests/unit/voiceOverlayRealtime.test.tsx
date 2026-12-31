import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useCallback, useLayoutEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from '../../src/App';
import VoiceOverlay from '../../src/components/VoiceOverlay';
import { ConsoleErrorProvider } from '../../src/contexts/ConsoleErrorContext';
import { transcriptionService } from '../../src/services/transcriptionService';
import { ThemeProvider } from '../../src/themes';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: Deferred<T>['resolve'];
  let reject!: Deferred<T>['reject'];
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, reject, resolve };
}

function stubWorkingAudioContext() {
  class MockAudioContext {
    close = vi.fn(async () => undefined);
    createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
    createAnalyser = vi.fn(() => ({ fftSize: 0 }));
  }
  vi.stubGlobal('AudioContext', MockAudioContext);
}

const realtimeRuntime = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  cancel: vi.fn(),
  commit: vi.fn(),
  options: null as null | {
    onError: (error: Error) => void;
    onSessionEnd?: () => void;
    onFinalTranscript: (text: string) => void;
  },
}));

const feedbackRuntime = vi.hoisted(() => ({
  playStart: vi.fn(),
  playStop: vi.fn(),
  playSuccess: vi.fn(),
  playError: vi.fn(),
}));

const shortcutRuntime = vi.hoisted(() => ({
  toggleRecording: null as null | (() => void),
  cancelRecording: null as null | (() => void),
  toggleCleanup: vi.fn(),
  cancelCleanup: vi.fn(),
}));

vi.mock('../../src/hooks/useElevenLabsRealtime', () => ({
  useElevenLabsRealtime: (options: NonNullable<typeof realtimeRuntime.options>) => {
    realtimeRuntime.options = options;
    return {
      ...realtimeRuntime,
      isConnected: false,
      isListening: false,
      error: null,
    };
  },
}));

vi.mock('../../src/hooks/useVAD', () => ({
  useVAD: () => ({
    start: vi.fn(),
    stop: vi.fn(),
    pause: vi.fn(),
    isListening: false,
    isSpeaking: false,
    vadError: null,
  }),
}));

vi.mock('../../src/utils/audioFeedback', () => ({
  audioFeedback: feedbackRuntime,
}));

vi.mock('../../src/components/Settings', () => ({ default: () => null }));

describe('voice overlay real-time setup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realtimeRuntime.options = null;
    shortcutRuntime.toggleRecording = null;
    shortcutRuntime.cancelRecording = null;
    shortcutRuntime.toggleCleanup.mockReset();
    shortcutRuntime.cancelCleanup.mockReset();
    localStorage.setItem('audiobash-model', 'elevenlabs-scribe-realtime');
    localStorage.setItem('audiobash-recording-mode', 'manual');
    realtimeRuntime.start.mockRejectedValue(new Error('Real-time setup failed'));
    window.requestAnimationFrame = vi.fn(() => 1);
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null);
    window.electron.getApiKey = vi.fn(async (provider) =>
      provider === 'elevenlabs' ? 'configured-test-key' : '',
    );
    window.electron.onToggleRecording = vi.fn((handler) => {
      shortcutRuntime.toggleRecording = handler;
      return shortcutRuntime.toggleCleanup;
    });
    window.electron.onCancelRecording = vi.fn((handler) => {
      shortcutRuntime.cancelRecording = handler;
      return shortcutRuntime.cancelCleanup;
    });
    navigator.mediaDevices.getUserMedia = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([true, false])(
    'keeps voice recording only if a free pane exists (%s)',
    async (hasFreePane) => {
      localStorage.setItem('audiobash-model', 'parakeet-local');
      localStorage.setItem('audiobash-onboarding-complete', 'true');
      stubWorkingAudioContext();
      vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({
        getTracks: () => [{ stop: vi.fn() }],
      } as unknown as MediaStream);

      const sendToTerminal = vi.fn();
      const getTerminalContext = vi.fn(async (tabId: string) => ({
        cwd: `/work/${tabId}`,
        recentOutput: '',
        os: 'mac' as const,
        shell: '/bin/zsh',
        lastCommand: '',
        lastError: '',
      }));
      const onTerminalData = vi.fn((_handler: (tabId: string, data: string) => void) => vi.fn());
      const onSwitchTab = vi.fn((_handler: (index: number) => void) => vi.fn());
      const onClosePane = vi.fn((_handler: () => void) => vi.fn());
      const methods: Record<string, unknown> = {
        onTerminalData,
        onSwitchTab,
        onClosePane,
        sendToTerminal,
        getTerminalContext,
        createTerminal: async () => ({ success: true }),
        getTerminalShell: async (tabId: string) => ({ id: 'bash', label: `Shell ${tabId}` }),
      };
      vi.stubGlobal(
        'electron',
        new Proxy(methods, {
          get: (target, key: string) =>
            target[key] ?? (key.startsWith('on') ? () => () => {} : async () => undefined),
        }),
      );
      const transcribe = vi.spyOn(transcriptionService, 'transcribeAudio').mockResolvedValue({
        text: 'pwd',
        cost: '$0.00',
      });

      const { container } = render(
        <ConsoleErrorProvider>
          <ThemeProvider>
            <App />
          </ThemeProvider>
        </ConsoleErrorProvider>,
      );
      const splitButton = screen.getByRole('button', { name: 'Split vertical' });
      act(() => splitButton.focus());
      fireEvent.click(splitButton);
      const splitTerminal = await waitFor(() => {
        const terminal = container.querySelector('[data-terminal-input="tab-2"]');
        expect(terminal).toBeInTheDocument();
        return terminal;
      });
      const originalTerminal = container.querySelector<HTMLDivElement>(
        '[data-terminal-input="tab-1"]',
      );
      const switchTab = (index: number) => {
        const handler = onSwitchTab.mock.lastCall?.[0];
        expect(handler).toBeTypeOf('function');
        act(() => handler?.(index));
      };
      expect(originalTerminal).toHaveFocus();
      switchTab(1);
      fireEvent.blur(window);
      fireEvent.focus(window);
      if (document.activeElement) fireEvent.focusIn(document.activeElement);
      expect(splitTerminal).toHaveFocus();

      if (hasFreePane) {
        const originalTab = container.querySelector<HTMLButtonElement>(
          '[data-terminal-tab="tab-1"]',
        );
        expect(originalTab).toBeInTheDocument();
        act(() => originalTab?.focus());
        fireEvent.click(originalTab as HTMLElement);
        expect(originalTerminal).toHaveFocus();
        switchTab(1);
      }

      fireEvent.click(screen.getByText('Voice'));
      const agentButton = screen.getByRole('button', { name: 'Agent' });
      if (hasFreePane) {
        act(() => agentButton.focus());
        switchTab(0);
        expect(agentButton).toHaveFocus();
        act(() => agentButton.blur());
        switchTab(1);
        expect(splitTerminal).toHaveFocus();
      }
      fireEvent.click(agentButton);
      const overlay = within(container.querySelector('.voice-overlay') as HTMLElement);
      const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
      const reportVoiceMode = (tabId: string, active: boolean) => {
        act(() => {
          const message = active ? 'entering voice mode' : 'exiting voice mode';
          for (const [handler] of onTerminalData.mock.calls) handler(tabId, message);
        });
      };

      if (!hasFreePane) reportVoiceMode('tab-1', true);
      fireEvent.click(microphoneButton);
      expect(await overlay.findByText('Listening...')).toBeVisible();
      reportVoiceMode('tab-2', true);

      if (hasFreePane) {
        const agentResult = createDeferred<{ text: string; cost: string }>();
        transcribe.mockReturnValueOnce(agentResult.promise);
        expect(overlay.getByText('Listening...')).toBeVisible();
        expect(overlay.getByText('Sends to Tab 1 (Shell tab-1)')).toBeVisible();
        expect(microphoneButton).toBeEnabled();
        fireEvent.click(microphoneButton);
        expect(getTerminalContext).toHaveBeenCalledExactlyOnceWith('tab-1');
        reportVoiceMode('tab-2', false);
        expect(overlay.getByText('Sends to Tab 1 (Shell tab-1)')).toBeVisible();
        await act(async () => agentResult.resolve({ text: 'pwd', cost: '$0.00' }));
        expect(sendToTerminal).toHaveBeenCalledExactlyOnceWith('tab-1', 'pwd');

        const rawResult = createDeferred<{ text: string; cost: string }>();
        transcribe.mockReturnValueOnce(rawResult.promise);
        reportVoiceMode('tab-2', true);
        fireEvent.click(screen.getByRole('button', { name: 'Raw' }));
        fireEvent.click(microphoneButton);
        expect(await overlay.findByText('Listening...')).toBeVisible();
        fireEvent.click(microphoneButton);
        reportVoiceMode('tab-2', false);
        await act(async () => rawResult.resolve({ text: 'pwd', cost: '$0.00' }));
        expect(sendToTerminal).toHaveBeenCalledTimes(2);
        expect(sendToTerminal).toHaveBeenLastCalledWith('tab-1', 'pwd');

        const undeliveredResult = createDeferred<{ text: string; cost: string }>();
        transcribe.mockReturnValueOnce(undeliveredResult.promise);
        fireEvent.click(microphoneButton);
        expect(await overlay.findByText('Listening...')).toBeVisible();
        fireEvent.click(microphoneButton);
        reportVoiceMode('tab-2', true);
        await act(async () => undeliveredResult.resolve({ text: 'echo retained', cost: '$0.00' }));
        expect(sendToTerminal).toHaveBeenCalledTimes(2);
        expect(
          overlay.getByText('The destination is unavailable. Your text is in the voice panel.'),
        ).toBeVisible();
        expect(overlay.getByText('echo retained')).toBeVisible();

        const zoomButton = screen.getByRole('button', { name: 'Toggle pane zoom' });
        act(() => zoomButton.focus());
        fireEvent.click(zoomButton);
        expect(container.querySelector('[data-terminal-input="tab-2"]')).toHaveFocus();
        switchTab(0);
        expect(container.querySelector('[data-terminal-input="tab-1"]')).toHaveFocus();

        const singlePane = screen.getByRole('button', { name: 'Single pane' });
        act(() => singlePane.focus());
        fireEvent.click(singlePane);
        await waitFor(() =>
          expect(container.querySelector('[data-terminal-input="tab-1"]')).toHaveFocus(),
        );
        const visibleTerminal = container.querySelector('[data-terminal-input="tab-1"]');
        reportVoiceMode('tab-2', false);
        switchTab(1);
        expect(container.querySelector('[data-terminal-input="tab-2"]')).toHaveFocus();
        expect(overlay.getByText('Sends to Tab 2 (Shell tab-2)')).toBeVisible();
        fireEvent.click(microphoneButton);
        expect(await overlay.findByText('Listening...')).toBeVisible();
        fireEvent.click(microphoneButton);
        await waitFor(() => expect(sendToTerminal).toHaveBeenLastCalledWith('tab-2', 'pwd'));
        switchTab(0);
        expect(visibleTerminal).toHaveFocus();
        act(() => onClosePane.mock.lastCall?.[0]());
        expect(container.querySelector('[data-terminal-input="tab-2"]')).toHaveFocus();
      } else {
        expect(overlay.getByText('Recording cancelled')).toBeVisible();
        expect(microphoneButton).toBeDisabled();
        expect(transcribe).not.toHaveBeenCalled();
        expect(sendToTerminal).not.toHaveBeenCalled();
      }
    },
  );

  it('keeps the first stop target while a real-time transcript is pending', async () => {
    const onTranscript = vi.fn();
    const overlayProps = {
      isOpen: true,
      isRecording: true,
      setIsRecording: vi.fn(),
      onTranscript,
      transcript: '',
      onClose: vi.fn(),
      isPinned: true,
      setIsPinned: vi.fn(),
      mode: 'raw' as const,
      setMode: vi.fn(),
    };
    const { rerender } = render(<VoiceOverlay {...overlayProps} activeTabId="tab-1" />);
    expect(await screen.findByText('ElevenLabs Scribe v2')).toBeVisible();
    const toggle = shortcutRuntime.toggleRecording;
    expect(toggle).toBeTypeOf('function');
    act(() => toggle?.());
    rerender(<VoiceOverlay {...overlayProps} activeTabId="tab-2" />);
    act(() => toggle?.());
    act(() => realtimeRuntime.options?.onFinalTranscript('pwd'));

    expect(realtimeRuntime.stop).toHaveBeenCalledOnce();
    expect(onTranscript).toHaveBeenCalledExactlyOnceWith('pwd', 'raw', 'tab-1');
  });

  it('routes the next manual transcription to the active tab without reconnecting shortcuts', async () => {
    localStorage.setItem('audiobash-model', 'parakeet-local');
    stubWorkingAudioContext();
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({
      getTracks: () => [{ stop: vi.fn() }],
    } as unknown as MediaStream);
    const getTerminalContext = vi.fn(async (tabId: string) => ({
      cwd: `/work/${tabId}`,
      recentOutput: '',
      os: 'mac' as const,
      shell: '/bin/zsh',
      lastCommand: '',
      lastError: '',
    }));
    window.electron.getTerminalContext = getTerminalContext;
    vi.spyOn(transcriptionService, 'transcribeAudio').mockResolvedValue({
      text: 'pwd',
      cost: '$0.00',
    });
    const routeTranscript = vi.fn();

    function VoiceOverlayHarness({ activeTabId }: { activeTabId: string }) {
      const [isRecording, setIsRecording] = useState(false);
      useLayoutEffect(() => {
        if (!isRecording) return;
        // A shortcut can arrive after commit, before passive effects synchronize
        // the recording ref. Stop in that gap instead of waiting for the scheduler.
        expect(screen.getByText('Listening...')).toBeVisible();
        shortcutRuntime.toggleRecording?.();
      }, [isRecording]);
      const onTranscript = useCallback(
        (text: string) => routeTranscript(activeTabId, text),
        [activeTabId],
      );
      return (
        <VoiceOverlay
          isOpen
          isRecording={isRecording}
          setIsRecording={setIsRecording}
          onTranscript={onTranscript}
          transcript=""
          onClose={vi.fn()}
          isPinned
          setIsPinned={vi.fn()}
          activeTabId={activeTabId}
          mode="agent"
          setMode={vi.fn()}
        />
      );
    }

    const { rerender, unmount } = render(<VoiceOverlayHarness activeTabId="tab-1" />);
    await waitFor(() => expect(screen.getByText('Ready')).toBeVisible());

    const subscribedToggle = shortcutRuntime.toggleRecording;
    expect(subscribedToggle).toBeTypeOf('function');
    expect(window.electron.onToggleRecording).toHaveBeenCalledOnce();
    expect(window.electron.onCancelRecording).toHaveBeenCalledOnce();
    vi.mocked(window.electron.onToggleRecording).mockClear();
    vi.mocked(window.electron.onCancelRecording).mockClear();
    shortcutRuntime.toggleCleanup.mockClear();
    shortcutRuntime.cancelCleanup.mockClear();

    rerender(<VoiceOverlayHarness activeTabId="tab-2" />);
    act(() => subscribedToggle?.());

    await waitFor(() => {
      expect(getTerminalContext).toHaveBeenCalledTimes(1);
      expect(getTerminalContext).toHaveBeenCalledWith('tab-2');
      expect(routeTranscript).toHaveBeenCalledWith('tab-2', 'pwd');
    });
    expect(routeTranscript).not.toHaveBeenCalledWith('tab-1', expect.any(String));
    expect(window.electron.onToggleRecording).not.toHaveBeenCalled();
    expect(window.electron.onCancelRecording).not.toHaveBeenCalled();
    expect(shortcutRuntime.toggleCleanup).not.toHaveBeenCalled();
    expect(shortcutRuntime.cancelCleanup).not.toHaveBeenCalled();
    unmount();
    expect(shortcutRuntime.toggleCleanup).toHaveBeenCalledOnce();
    expect(shortcutRuntime.cancelCleanup).toHaveBeenCalledOnce();
  });

  it('does not enter recording state after real-time setup rejects', async () => {
    const setIsRecording = vi.fn();
    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={setIsRecording}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14');
    expect(microphoneButton).toBeInstanceOf(HTMLButtonElement);
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton as HTMLButtonElement);

    await waitFor(() =>
      expect(screen.getByText('Failed to start recording: Real-time setup failed')).toBeVisible(),
    );
    expect(realtimeRuntime.start).toHaveBeenCalledOnce();
    expect(setIsRecording).not.toHaveBeenCalledWith(true);
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(feedbackRuntime.playStart).not.toHaveBeenCalled();
    expect(feedbackRuntime.playError).toHaveBeenCalledOnce();
  });

  it('does not enter recording state when another start owns the real-time session', async () => {
    realtimeRuntime.start.mockResolvedValue(false);
    const setIsRecording = vi.fn();
    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={setIsRecording}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);

    await waitFor(() => expect(realtimeRuntime.start).toHaveBeenCalledOnce());
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(setIsRecording).not.toHaveBeenCalledWith(true);
    expect(feedbackRuntime.playStart).not.toHaveBeenCalled();
    expect(feedbackRuntime.playError).not.toHaveBeenCalled();
  });

  it('closes the visualization stream after an active real-time error', async () => {
    realtimeRuntime.start.mockResolvedValue(true);
    const stopTrack = vi.fn();
    const closeContext = vi.fn(async () => undefined);
    class MockAudioContext {
      close = closeContext;
      createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
      createAnalyser = vi.fn(() => ({ fftSize: 0 }));
    }
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream);

    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={vi.fn()}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());

    act(() => realtimeRuntime.options?.onError(new Error('Active server error')));

    await waitFor(() => expect(stopTrack).toHaveBeenCalledOnce());
    expect(closeContext).toHaveBeenCalledOnce();
    expect(feedbackRuntime.playError).toHaveBeenCalledOnce();
  });

  it('stops the microphone even when AudioContext close throws', async () => {
    realtimeRuntime.start.mockResolvedValue(true);
    const stopTrack = vi.fn();
    class ThrowingAudioContext {
      close = vi.fn(() => {
        throw new Error('AudioContext close failed');
      });
      createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
      createAnalyser = vi.fn(() => ({ fftSize: 0 }));
    }
    vi.stubGlobal('AudioContext', ThrowingAudioContext);
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream);

    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={vi.fn()}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());

    expect(() => {
      act(() => realtimeRuntime.options?.onError(new Error('Active server error')));
    }).not.toThrow();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it('cancels real-time capture when visualization setup fails', async () => {
    realtimeRuntime.start.mockResolvedValue(true);
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(
      new Error('Visualization microphone failed'),
    );
    const setIsRecording = vi.fn();
    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={setIsRecording}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);

    await waitFor(() =>
      expect(
        screen.getByText('Failed to start recording: Visualization microphone failed'),
      ).toBeVisible(),
    );
    expect(realtimeRuntime.cancel).toHaveBeenCalledOnce();
    expect(setIsRecording).not.toHaveBeenCalledWith(true);
    expect(feedbackRuntime.playStart).not.toHaveBeenCalled();
    expect(feedbackRuntime.playError).toHaveBeenCalledOnce();
  });

  it('closes the visualization stream when the overlay unmounts', async () => {
    realtimeRuntime.start.mockResolvedValue(true);
    const stopTrack = vi.fn();
    const closeContext = vi.fn(async () => undefined);
    class MockAudioContext {
      close = closeContext;
      createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
      createAnalyser = vi.fn(() => ({ fftSize: 0 }));
    }
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream);

    const { container, unmount } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={vi.fn()}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());

    unmount();

    expect(stopTrack).toHaveBeenCalledOnce();
    expect(closeContext).toHaveBeenCalledOnce();
  });

  it('stops a visualization stream that resolves after a server error', async () => {
    realtimeRuntime.start.mockResolvedValue(true);
    stubWorkingAudioContext();
    const streamGate = createDeferred<MediaStream>();
    const stopTrack = vi.fn();
    const setIsRecording = vi.fn();
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValue(streamGate.promise);

    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={setIsRecording}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());
    act(() => realtimeRuntime.options?.onError(new Error('Active server error')));

    await act(async () => {
      streamGate.resolve({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream);
      await streamGate.promise;
    });

    await waitFor(() => expect(stopTrack).toHaveBeenCalledOnce());
    expect(setIsRecording).not.toHaveBeenCalledWith(true);
    expect(feedbackRuntime.playStart).not.toHaveBeenCalled();
  });

  it('stops a late visualization stream after pending start cancellation', async () => {
    realtimeRuntime.start.mockResolvedValue(true);
    stubWorkingAudioContext();
    const streamGate = createDeferred<MediaStream>();
    const stopTrack = vi.fn();
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValue(streamGate.promise);

    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={vi.fn()}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());
    act(() => shortcutRuntime.cancelRecording?.());

    await act(async () => {
      streamGate.resolve({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream);
      await streamGate.promise;
    });

    await waitFor(() => expect(stopTrack).toHaveBeenCalledOnce());
    expect(realtimeRuntime.cancel).toHaveBeenCalledOnce();
    expect(feedbackRuntime.playStart).not.toHaveBeenCalled();
  });

  it('lets only one start own a pending real-time setup', async () => {
    const startGate = createDeferred<boolean>();
    realtimeRuntime.start.mockReturnValue(startGate.promise);
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({
      getTracks: () => [],
    } as unknown as MediaStream);

    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={vi.fn()}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);
    fireEvent.click(microphoneButton);

    expect(realtimeRuntime.start).toHaveBeenCalledOnce();
    await act(async () => {
      startGate.resolve(false);
      await startGate.promise;
    });
  });

  it('does not let a stale failed start clean the replacement stream', async () => {
    realtimeRuntime.start.mockResolvedValue(true);
    const firstStreamGate = createDeferred<MediaStream>();
    const replacementStop = vi.fn();
    const closeContexts: Array<ReturnType<typeof vi.fn>> = [];
    class MockAudioContext {
      close = vi.fn(async () => undefined);
      createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
      createAnalyser = vi.fn(() => ({ fftSize: 0 }));

      constructor() {
        closeContexts.push(this.close);
      }
    }
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.mocked(navigator.mediaDevices.getUserMedia)
      .mockReturnValueOnce(firstStreamGate.promise)
      .mockResolvedValueOnce({
        getTracks: () => [{ stop: replacementStop }],
      } as unknown as MediaStream);

    const { container } = render(
      <VoiceOverlay
        isOpen
        isRecording={false}
        setIsRecording={vi.fn()}
        onTranscript={vi.fn()}
        transcript=""
        onClose={vi.fn()}
        isPinned
        setIsPinned={vi.fn()}
        activeTabId="tab-1"
        mode="raw"
        setMode={vi.fn()}
      />,
    );

    const microphoneButton = container.querySelector('button.w-14') as HTMLButtonElement;
    await waitFor(() => expect(microphoneButton).not.toBeDisabled());
    fireEvent.click(microphoneButton);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());
    act(() => shortcutRuntime.cancelRecording?.());

    fireEvent.click(microphoneButton);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2));
    expect(closeContexts).toHaveLength(1);

    await act(async () => {
      firstStreamGate.reject(new Error('Stale microphone failure'));
      await firstStreamGate.promise.catch(() => undefined);
    });

    expect(replacementStop).not.toHaveBeenCalled();
    expect(closeContexts[0]).not.toHaveBeenCalled();
  });
});
