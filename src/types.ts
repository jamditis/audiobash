// TypeScript type declarations

export type ApiProvider = 'gemini' | 'openai' | 'anthropic' | 'elevenlabs';

export type ActivityState = 'active' | 'fading' | 'dim' | 'inactive' | 'done' | 'error';

export interface Shortcuts {
  toggleRecording: string;
  cancelRecording: string;
  toggleWindow: string;
  toggleMode: string;
  clearTerminal: string;
  cycleLayout: string;
  focusNextTerminal: string;
  focusPrevTerminal: string;
  bookmarkDirectory: string;
  resendLast: string;
  switchTab1: string;
  switchTab2: string;
  switchTab3: string;
  switchTab4: string;
  togglePreview: string;
  captureScreenshot: string;
  splitHorizontal: string;
  splitVertical: string;
  closePane: string;
  zoomPane: string;
}

export interface TerminalTab {
  id: string;
  title: string;
  /** Name of the shell that runs, when it is not the system shell */
  shell?: string;
  isActive: boolean;
}

export interface CreateTerminalResult {
  success: boolean;
  pid?: number;
  tabId: string;
}

export interface TerminalShell {
  id: string;
  label: string;
  /** Name of the selected shell when it is not installed and this one started instead */
  missing: string | null;
}

export interface ShellSettings {
  shells: { id: string; label: string; installed: boolean }[];
  selected: string;
}

export interface CloseTerminalResult {
  success: boolean;
  tabId: string;
}

export interface TerminalCountResult {
  count: number;
  max: number;
}

export interface TerminalContextResult {
  cwd: string;
  recentOutput: string;
  os: 'windows' | 'linux' | 'mac';
  shell: string;
  lastCommand: string;
  lastError: string;
}

export interface DirectoriesResult {
  recent: string[];
  favorites: string[];
}

export interface BrowseDirectoryResult {
  success: boolean;
  path?: string;
}

export interface ShortcutValidationResult {
  valid: boolean;
  error?: string;
}

export interface SetShortcutsResult {
  success: boolean;
  error?: string;
}

export interface PaneSession {
  name: string;
  tree: string; // serialized PaneNode JSON
  timestamp: number;
}

// Cloud transcription IPC request/response shapes
export interface TranscribeIpcRequest {
  requestId: string;
  audioBase64: string;
  prompt?: string;
  modelId?: string;
}

export interface TranscribeIpcResult {
  success: boolean;
  text?: string;
  error?: string;
  errorCode?: string;
}

export interface ElectronAPI {
  // Window controls
  minimize: () => void;
  maximize: () => void;
  close: () => void;

  // Terminal tab management
  createTerminal: (tabId: string) => Promise<CreateTerminalResult>;
  closeTerminal: (tabId: string) => Promise<CloseTerminalResult>;
  getTerminalShell: (tabId: string) => Promise<TerminalShell | null>;
  getShellSettings: () => Promise<ShellSettings>;
  setShell: (id: string) => Promise<{ success: boolean }>;
  getTerminalCount: () => Promise<TerminalCountResult>;

  // Terminal I/O (with tabId)
  writeToTerminal: (tabId: string, data: string) => void;
  resizeTerminal: (tabId: string, cols: number, rows: number) => void;
  sendToTerminal: (tabId: string, text: string) => void;
  insertToTerminal: (tabId: string, text: string) => void;
  getTerminalContext: (tabId: string) => Promise<TerminalContextResult>;
  getTerminalBuffer: (tabId: string) => Promise<string>;
  signalTerminalReady: (tabId: string) => Promise<{ success: boolean }>;
  onTerminalData: (callback: (tabId: string, data: string) => void) => () => void;
  onTerminalClosed: (
    callback: (tabId: string, exitCode: number, signal: number) => void,
  ) => () => void;

  // Voice recording toggle
  onToggleRecording: (callback: () => void) => () => void;
  onCancelRecording: (callback: () => void) => () => void;

  // Quick actions
  onToggleMode: (callback: () => void) => () => void;
  onClearTerminal: (callback: () => void) => () => void;
  onCycleLayout: (callback: () => void) => () => void;
  onFocusNextTerminal: (callback: () => void) => () => void;
  onFocusPrevTerminal: (callback: () => void) => () => void;
  onBookmarkDirectory: (callback: () => void) => () => void;
  onResendLast: (callback: () => void) => () => void;
  onSwitchTab: (callback: (index: number) => void) => () => void;

  // Keyboard shortcuts
  getShortcuts: () => Promise<Shortcuts>;
  setShortcuts: (shortcuts: Partial<Shortcuts>) => Promise<SetShortcutsResult>;
  validateShortcut: (shortcut: string) => Promise<ShortcutValidationResult>;

  // API key management
  getApiKey: (provider?: ApiProvider) => Promise<string>;
  setApiKey: (key: string, provider?: ApiProvider) => Promise<boolean>;

  // Cloud transcription (runs in main process so API keys never reach a browser SDK client)
  transcribeWithGemini: (data: TranscribeIpcRequest) => Promise<TranscribeIpcResult>;
  transcribeWithOpenAI: (data: TranscribeIpcRequest) => Promise<TranscribeIpcResult>;
  transcribeWithAnthropic: (data: TranscribeIpcRequest) => Promise<TranscribeIpcResult>;
  transcribeWithElevenLabs: (data: TranscribeIpcRequest) => Promise<TranscribeIpcResult>;
  cancelTranscription: (
    requestId: string,
  ) => Promise<{ cancelled: boolean; queued: boolean; error?: string }>;

  // Directory management
  getDirectories: () => Promise<DirectoriesResult>;
  addFavoriteDirectory: (dir: string) => Promise<{ success: boolean; error?: string }>;
  removeFavoriteDirectory: (dir: string) => Promise<{ success: boolean }>;
  cdToDirectory: (tabId: string, dir: string) => Promise<{ success: boolean; error?: string }>;
  browseDirectory: () => Promise<BrowseDirectoryResult>;

  // Preview pane
  capturePreview: (url: string, cwd: string) => Promise<ScreenshotResult>;
  watchFile: (filepath: string) => Promise<FileWatchResult>;
  unwatchFile: (watcherId: string) => Promise<{ success: boolean }>;
  validateFilePath: (filepath: string) => Promise<ValidatePathResult>;
  onFileChanged: (callback: (filepath: string) => void) => () => void;
  onTogglePreview: (callback: () => void) => () => void;
  onCaptureScreenshot: (callback: () => void) => () => void;

  // Whisper local transcription
  whisperTranscribe: (request: WhisperTranscribeRequest) => Promise<WhisperTranscribeResult>;
  whisperCancel: (
    requestId: string,
  ) => Promise<{ cancelled: boolean; queued: boolean; error?: string }>;
  whisperSetModel: (modelName: string) => Promise<WhisperSetModelResult>;
  whisperGetModels: () => Promise<WhisperGetModelsResult>;
  whisperDownloadModel: (modelName: string) => Promise<{ success: boolean; error?: string }>;
  whisperIsModelDownloaded: (
    modelName: string,
  ) => Promise<{ success: boolean; downloaded: boolean }>;
  whisperInstall: () => Promise<{ success: boolean; error?: string }>;
  whisperGetStatus: () => Promise<{
    success: boolean;
    whisperInstalled: boolean;
    modelsDir: string;
  }>;
  whisperFullSetup: (modelName: string) => Promise<{ success: boolean; error?: string }>;
  whisperDeleteModel: (modelName: string) => Promise<{ success: boolean; error?: string }>;

  // Font zoom
  onZoomIn: (callback: () => void) => () => void;
  onZoomOut: (callback: () => void) => () => void;
  onZoomReset: (callback: () => void) => () => void;

  // Pane management
  onSplitHorizontal: (callback: () => void) => () => void;
  onSplitVertical: (callback: () => void) => () => void;
  onClosePane: (callback: () => void) => () => void;
  onZoomPane: (callback: () => void) => () => void;
  onResizePane: (callback: (direction: string) => void) => () => void;

  // Pane sessions
  savePaneSession: (name: string, tree: string) => Promise<{ success: boolean }>;
  loadPaneSession: (name: string) => Promise<{ success: boolean; tree?: string }>;
  listPaneSessions: () => Promise<{ sessions: PaneSession[] }>;
  deletePaneSession: (name: string) => Promise<{ success: boolean }>;
}

declare global {
  interface Window {
    electron: ElectronAPI;
  }
}

export interface TranscriptionResult {
  text: string;
  confidence?: number;
  duration?: number;
}

export interface AudioConfig {
  model: 'gemini' | 'parakeet';
  apiKey?: string;
}

// Preview Pane types
export type PreviewPosition = 'right' | 'bottom' | 'pane';
export type PreviewContentType = 'html' | 'localhost' | 'image' | 'markdown' | 'unknown';

export interface PreviewState {
  isVisible: boolean;
  url: string;
  position: PreviewPosition;
  autoRefresh: boolean;
}

export interface ScreenshotResult {
  success: boolean;
  path?: string;
  filename?: string;
  error?: string;
}

export interface FileWatchResult {
  success: boolean;
  watcherId?: string;
  error?: string;
}

export interface ValidatePathResult {
  valid: boolean;
  absolutePath?: string;
  error?: string;
}

// Whisper local transcription types
export interface WhisperTranscribeResult {
  text: string;
  error?: string;
  errorCode?: string;
}

export interface WhisperTranscribeRequest {
  requestId: string;
  modelName: string;
  audioBase64: string;
}

export interface WhisperSetModelResult {
  success: boolean;
  model?: string;
  error?: string;
}

export interface WhisperModelInfo {
  id: string;
  size: string;
  speed: string;
  accuracy: string;
  description: string;
  downloaded: boolean;
}

export interface WhisperGetModelsResult {
  success: boolean;
  models?: WhisperModelInfo[];
  currentModel?: string;
  error?: string;
}
