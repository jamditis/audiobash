import React, {
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { createPortal } from 'react-dom';
import PaneNodeComponent from './PaneNode';
import PaneToolbar from './PaneToolbar';
import Terminal from './Terminal';
import {
  PaneNode,
  PaneLeaf,
  PaneSplit,
  createLeaf,
  splitPane,
  closePane,
  flattenLeaves,
  applyPreset,
  findPane,
  type PresetName,
} from '../utils/paneTree';
import { usePaneActivity } from '../hooks/usePaneActivity';
import {
  loadPaneColors,
  savePaneColor,
  DEFAULT_PANE_COLOR,
  type PaneColorName,
} from '../utils/paneColors';

export interface PaneManagerHandle {
  splitHorizontal: () => void;
  splitVertical: () => void;
  closeCurrentPane: () => void;
  closePaneByTerminalId: (terminalId: string) => void;
  toggleZoom: () => void;
  cyclePreset: () => void;
  focusNext: () => void;
  focusPrev: () => void;
  focusByTerminalId: (terminalId: string) => void;
  resizeByDirection: (direction: string) => void;
}

interface PaneManagerProps {
  initialTerminalId: string;
  terminalIds: string[];
  isRecording: boolean;
  cliNotificationsEnabled: boolean;
  fontSize: number;
  onCreateTerminal: () => Promise<string | undefined>;
  onCloseTerminal: (tabId: string) => void;
  onFocusTerminal: (tabId: string) => void;
}

const PRESET_CYCLE: PresetName[] = [
  'single',
  'side-by-side',
  'stacked',
  'grid-2x2',
  'main-sidebar',
];

function TerminalSurface({
  slot,
  ...props
}: React.ComponentProps<typeof Terminal> & { slot?: HTMLDivElement }) {
  const [host] = useState(() => {
    const element = document.createElement('div');
    element.className = 'h-full w-full';
    return element;
  });

  useLayoutEffect(() => {
    slot?.appendChild(host);
    return () => host.remove();
  }, [host, slot]);

  // Keep the portal container stable when the pane tree moves or hides this terminal.
  return createPortal(<Terminal {...props} />, host);
}

const PaneManager = forwardRef<PaneManagerHandle, PaneManagerProps>(
  (
    {
      initialTerminalId,
      terminalIds,
      isRecording,
      cliNotificationsEnabled,
      fontSize,
      onCreateTerminal,
      onCloseTerminal,
      onFocusTerminal,
    },
    ref,
  ) => {
    const [paneRoot, setPaneRoot] = useState<PaneNode>(() => createLeaf(initialTerminalId));
    const [focusedPaneId, setFocusedPaneId] = useState<string | null>(null);
    const [isZoomed, setIsZoomed] = useState(false);
    const paneAreaRef = useRef<HTMLDivElement>(null);
    const [presetIndex, setPresetIndex] = useState(0);
    const [terminalSlots, setTerminalSlots] = useState(new Map<string, HTMLDivElement>());
    const activityStates = usePaneActivity();
    const [paneColors, setPaneColors] = useState<Map<string, PaneColorName>>(() =>
      loadPaneColors(),
    );

    const registerTerminalSlot = useCallback((terminalId: string, slot: HTMLDivElement | null) => {
      setTerminalSlots((current) => {
        if (slot === (current.get(terminalId) ?? null)) return current;
        const next = new Map(current);
        if (slot) next.set(terminalId, slot);
        else next.delete(terminalId);
        return next;
      });
    }, []);

    const focusTerminalInput = useCallback((terminalId: string) => {
      const activeElement = document.activeElement;
      if (
        activeElement !== document.body &&
        !activeElement?.closest('[data-terminal-input]') &&
        !activeElement?.matches('[data-terminal-tab], [data-pane-layout] > button')
      ) {
        return;
      }

      const inputs = paneAreaRef.current?.querySelectorAll<HTMLElement>('[data-terminal-input]');
      const input =
        inputs && Array.from(inputs).find((node) => node.dataset.terminalInput === terminalId);
      if (input && !input.contains(activeElement)) input.focus();
    }, []);

    const selectPane = useCallback(
      (pane: PaneLeaf) => {
        if (pane.id === focusedPaneId) focusTerminalInput(pane.terminalId);
        else setFocusedPaneId(pane.id);
      },
      [focusedPaneId, focusTerminalInput],
    );

    // Initialize focus to first pane
    useEffect(() => {
      const leaves = flattenLeaves(paneRoot);
      if (!focusedPaneId || !leaves.find((l) => l.id === focusedPaneId)) {
        setFocusedPaneId(leaves[0]?.id || null);
      }
    }, [paneRoot, focusedPaneId]);

    const handleSplit = useCallback(
      async (direction: 'horizontal' | 'vertical') => {
        if (!focusedPaneId) return;
        if (flattenLeaves(paneRoot).length >= 4) return;
        const newTabId = await onCreateTerminal();
        if (!newTabId) return;
        setPaneRoot((prev) => splitPane(prev, focusedPaneId, direction, newTabId));
      },
      [focusedPaneId, paneRoot, onCreateTerminal],
    );

    const closePaneByTerminalId = useCallback(
      (terminalId: string) => {
        const remaining = terminalIds.filter((id) => id !== terminalId);
        const leaf = flattenLeaves(paneRoot).find((pane) => pane.terminalId === terminalId);
        if (!leaf) return;

        const newRoot = closePane(paneRoot, leaf.id);
        if (newRoot) setPaneRoot(newRoot);
        else if (remaining.length) setPaneRoot(createLeaf(remaining[0]));
        if (focusedPaneId === leaf.id) setIsZoomed(false);
      },
      [paneRoot, focusedPaneId, terminalIds],
    );

    const closeCurrentPane = useCallback(() => {
      const leaf = flattenLeaves(paneRoot).find((pane) => pane.id === focusedPaneId);
      if (!leaf) return;
      closePaneByTerminalId(leaf.terminalId);
      onCloseTerminal(leaf.terminalId);
    }, [paneRoot, focusedPaneId, closePaneByTerminalId, onCloseTerminal]);

    const handleResize = useCallback((splitId: string, delta: number, containerSize: number) => {
      setPaneRoot((prev) => {
        function walk(node: PaneNode): PaneNode {
          if (node.type !== 'split') return node;
          if (node.id === splitId) {
            const deltaRatio = delta / containerSize;
            const newRatio = Math.max(0.1, Math.min(0.9, node.ratio + deltaRatio));
            return { ...node, ratio: newRatio };
          }
          return { ...node, children: [walk(node.children[0]), walk(node.children[1])] };
        }
        return walk(prev);
      });
    }, []);

    const handleEqualize = useCallback((splitId: string) => {
      setPaneRoot((prev) => {
        function walk(node: PaneNode): PaneNode {
          if (node.type !== 'split') return node;
          if (node.id === splitId) return { ...node, ratio: 0.5 };
          return { ...node, children: [walk(node.children[0]), walk(node.children[1])] };
        }
        return walk(prev);
      });
    }, []);

    const handlePreset = useCallback(
      async (preset: PresetName) => {
        const neededCount = preset === 'single' ? 1 : preset === 'grid-2x2' ? 4 : 2;
        const layoutIds = terminalIds.slice(0, neededCount);

        // Reuse from pool first — only create new terminals if pool is too small.
        // This preserves custom tab names and terminal content across preset switches.
        while (layoutIds.length < neededCount) {
          const newTabId = await onCreateTerminal();
          if (!newTabId) return;
          layoutIds.push(newTabId);
        }

        setPaneRoot(applyPreset(preset, layoutIds));
        setIsZoomed(false);
      },
      [onCreateTerminal, terminalIds],
    );

    const toggleZoom = useCallback(() => {
      setIsZoomed((prev) => !prev);
    }, []);

    const focusRelative = useCallback(
      (offset: 1 | -1) => {
        const leaves = flattenLeaves(paneRoot);
        const index = Math.max(
          0,
          leaves.findIndex((pane) => pane.id === focusedPaneId),
        );
        selectPane(leaves[(index + offset + leaves.length) % leaves.length]);
      },
      [paneRoot, focusedPaneId, selectPane],
    );

    const cyclePreset = useCallback(async () => {
      const next = (presetIndex + 1) % PRESET_CYCLE.length;
      setPresetIndex(next);
      await handlePreset(PRESET_CYCLE[next]);
    }, [presetIndex, handlePreset]);

    const resizeByDirection = useCallback(
      (direction: string) => {
        if (!focusedPaneId) return;
        setPaneRoot((prev) => {
          function findParentSplit(node: PaneNode, targetId: string): PaneSplit | null {
            if (node.type !== 'split') return null;
            if (findPane(node.children[0], targetId) || findPane(node.children[1], targetId)) {
              if (node.children[0].type === 'split') {
                const deeper = findParentSplit(node.children[0], targetId);
                if (deeper) return deeper;
              }
              if (node.children[1].type === 'split') {
                const deeper = findParentSplit(node.children[1], targetId);
                if (deeper) return deeper;
              }
              return node;
            }
            return null;
          }

          const parent = findParentSplit(prev, focusedPaneId);
          if (!parent) return prev;

          const step = 0.05;
          let delta = 0;

          const isInFirst = !!findPane(parent.children[0], focusedPaneId);

          if (parent.direction === 'horizontal') {
            if (direction === 'up') delta = isInFirst ? -step : -step;
            else if (direction === 'down') delta = isInFirst ? step : step;
          } else {
            if (direction === 'left') delta = isInFirst ? -step : -step;
            else if (direction === 'right') delta = isInFirst ? step : step;
          }

          if (delta === 0) return prev;

          function walk(node: PaneNode): PaneNode {
            if (node.type !== 'split') return node;
            if (node.id === parent!.id) {
              const newRatio = Math.max(0.1, Math.min(0.9, node.ratio + delta));
              return { ...node, ratio: newRatio };
            }
            return { ...node, children: [walk(node.children[0]), walk(node.children[1])] };
          }
          return walk(prev);
        });
      },
      [focusedPaneId],
    );

    const handleColorChange = useCallback(
      (colorName: PaneColorName) => {
        if (!focusedPaneId) return;
        const leaves = flattenLeaves(paneRoot);
        const leaf = leaves.find((l) => l.id === focusedPaneId);
        if (!leaf) return;
        savePaneColor(leaf.terminalId, colorName);
        setPaneColors((prev) => {
          const next = new Map(prev);
          next.set(leaf.terminalId, colorName);
          return next;
        });
      },
      [focusedPaneId, paneRoot],
    );

    // Expose imperative handle for keyboard shortcuts
    useImperativeHandle(
      ref,
      () => ({
        splitHorizontal: () => handleSplit('horizontal'),
        splitVertical: () => handleSplit('vertical'),
        closeCurrentPane,
        closePaneByTerminalId,
        toggleZoom,
        cyclePreset,
        focusNext: () => focusRelative(1),
        focusPrev: () => focusRelative(-1),
        focusByTerminalId: (terminalId) => {
          const leaves = flattenLeaves(paneRoot);
          const leaf = leaves.find((pane) => pane.terminalId === terminalId);
          if (leaf) {
            selectPane(leaf);
            return;
          }

          const selected = leaves.find((pane) => pane.id === focusedPaneId) ?? leaves[0];
          function showTerminal(node: PaneNode): PaneNode {
            if (node.type === 'leaf') {
              return node.id === selected.id ? { ...node, terminalId } : node;
            }
            return {
              ...node,
              children: [showTerminal(node.children[0]), showTerminal(node.children[1])],
            };
          }
          setPaneRoot((current) => showTerminal(current));
        },
        resizeByDirection,
      }),
      [
        handleSplit,
        closeCurrentPane,
        closePaneByTerminalId,
        toggleZoom,
        cyclePreset,
        focusRelative,
        focusedPaneId,
        selectPane,
        paneRoot,
        resizeByDirection,
      ],
    );

    const focusedLeaf = focusedPaneId
      ? flattenLeaves(paneRoot).find((l) => l.id === focusedPaneId)
      : null;
    const focusedTerminalId = focusedLeaf?.terminalId;
    const renderNode = isZoomed && focusedLeaf ? focusedLeaf : paneRoot;
    useLayoutEffect(() => {
      if (focusedTerminalId) focusTerminalInput(focusedTerminalId);
    }, [focusTerminalInput, focusedTerminalId, paneRoot, isZoomed, terminalSlots]);

    useEffect(() => {
      if (focusedTerminalId) onFocusTerminal(focusedTerminalId);
    }, [focusedTerminalId, onFocusTerminal]);

    const currentColor: PaneColorName = focusedLeaf
      ? (paneColors.get(focusedLeaf.terminalId) ?? DEFAULT_PANE_COLOR)
      : DEFAULT_PANE_COLOR;

    return (
      <div className="h-full w-full flex flex-col">
        <PaneToolbar
          paneCount={flattenLeaves(paneRoot).length}
          isZoomed={isZoomed}
          currentColor={currentColor}
          onSplitH={() => handleSplit('horizontal')}
          onSplitV={() => handleSplit('vertical')}
          onPreset={handlePreset}
          onToggleZoom={toggleZoom}
          onColorChange={handleColorChange}
        />
        <div ref={paneAreaRef} className="flex-1 relative overflow-hidden">
          {isZoomed && (
            <div className="absolute top-1 right-2 z-50 text-xs text-acid font-bold bg-void/80 px-2 py-0.5 border border-acid/30">
              ZOOMED
            </div>
          )}
          <PaneNodeComponent
            node={renderNode}
            activityStates={activityStates}
            paneColors={paneColors}
            onFocus={setFocusedPaneId}
            onTerminalSlot={registerTerminalSlot}
            onResize={handleResize}
            onEqualize={handleEqualize}
          />
        </div>
        {terminalIds.map((terminalId) => (
          <TerminalSurface
            key={terminalId}
            slot={terminalSlots.get(terminalId)}
            tabId={terminalId}
            isActive={terminalSlots.has(terminalId)}
            isFocused={terminalId === focusedTerminalId}
            isRecording={isRecording && terminalId === focusedTerminalId}
            cliNotificationsEnabled={cliNotificationsEnabled}
            fontSize={fontSize}
            onFocus={() => {
              const leaf = flattenLeaves(paneRoot).find((pane) => pane.terminalId === terminalId);
              if (leaf) selectPane(leaf);
            }}
          />
        ))}
      </div>
    );
  },
);

PaneManager.displayName = 'PaneManager';

export default PaneManager;
