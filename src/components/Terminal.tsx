import React, { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { useTheme, themeToXtermTheme } from '../themes';
import {
  playNotificationSound,
  checkForCliInputPrompt,
  resetOutputBuffer,
} from '../utils/notificationSound';
import { terminalLog as log } from '../utils/logger';
import '@xterm/xterm/css/xterm.css';

interface TerminalProps {
  tabId: string;
  isActive: boolean;
  isVisible?: boolean; // For split view - show terminal
  isFocused?: boolean; // For voice commands target
  isRecording?: boolean; // Use the recording color on the focused pane ring
  onFocus?: () => void; // Click callback for split view
  cliNotificationsEnabled?: boolean; // Play sound when CLI requests input
  fontSize?: number; // Terminal font size (controlled by Ctrl+/-/0)
}

const Terminal: React.FC<TerminalProps> = ({
  tabId,
  isActive,
  isVisible,
  isFocused = false,
  isRecording = false,
  onFocus,
  cliNotificationsEnabled = true,
  fontSize = 14,
}) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const cliNotificationsRef = useRef(cliNotificationsEnabled);
  const { theme } = useTheme();
  const latestThemeRef = useRef(theme);
  const latestFontSizeRef = useRef(fontSize);
  const [scanlines, setScanlines] = useState(() => {
    return localStorage.getItem('audiobash-scanlines') === 'true';
  });
  const shouldShow = isVisible ?? isActive;

  const focusTerminal = () => {
    const container = terminalRef.current;
    if (!container) return;
    const activeElement = document.activeElement;
    if (activeElement !== container && container.contains(activeElement)) return;

    // On macOS, focus the container first and give xterm the next frame.
    container.focus();
    requestAnimationFrame(() => {
      if (document.activeElement === container) xtermRef.current?.focus();
    });
  };

  const focusSelectedTerminal = useEffectEvent(() => {
    const activeElement = document.activeElement;
    // Let controls outside the terminal and tab bar keep their keyboard focus.
    if (
      isFocused &&
      shouldShow &&
      (activeElement === document.body ||
        activeElement?.closest('[data-terminal-input]') ||
        activeElement?.matches('[data-terminal-tab]'))
    ) {
      focusTerminal();
    }
  });

  useEffect(() => {
    focusSelectedTerminal();
  }, [isFocused, shouldShow]);

  useLayoutEffect(() => {
    latestThemeRef.current = theme;
    latestFontSizeRef.current = fontSize;
  }, [theme, fontSize]);

  // Keep ref in sync with prop
  useEffect(() => {
    cliNotificationsRef.current = cliNotificationsEnabled;
  }, [cliNotificationsEnabled]);

  // Initialize terminal
  useEffect(() => {
    if (!terminalRef.current || xtermRef.current) return;

    const container = terminalRef.current;
    let xterm: XTerm | null = null;
    let fitAddon: FitAddon | null = null;
    let dataCleanup: (() => void) | undefined;
    let resizeHandler: (() => void) | null = null;
    let disposed = false;

    // Wait for container to have dimensions before initializing xterm
    const initTerminal = () => {
      if (disposed) return;

      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        // Container not ready, retry
        log.debug('Container not ready, retrying initialization', { tabId });
        requestAnimationFrame(initTerminal);
        return;
      }

      log.info('Initializing terminal', { tabId, width: rect.width, height: rect.height });

      try {
        // Create xterm instance with theme
        xterm = new XTerm({
          theme: themeToXtermTheme(latestThemeRef.current),
          fontFamily: '"JetBrains Mono", "Berkeley Mono", Consolas, monospace',
          fontSize: latestFontSizeRef.current,
          lineHeight: 1.2,
          cursorBlink: true,
          cursorStyle: 'block',
          scrollback: 10000,
          allowProposedApi: true,
        });

        fitAddon = new FitAddon();
        xterm.loadAddon(fitAddon);

        xterm.open(container);

        xtermRef.current = xterm;
        fitAddonRef.current = fitAddon;

        log.debug('Terminal xterm instance created', { tabId });

        // Handle resize
        resizeHandler = () => {
          if (!fitAddon || !xterm) return;
          try {
            fitAddon.fit();
            window.electron?.resizeTerminal(tabId, xterm.cols, xterm.rows);
          } catch (err) {
            log.warn('Terminal resize error', { tabId }, err);
          }
        };
        window.addEventListener('resize', resizeHandler);

        // Handle user input - send to PTY
        xterm.onData((data) => {
          window.electron?.writeToTerminal(tabId, data);
        });

        // Enable copy on selection
        xterm.onSelectionChange(() => {
          const selection = xterm?.getSelection();
          if (selection) {
            navigator.clipboard.writeText(selection).catch((err) => {
              log.warn('Clipboard write failed', { tabId }, err);
            });
          }
        });

        // Listen for PTY output (filtered by tabId)
        dataCleanup = window.electron?.onTerminalData((incomingTabId: string, data: string) => {
          if (incomingTabId === tabId && xterm) {
            xterm.write(data);

            // Check for CLI input prompts and play notification
            if (cliNotificationsRef.current && checkForCliInputPrompt(data, tabId)) {
              playNotificationSound();
            }
          }
        });

        // Fit after a brief delay to ensure rendering is complete
        setTimeout(() => {
          if (!fitAddon || !xterm || disposed) return;
          try {
            fitAddon.fit();
            window.electron?.resizeTerminal(tabId, xterm.cols, xterm.rows);
            focusSelectedTerminal();
            log.info('Terminal initialized successfully', {
              tabId,
              cols: xterm.cols,
              rows: xterm.rows,
            });

            // Signal main process that xterm is mounted and listening.
            // This flushes any buffered PTY output and starts live forwarding.
            window.electron?.signalTerminalReady(tabId);
          } catch (err) {
            log.error('Terminal initial fit failed', err, { tabId });
          }
        }, 100);
      } catch (err) {
        log.error('Terminal initialization failed', err, { tabId });
      }
    };

    // Start initialization
    requestAnimationFrame(initTerminal);

    return () => {
      disposed = true;
      log.debug('Cleaning up terminal', { tabId });
      if (resizeHandler) {
        window.removeEventListener('resize', resizeHandler);
      }
      dataCleanup?.();
      resetOutputBuffer(tabId); // Clear CLI prompt detection buffer
      if (xterm) {
        xterm.dispose();
      }
      xtermRef.current = null;
      fitAddonRef.current = null;
      log.debug('Terminal cleanup complete', { tabId });
    };
  }, [tabId]);

  // Re-fit when tab becomes active
  useEffect(() => {
    if (isActive && fitAddonRef.current && xtermRef.current) {
      setTimeout(() => {
        try {
          fitAddonRef.current?.fit();
          if (xtermRef.current) {
            window.electron?.resizeTerminal(tabId, xtermRef.current.cols, xtermRef.current.rows);
          }
        } catch {
          // Ignore fit errors
        }
      }, 50);
    }
  }, [isActive, tabId]);

  // Update terminal theme when theme changes
  useEffect(() => {
    if (xtermRef.current) {
      xtermRef.current.options.theme = themeToXtermTheme(theme);
    }
  }, [theme]);

  // Listen for scanlines setting changes
  useEffect(() => {
    const handleStorage = () => {
      setScanlines(localStorage.getItem('audiobash-scanlines') === 'true');
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Update terminal font size when fontSize prop changes
  useEffect(() => {
    if (xtermRef.current && fontSize) {
      xtermRef.current.options.fontSize = fontSize;
      try {
        fitAddonRef.current?.fit();
        if (xtermRef.current) {
          window.electron?.resizeTerminal(tabId, xtermRef.current.cols, xtermRef.current.rows);
        }
      } catch {
        // ignore fit errors during font size change
      }
    }
  }, [fontSize, tabId]);

  // ResizeObserver for split view pane resizing
  useEffect(() => {
    if (!terminalRef.current) return;

    let resizeTimeout: NodeJS.Timeout | null = null;
    const resizeObserver = new ResizeObserver(() => {
      // Debounce resize events to prevent excessive calls
      if (resizeTimeout) clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        if (fitAddonRef.current && xtermRef.current) {
          try {
            const container = terminalRef.current;
            if (!container) return;
            const rect = container.getBoundingClientRect();
            // Only fit if container has valid dimensions
            if (rect.width > 50 && rect.height > 50) {
              fitAddonRef.current.fit();
              window.electron?.resizeTerminal(tabId, xtermRef.current.cols, xtermRef.current.rows);
            }
          } catch (err) {
            log.warn('Terminal fit failed during resize', { tabId }, err);
          }
        }
      }, 150); // Increased debounce for stability
    });

    resizeObserver.observe(terminalRef.current);
    return () => {
      if (resizeTimeout) clearTimeout(resizeTimeout);
      resizeObserver.disconnect();
    };
  }, [tabId]);

  // Focus terminal when clicked (also notify parent in split view)
  const handleClick = () => {
    focusTerminal();
    onFocus?.();
  };

  return (
    <div
      className={`h-full w-full bg-void relative ${
        isFocused ? `ring-1 ${isRecording ? 'ring-accent' : 'ring-acid/60'}` : ''
      }`}
      style={{ display: shouldShow ? 'block' : 'none' }}
      onClick={handleClick}
    >
      <div ref={terminalRef} className="h-full w-full" tabIndex={0} data-terminal-input={tabId} />
      {/* Subtle CRT scanline effect overlay (toggleable) */}
      {scanlines && (
        <div
          className="absolute inset-0 pointer-events-none crt-effect"
          style={{ opacity: 0.15 }}
        />
      )}
    </div>
  );
};

export default Terminal;
