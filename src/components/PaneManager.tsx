import React, {
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  forwardRef,
  useImperativeHandle,
} from 'react';
import PaneNodeComponent from './PaneNode';
import PaneToolbar from './PaneToolbar';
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
  isRecording: boolean;
  cliNotificationsEnabled: boolean;
  fontSize: number;
  onCreateTerminal: () => Promise<string>;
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

const PaneManager = forwardRef<PaneManagerHandle, PaneManagerProps>(
  (
    {
      initialTerminalId,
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
    const activityStates = usePaneActivity();
    const [paneColors, setPaneColors] = useState<Map<string, PaneColorName>>(() =>
      loadPaneColors(),
    );

    // Pool of all terminal IDs managed by panes — superset of current pane leaves.
    // Preset switching draws from this pool instead of creating/destroying terminals,
    // which preserves custom tab names and terminal content.
    const terminalPoolRef = useRef<string[]>([initialTerminalId]);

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
        terminalPoolRef.current.push(newTabId);
        setPaneRoot((prev) => splitPane(prev, focusedPaneId, direction, newTabId));
      },
      [focusedPaneId, paneRoot, onCreateTerminal],
    );

    const closePaneByTerminalId = useCallback(
      (terminalId: string) => {
        const remaining = terminalPoolRef.current.filter((id) => id !== terminalId);
        terminalPoolRef.current = remaining;
        const leaf = flattenLeaves(paneRoot).find((pane) => pane.terminalId === terminalId);
        if (!leaf) return;

        const newRoot = closePane(paneRoot, leaf.id);
        if (newRoot) setPaneRoot(newRoot);
        else if (remaining.length) setPaneRoot(createLeaf(remaining[0]));
        if (focusedPaneId === leaf.id) setIsZoomed(false);
      },
      [paneRoot, focusedPaneId],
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
        const pool = terminalPoolRef.current;

        // Reuse from pool first — only create new terminals if pool is too small.
        // This preserves custom tab names and terminal content across preset switches.
        while (pool.length < neededCount) {
          const newTabId = await onCreateTerminal();
          pool.push(newTabId);
        }

        // Use first N from pool for the layout
        const layoutIds = pool.slice(0, neededCount);

        setPaneRoot(applyPreset(preset, layoutIds));
        setIsZoomed(false);
      },
      [onCreateTerminal],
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
          } else {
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
            if (!terminalPoolRef.current.includes(terminalId))
              terminalPoolRef.current.push(terminalId);
            setPaneRoot((current) => showTerminal(current));
          }
        },
        resizeByDirection,
      }),
      [
        handleSplit,
        closeCurrentPane,
        closePaneByTerminalId,
        focusedPaneId,
        toggleZoom,
        cyclePreset,
        focusRelative,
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
    }, [focusTerminalInput, focusedTerminalId, paneRoot, isZoomed]);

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
            focusedId={focusedPaneId}
            zoomedId={isZoomed ? focusedPaneId : null}
            isRecording={isRecording}
            cliNotificationsEnabled={cliNotificationsEnabled}
            fontSize={fontSize}
            activityStates={activityStates}
            paneColors={paneColors}
            onFocus={setFocusedPaneId}
            onResize={handleResize}
            onEqualize={handleEqualize}
          />
        </div>
      </div>
    );
  },
);

PaneManager.displayName = 'PaneManager';

export default PaneManager;
