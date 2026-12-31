import React, { useRef, useEffect, useLayoutEffect, useState, useCallback, useMemo } from 'react';
import {
  transcriptionService,
  ModelId,
  MODELS,
  readStoredModelId,
  TranscriptionError,
} from '../services/transcriptionService';
import { audioFeedback } from '../utils/audioFeedback';
import { useVAD } from '../hooks/useVAD';
import { useElevenLabsRealtime } from '../hooks/useElevenLabsRealtime';
import { useTranscriptionCancellation } from '../hooks/useTranscriptionCancellation';
import { float32ToWebmBlob } from '../utils/audioConversion';
import { voiceLog as log } from '../utils/logger';

interface VoiceOverlayProps {
  isOpen: boolean;
  isRecording: boolean;
  setIsRecording: (recording: boolean) => void;
  onTranscript: (text: string, mode: 'agent' | 'raw', targetTabId?: string) => string | void;
  transcript: string;
  onClose: () => void;
  isPinned: boolean;
  setIsPinned: (pinned: boolean) => void;
  activeTabId?: string;
  mode: 'agent' | 'raw';
  setMode: (mode: 'agent' | 'raw') => void;
  ccVoiceActive?: boolean;
  handoffPaneLabel?: string;
  autoSend?: boolean;
}

const MicIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-6 h-6"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
    />
  </svg>
);

const PinIcon = ({ filled }: { filled: boolean }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill={filled ? 'currentColor' : 'none'}
    viewBox="0 0 24 24"
    strokeWidth={1.5}
    stroke="currentColor"
    className="w-4 h-4"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
    />
  </svg>
);

const CloseIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-4 h-4"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
  </svg>
);

const VoiceOverlay: React.FC<VoiceOverlayProps> = ({
  isOpen,
  isRecording,
  setIsRecording,
  onTranscript,
  transcript,
  onClose,
  isPinned,
  setIsPinned,
  activeTabId,
  mode,
  setMode,
  ccVoiceActive = false,
  handoffPaneLabel,
  autoSend = true,
}) => {
  const recordingBlocked = ccVoiceActive && !handoffPaneLabel;
  const transcriptTargetRef = useRef({ activeTabId, onTranscript, handoffPaneLabel, autoSend });
  const stopTargetRef = useRef<typeof transcriptTargetRef.current | null>(null);
  useLayoutEffect(() => {
    transcriptTargetRef.current = { activeTabId, onTranscript, handoffPaneLabel, autoSend };
  }, [activeTabId, onTranscript, handoffPaneLabel, autoSend]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | undefined>(undefined);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number>(0);
  const isRecordingRef = useRef(isRecording);
  const autoHideTimerRef = useRef<NodeJS.Timeout | null>(null);
  const startGenerationRef = useRef(0);
  const startPendingRef = useRef(false);
  const recordingActionsRef = useRef<{
    start: () => Promise<void>;
    stop: () => void;
    cancel: () => void;
  } | null>(null);
  const {
    begin: beginBatchTranscription,
    cancel: cancelBatchTranscription,
    finish: finishBatchTranscription,
    hasActive: hasActiveBatchTranscription,
  } = useTranscriptionCancellation();

  const [status, setStatus] = useState<'idle' | 'recording' | 'processing'>('idle');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [model, setModel] = useState<ModelId>('gemini-2.0-flash');
  const [error, setError] = useState<string | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [processingHandoffLabel, setProcessingHandoffLabel] = useState<string>();
  const [elevenLabsApiKey, setElevenLabsApiKey] = useState<string>('');

  const beginProcessing = useCallback(() => {
    const target = stopTargetRef.current ?? transcriptTargetRef.current;
    setProcessingHandoffLabel(target.autoSend ? target.handoffPaneLabel : undefined);
    setStatus('processing');
    return target;
  }, []);

  const deliverTranscript = useCallback(
    (text: string, mode: 'agent' | 'raw', targetTabId?: string) => {
      const problem = transcriptTargetRef.current.onTranscript(text, mode, targetTabId);
      setDeliveryError(problem || null);
      if (problem) {
        audioFeedback.playError();
      } else {
        audioFeedback.playSuccess();
      }
    },
    [],
  );

  const invalidatePendingStart = useCallback(() => {
    startGenerationRef.current += 1;
    startPendingRef.current = false;
  }, []);

  const cleanupAudioResources = useCallback(() => {
    analyserRef.current = null;
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());

    const audioContext = audioContextRef.current;
    audioContextRef.current = null;
    if (audioContext) {
      try {
        void Promise.resolve(audioContext.close()).catch(() => {
          log.warn('Failed to close voice audio context');
        });
      } catch {
        log.warn('Failed to close voice audio context');
      }
    }
  }, []);

  const openVisualizationStream = useCallback(
    async (startGeneration: number): Promise<MediaStream | null> => {
      cleanupAudioResources();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (startGenerationRef.current !== startGeneration) {
        stream.getTracks().forEach((track) => track.stop());
        return null;
      }
      streamRef.current = stream;

      try {
        const audioContext = new AudioContext();
        audioContextRef.current = audioContext;
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyserRef.current = analyser;
        return stream;
      } catch (streamError) {
        cleanupAudioResources();
        throw streamError;
      }
    },
    [cleanupAudioResources],
  );

  useEffect(
    () => () => {
      invalidatePendingStart();
      cleanupAudioResources();
    },
    [cleanupAudioResources, invalidatePendingStart],
  );

  // Check if current model is ElevenLabs real-time
  const isRealtimeModel = useMemo(() => {
    const modelInfo = MODELS.find((m) => m.id === model);
    return modelInfo?.isRealtime === true;
  }, [model]);

  // Recording mode state
  type RecordingMode = 'manual' | 'vad' | 'continuous';
  const [recordingMode, setRecordingMode] = useState<RecordingMode>(() => {
    const saved = localStorage.getItem('audiobash-recording-mode');
    return (saved as RecordingMode) || 'manual';
  });

  // VAD hook for auto-stop and continuous modes
  const vadStopRef = useRef<(() => void) | null>(null);
  const recordingModeRef = useRef(recordingMode);

  useEffect(() => {
    recordingModeRef.current = recordingMode;
  }, [recordingMode]);

  const handleVADSpeechStart = useCallback(() => {
    console.log('[VoiceOverlay] VAD detected speech start');
  }, []);

  const handleVADSpeechEnd = useCallback(
    async (audioFloat32: Float32Array) => {
      const controller = beginBatchTranscription();
      log.info('VAD detected speech end, processing audio', {
        audioSamples: audioFloat32.length,
        durationMs: (audioFloat32.length / 16000) * 1000,
      });
      const { activeTabId: targetTabId } = beginProcessing();

      try {
        // Convert Float32Array to WebM Blob
        const audioBlob = await float32ToWebmBlob(audioFloat32);
        const durationMs = (audioFloat32.length / 16000) * 1000; // VAD uses 16kHz

        // Fetch terminal context before transcription (for agent mode)
        if (mode === 'agent' && targetTabId) {
          const context = await window.electron?.getTerminalContext(targetTabId);
          if (context) {
            transcriptionService.setTerminalContext(context);
            log.debug('Terminal context set for agent mode', { cwd: context.cwd });
          }
        }

        const result = await transcriptionService.transcribeAudio(
          audioBlob,
          mode,
          model,
          durationMs,
          controller.signal,
        );
        if (result.text) {
          deliverTranscript(result.text, mode, targetTabId);
          log.info('Transcription successful', { textLength: result.text.length, mode });
        } else {
          log.debug('Empty transcription result');
        }

        // In continuous mode, restart VAD after processing
        if (recordingModeRef.current === 'continuous') {
          setStatus('recording');
          // VAD will automatically continue listening
        } else {
          // In vad mode, stop after processing
          setStatus('idle');
          setIsRecording(false);
          vadStopRef.current?.();
        }
      } catch (err: unknown) {
        if (err instanceof TranscriptionError && err.code === 'TRANSCRIPTION_CANCELLED') {
          log.debug('VAD transcription cancelled');
          return;
        }
        log.error('Voice transcription failed', err);
        // Use user-friendly error message if available
        const errorMessage =
          err instanceof TranscriptionError
            ? err.toUserMessage()
            : err instanceof Error
              ? err.message
              : 'An unknown error occurred';
        setError(errorMessage);
        audioFeedback.playError();
        setStatus('idle');
        setIsRecording(false);
        vadStopRef.current?.();
      } finally {
        finishBatchTranscription(controller);
      }
    },
    [
      mode,
      model,
      setIsRecording,
      beginBatchTranscription,
      beginProcessing,
      deliverTranscript,
      finishBatchTranscription,
    ],
  );

  const vadInstance = useVAD({
    onSpeechStart: handleVADSpeechStart,
    onSpeechEnd: handleVADSpeechEnd,
  });

  // ElevenLabs real-time transcription hook
  const handleRealtimeTranscript = useCallback(
    (text: string) => {
      invalidatePendingStart();
      log.info('ElevenLabs real-time transcript received', { textLength: text.length });
      const target = stopTargetRef.current ?? transcriptTargetRef.current;
      deliverTranscript(text, mode, target.activeTabId);
      cleanupAudioResources();
      setStatus('idle');
      setIsRecording(false);
    },
    [cleanupAudioResources, deliverTranscript, invalidatePendingStart, mode, setIsRecording],
  );

  const handleRealtimeError = useCallback(
    (err: Error) => {
      invalidatePendingStart();
      log.error('ElevenLabs real-time error', err);
      cleanupAudioResources();
      setError(err.message);
      audioFeedback.playError();
      setStatus('idle');
      setIsRecording(false);
    },
    [cleanupAudioResources, invalidatePendingStart, setIsRecording],
  );

  const elevenLabsRealtime = useElevenLabsRealtime({
    apiKey: elevenLabsApiKey,
    keyterms: transcriptionService.buildKeyterms(),
    onFinalTranscript: handleRealtimeTranscript,
    onError: handleRealtimeError,
    onSessionStart: () => {
      log.info('ElevenLabs real-time session started');
    },
    onSessionEnd: () => {
      invalidatePendingStart();
      log.info('ElevenLabs real-time session ended');
      cleanupAudioResources();
      setStatus('idle');
      setIsRecording(false);
    },
  });

  // Store VAD stop function in ref
  useEffect(() => {
    vadStopRef.current = vadInstance.stop;
  }, [vadInstance.stop]);

  // Synchronize before shortcuts can observe the committed recording state.
  useLayoutEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  // Save recording mode to localStorage
  useEffect(() => {
    localStorage.setItem('audiobash-recording-mode', recordingMode);
  }, [recordingMode]);

  // Load settings and API keys
  useEffect(() => {
    const loadApiKeys = async () => {
      // Load all API keys
      const geminiKey = await window.electron?.getApiKey('gemini');
      const openaiKey = await window.electron?.getApiKey('openai');
      const anthropicKey = await window.electron?.getApiKey('anthropic');
      const elevenlabsKey = await window.electron?.getApiKey('elevenlabs');

      if (geminiKey) transcriptionService.setApiKey(geminiKey, 'gemini');
      if (openaiKey) transcriptionService.setApiKey(openaiKey, 'openai');
      if (anthropicKey) transcriptionService.setApiKey(anthropicKey, 'anthropic');
      if (elevenlabsKey) {
        transcriptionService.setApiKey(elevenlabsKey, 'elevenlabs');
        setElevenLabsApiKey(elevenlabsKey);
      }

      // Check if current model has required key
      const savedModel = readStoredModelId();
      setModel(savedModel);

      const modelInfo = MODELS.find((m) => m.id === savedModel);
      if (modelInfo) {
        const hasKey =
          modelInfo.provider === 'gemini'
            ? !!geminiKey
            : modelInfo.provider === 'openai'
              ? !!openaiKey
              : modelInfo.provider === 'anthropic'
                ? !!openaiKey && !!anthropicKey
                : modelInfo.provider === 'elevenlabs'
                  ? !!elevenlabsKey
                  : modelInfo.provider === 'local'
                    ? true
                    : false;
        setHasApiKey(hasKey);
      }
    };
    loadApiKeys();
  }, []);

  // Listen for model changes from Settings (via localStorage)
  // Only fetches the specific API key needed for the new model's provider,
  // following principle of least privilege.
  useEffect(() => {
    const handleStorageChange = async () => {
      const storedModel = localStorage.getItem('audiobash-model');
      const savedModel = readStoredModelId();
      if (storedModel && savedModel !== model) {
        log.info('Model changed via settings', { from: model, to: savedModel });
        setModel(savedModel);

        // Check if new model has required key - only fetch what we need
        const modelInfo = MODELS.find((m) => m.id === savedModel);
        if (modelInfo) {
          let hasKey = false;
          switch (modelInfo.provider) {
            case 'local':
              hasKey = true;
              break;
            case 'gemini':
              hasKey = !!(await window.electron?.getApiKey('gemini'));
              break;
            case 'openai':
              hasKey = !!(await window.electron?.getApiKey('openai'));
              break;
            case 'anthropic': {
              // Claude models need both OpenAI (for Whisper) and Anthropic keys
              const [openaiKey, anthropicKey] = await Promise.all([
                window.electron?.getApiKey('openai'),
                window.electron?.getApiKey('anthropic'),
              ]);
              hasKey = !!openaiKey && !!anthropicKey;
              break;
            }
            case 'elevenlabs': {
              const elevenlabsKey = await window.electron?.getApiKey('elevenlabs');
              hasKey = !!elevenlabsKey;
              if (elevenlabsKey) setElevenLabsApiKey(elevenlabsKey);
              break;
            }
          }
          setHasApiKey(hasKey);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [model]);

  // Auto-hide after recording stops (if not pinned)
  useEffect(() => {
    if (!isRecording && status === 'idle' && isOpen && !isPinned && !deliveryError) {
      autoHideTimerRef.current = setTimeout(() => {
        onClose();
      }, 2000);
    }

    return () => {
      if (autoHideTimerRef.current) {
        clearTimeout(autoHideTimerRef.current);
      }
    };
  }, [isRecording, status, isOpen, isPinned, onClose, deliveryError]);

  // Audio visualization
  useEffect(() => {
    if (!canvasRef.current || !isOpen) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      animationRef.current = requestAnimationFrame(draw);

      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (analyserRef.current) {
        const analyser = analyserRef.current;
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        analyser.getByteFrequencyData(dataArray);

        const barWidth = (canvas.width / bufferLength) * 2.5;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
          const barHeight = (dataArray[i] / 255) * canvas.height * 0.8;

          const gradient = ctx.createLinearGradient(0, canvas.height - barHeight, 0, canvas.height);
          gradient.addColorStop(0, '#ff3333');
          gradient.addColorStop(1, '#ff333355');

          ctx.fillStyle = gradient;
          ctx.fillRect(x, canvas.height - barHeight, barWidth - 1, barHeight);

          x += barWidth;
        }
      } else {
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(0, canvas.height / 2 - 1, canvas.width, 2);
      }
    };

    draw();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isOpen]);

  const startRecording = useCallback(async () => {
    if (startPendingRef.current) {
      return;
    }

    const modelInfo = MODELS.find((m) => m.id === model);
    if (!hasApiKey && modelInfo?.provider !== 'local') {
      setError('No API key configured for selected model');
      return;
    }

    startPendingRef.current = true;
    const startGeneration = ++startGenerationRef.current;

    try {
      cancelBatchTranscription();
      setError(null);
      setDeliveryError(null);
      stopTargetRef.current = null;

      // Use ElevenLabs real-time for streaming models
      if (isRealtimeModel) {
        log.info('Starting ElevenLabs real-time recording');
        const started = await elevenLabsRealtime.start();
        if (!started || startGenerationRef.current !== startGeneration) {
          return;
        }
        const stream = await openVisualizationStream(startGeneration);
        if (!stream) {
          return;
        }

        setIsRecording(true);
        setStatus('recording');
        audioFeedback.playStart();
        return;
      }

      // Use VAD for 'vad' and 'continuous' modes
      if (recordingMode === 'vad' || recordingMode === 'continuous') {
        await vadInstance.start();
        if (startGenerationRef.current !== startGeneration) {
          return;
        }
        const stream = await openVisualizationStream(startGeneration);
        if (!stream) {
          return;
        }

        setIsRecording(true);
        setStatus('recording');
        audioFeedback.playStart();
        return;
      }

      // Manual mode: use existing MediaRecorder flow
      const stream = await openVisualizationStream(startGeneration);
      if (!stream) {
        return;
      }

      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const controller = beginBatchTranscription();
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const durationMs = Date.now() - startTimeRef.current;

        log.info('Recording stopped', { durationMs, blobSize: blob.size });

        cleanupAudioResources();

        const { activeTabId: targetTabId } = beginProcessing();
        try {
          // Fetch terminal context before transcription (for agent mode)
          if (mode === 'agent' && targetTabId) {
            const context = await window.electron?.getTerminalContext(targetTabId);
            if (context) {
              transcriptionService.setTerminalContext(context);
              log.debug('Terminal context set', { cwd: context.cwd });
            }
          }

          const result = await transcriptionService.transcribeAudio(
            blob,
            mode,
            model,
            durationMs,
            controller.signal,
          );
          if (result.text) {
            deliverTranscript(result.text, mode, targetTabId);
            log.info('Transcription successful', { textLength: result.text.length, mode });
          } else {
            log.debug('Empty transcription result');
          }
        } catch (err: unknown) {
          if (err instanceof TranscriptionError && err.code === 'TRANSCRIPTION_CANCELLED') {
            log.debug('Transcription cancelled');
            return;
          }
          log.error('Transcription failed', err);
          // Use user-friendly error message if available
          const errorMessage =
            err instanceof TranscriptionError
              ? err.toUserMessage()
              : err instanceof Error
                ? err.message
                : 'An unknown error occurred';
          setError(errorMessage);
          audioFeedback.playError();
        } finally {
          finishBatchTranscription(controller);
          if (!controller.signal.aborted) {
            setStatus('idle');
          }
        }
      };

      startTimeRef.current = Date.now();
      mediaRecorder.start();
      setIsRecording(true);
      setStatus('recording');
      audioFeedback.playStart();
    } catch (err: unknown) {
      if (startGenerationRef.current !== startGeneration) {
        return;
      }
      if (isRealtimeModel) {
        elevenLabsRealtime.cancel();
      } else if (recordingMode === 'vad' || recordingMode === 'continuous') {
        vadInstance.stop();
      }
      cleanupAudioResources();
      setIsRecording(false);
      setStatus('idle');
      log.error('Failed to start recording', err);
      const errName = err instanceof Error ? err.name : '';
      const errMessage = err instanceof Error ? err.message : String(err);
      const errorMessage =
        errName === 'NotAllowedError'
          ? 'Microphone access denied. Please allow microphone access in your browser settings.'
          : errName === 'NotFoundError'
            ? 'No microphone found. Please connect a microphone and try again.'
            : `Failed to start recording: ${errMessage}`;
      setError(errorMessage);
      audioFeedback.playError();
    } finally {
      if (startGenerationRef.current === startGeneration) {
        startPendingRef.current = false;
      }
    }
  }, [
    mode,
    model,
    hasApiKey,
    setIsRecording,
    recordingMode,
    vadInstance,
    isRealtimeModel,
    elevenLabsRealtime,
    beginBatchTranscription,
    beginProcessing,
    cancelBatchTranscription,
    deliverTranscript,
    finishBatchTranscription,
    cleanupAudioResources,
    openVisualizationStream,
  ]);

  const stopRecording = useCallback(() => {
    if (stopTargetRef.current) return;
    stopTargetRef.current = transcriptTargetRef.current;

    // Stop ElevenLabs real-time if using streaming model
    if (isRealtimeModel) {
      log.info('Stopping ElevenLabs real-time recording');
      beginProcessing();
      elevenLabsRealtime.stop();
      audioFeedback.playStop();

      // Clean up visualizer
      cleanupAudioResources();
      return;
    }

    // Stop VAD if using vad or continuous mode
    if (recordingMode === 'vad' || recordingMode === 'continuous') {
      vadInstance.stop();
      audioFeedback.playStop();

      // Clean up visualizer
      cleanupAudioResources();
    } else {
      // Manual mode: stop MediaRecorder
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        beginProcessing();
        mediaRecorderRef.current.stop();
        audioFeedback.playStop();
      }
    }
    setIsRecording(false);
  }, [
    setIsRecording,
    recordingMode,
    vadInstance,
    isRealtimeModel,
    elevenLabsRealtime,
    beginProcessing,
    cleanupAudioResources,
  ]);

  // Cancel recording - stops without processing/sending
  const cancelRecording = useCallback(() => {
    const hadActiveBatch = hasActiveBatchTranscription();
    const hadPendingStart = startPendingRef.current;
    invalidatePendingStart();
    cancelBatchTranscription();
    if (!isRecordingRef.current && !hadActiveBatch && !hadPendingStart) return;

    // Stop ElevenLabs real-time if using streaming model
    if (isRealtimeModel) {
      // Disconnect without waiting for transcript
      elevenLabsRealtime.cancel();
    } else if (recordingMode === 'vad' || recordingMode === 'continuous') {
      // Stop VAD if using vad or continuous mode
      vadInstance.stop();
    } else {
      // Stop the media recorder without triggering onstop processing
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        // Remove the onstop handler temporarily to prevent transcription
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
      chunksRef.current = [];
    }

    // Clean up audio resources
    cleanupAudioResources();

    setIsRecording(false);
    setStatus('idle');
    audioFeedback.playError(); // Play error/cancel sound
    setError('Recording cancelled');
    setTimeout(() => setError(null), 2000);
  }, [
    setIsRecording,
    recordingMode,
    vadInstance,
    isRealtimeModel,
    elevenLabsRealtime,
    cancelBatchTranscription,
    hasActiveBatchTranscription,
    cleanupAudioResources,
    invalidatePendingStart,
  ]);

  const toggleRecording = useCallback(() => {
    if (isRecordingRef.current) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [startRecording, stopRecording]);

  useLayoutEffect(() => {
    recordingActionsRef.current = {
      start: startRecording,
      stop: stopRecording,
      cancel: cancelRecording,
    };
  }, [startRecording, stopRecording, cancelRecording]);

  // Global shortcut handler for toggle recording
  useEffect(() => {
    const handleToggle = () => {
      const actions = recordingActionsRef.current;
      if (!actions) return;

      if (isRecordingRef.current) {
        actions.stop();
      } else {
        void actions.start();
      }
    };
    const cleanup = window.electron?.onToggleRecording(handleToggle);
    return () => cleanup?.();
  }, []);

  // Global shortcut handler for cancel recording
  useEffect(() => {
    const handleCancel = () => {
      recordingActionsRef.current?.cancel();
    };
    const cleanup = window.electron?.onCancelRecording(handleCancel);
    return () => cleanup?.();
  }, []);

  // Discard partial audio if Claude Code is using voice and there is no handoff pane.
  useEffect(() => {
    if (recordingBlocked && isRecording) {
      cancelRecording();
    }
  }, [recordingBlocked, isRecording, cancelRecording]);

  if (!isOpen) return null;

  const displayedHandoffLabel =
    status === 'processing' ? processingHandoffLabel : autoSend ? handoffPaneLabel : undefined;
  const displayedError = deliveryError || error || vadInstance.vadError;

  return (
    <div className="voice-overlay-container">
      <div className="voice-overlay bg-void-100 border border-void-300 rounded-lg shadow-2xl w-80 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-void-300 bg-void-200/50">
          <span className="text-[10px] font-mono uppercase tracking-widest text-crt-white/50">
            Voice Input
            {ccVoiceActive && (
              <span className="ml-2 text-crt-amber font-mono text-[9px]">[CC /voice]</span>
            )}
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setIsPinned(!isPinned)}
              className={`p-1 rounded transition-colors ${
                isPinned ? 'text-accent' : 'text-crt-white/30 hover:text-crt-white/50'
              }`}
              title={isPinned ? 'Unpin panel' : 'Pin panel open'}
            >
              <PinIcon filled={isPinned} />
            </button>
            <button
              onClick={onClose}
              className="p-1 text-crt-white/30 hover:text-crt-white/50 transition-colors"
              title="Close"
            >
              <CloseIcon />
            </button>
          </div>
        </div>

        {/* Model Selector - clickable to cycle through available models */}
        <div className="px-3 py-2 border-b border-void-300">
          <button
            onClick={() => {
              // Get available models (ones with API keys or local models)
              const availableModels = MODELS.filter((m) => {
                if (m.provider === 'local') return true;
                if (m.provider === 'gemini') return transcriptionService.hasApiKey('gemini');
                if (m.provider === 'openai') return transcriptionService.hasApiKey('openai');
                if (m.provider === 'anthropic')
                  return (
                    transcriptionService.hasApiKey('openai') &&
                    transcriptionService.hasApiKey('anthropic')
                  );
                if (m.provider === 'elevenlabs')
                  return transcriptionService.hasApiKey('elevenlabs');
                return false;
              });

              if (availableModels.length === 0) return;

              // Find current index and cycle to next
              const currentIndex = availableModels.findIndex((m) => m.id === model);
              const nextIndex = (currentIndex + 1) % availableModels.length;
              const nextModel = availableModels[nextIndex];

              setModel(nextModel.id);
              localStorage.setItem('audiobash-model', nextModel.id);
              setHasApiKey(true); // We know it has a key since it's in availableModels
            }}
            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded border border-void-300 hover:border-void-200 transition-colors group"
            title="Click to cycle through available models"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[9px] text-crt-white/40 uppercase">Model</span>
              <span className="text-[10px] font-mono text-crt-amber truncate">
                {MODELS.find((m) => m.id === model)?.name || model}
              </span>
            </div>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              className="w-3 h-3 text-crt-white/30 group-hover:text-crt-white/50 transition-colors"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8.25 15L12 18.75 15.75 15m-7.5-6L12 5.25 15.75 9"
              />
            </svg>
          </button>
        </div>

        {/* Visualizer */}
        <div className="p-3 relative">
          <canvas
            ref={canvasRef}
            width={280}
            height={50}
            className="w-full rounded border border-void-300"
          />
          {/* Speaking indicator - shows when VAD detects speech */}
          {vadInstance.isSpeaking && (
            <div className="absolute top-5 right-5 w-2 h-2 bg-crt-green rounded-full animate-pulse" />
          )}
        </div>

        {/* Mic Button & Status */}
        <div className="flex items-center justify-center gap-4 pb-3">
          <button
            onClick={toggleRecording}
            disabled={
              recordingBlocked ||
              (!hasApiKey && MODELS.find((m) => m.id === model)?.provider !== 'local')
            }
            className={`
              w-14 h-14 rounded-full border-2
              flex items-center justify-center
              transition-all duration-200
              ${
                isRecording
                  ? 'bg-accent/20 border-accent text-accent glow-recording'
                  : recordingBlocked
                    ? 'bg-void-200 border-crt-amber text-crt-amber cursor-not-allowed'
                    : !hasApiKey && MODELS.find((m) => m.id === model)?.provider !== 'local'
                      ? 'bg-void-200 border-void-400 text-crt-white/20 cursor-not-allowed'
                      : 'bg-void-200 border-void-300 text-crt-white/50 hover:border-accent hover:text-accent'
              }
            `}
          >
            <MicIcon />
          </button>

          <div className="text-left">
            <div
              className={`
              text-xs font-mono uppercase tracking-wider
              ${
                status === 'recording'
                  ? 'text-accent'
                  : status === 'processing'
                    ? 'text-crt-amber'
                    : 'text-crt-white/40'
              }
            `}
            >
              {status === 'idle' &&
                (hasApiKey || MODELS.find((m) => m.id === model)?.provider === 'local'
                  ? 'Ready'
                  : 'No API key')}
              {status === 'recording' && 'Listening...'}
              {status === 'processing' && 'Processing...'}
            </div>
            <div className="text-[10px] text-crt-white/30 mt-0.5">
              {status === 'recording'
                ? recordingMode === 'manual'
                  ? 'Alt+S send · Alt+A cancel'
                  : 'Speak now · Alt+A cancel'
                : 'Alt+S to start'}
            </div>
            {(ccVoiceActive || displayedHandoffLabel) && (
              <div className="text-crt-amber text-[9px] mt-0.5">
                {displayedHandoffLabel ? `Sends to ${displayedHandoffLabel}` : 'CC /voice active'}
              </div>
            )}
          </div>
        </div>

        {/* Error */}
        {displayedError && (
          <div className="mx-3 mb-3 p-2 bg-accent/10 border border-accent/30 rounded">
            <div className="flex items-start gap-2">
              <svg
                className="w-4 h-4 text-accent flex-shrink-0 mt-0.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              <div className="flex-1">
                <p className="text-[10px] text-accent font-mono leading-relaxed">
                  {displayedError}
                </p>
                <button
                  onClick={() => {
                    setDeliveryError(null);
                    setError(null);
                  }}
                  className="text-[9px] text-crt-white/40 hover:text-crt-white/60 mt-1 transition-colors"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mode Toggle */}
        <div className="px-3 pb-3">
          <div className="flex gap-2">
            <button
              onClick={() => setMode('raw')}
              className={`flex-1 py-1.5 text-[10px] font-mono uppercase border rounded transition-colors ${
                mode === 'raw'
                  ? 'bg-void-300 border-crt-white/30 text-crt-white'
                  : 'border-void-300 text-crt-white/30 hover:border-crt-white/20'
              }`}
            >
              Raw
            </button>
            <button
              onClick={() => setMode('agent')}
              className={`flex-1 py-1.5 text-[10px] font-mono uppercase border rounded transition-colors ${
                mode === 'agent'
                  ? 'bg-void-300 border-accent/50 text-accent'
                  : 'border-void-300 text-crt-white/30 hover:border-accent/30'
              }`}
            >
              Agent
            </button>
          </div>
          <div className="text-[9px] text-crt-white/20 mt-1 text-center">
            {mode === 'agent' ? 'Converts speech to CLI commands' : 'Verbatim transcription'}
          </div>

          {/* Recording Mode Selector */}
          <div className="flex gap-1 mt-3 justify-center">
            <button
              onClick={() => setRecordingMode('manual')}
              className={`px-2 py-1 text-[9px] font-mono uppercase border rounded transition-colors ${
                recordingMode === 'manual'
                  ? 'bg-void-300 border-accent/50 text-accent'
                  : 'border-void-300 text-crt-white/30 hover:border-crt-white/20'
              }`}
            >
              Manual
            </button>
            <button
              onClick={() => setRecordingMode('vad')}
              className={`px-2 py-1 text-[9px] font-mono uppercase border rounded transition-colors ${
                recordingMode === 'vad'
                  ? 'bg-void-300 border-accent/50 text-accent'
                  : 'border-void-300 text-crt-white/30 hover:border-crt-white/20'
              }`}
            >
              Auto-Stop
            </button>
            <button
              onClick={() => setRecordingMode('continuous')}
              className={`px-2 py-1 text-[9px] font-mono uppercase border rounded transition-colors ${
                recordingMode === 'continuous'
                  ? 'bg-void-300 border-accent/50 text-accent'
                  : 'border-void-300 text-crt-white/30 hover:border-crt-white/20'
              }`}
            >
              Continuous
            </button>
          </div>
          <div className="text-[9px] text-crt-white/20 mt-1 text-center">
            {recordingMode === 'manual' && 'Manual start/stop (Alt+S)'}
            {recordingMode === 'vad' && 'Auto-stop when you finish speaking'}
            {recordingMode === 'continuous' && 'Keeps listening after each command'}
          </div>
        </div>

        {/* Transcript Preview */}
        {transcript && (
          <div className="px-3 pb-3">
            <div className="bg-void-200 border border-void-300 rounded p-2 max-h-20 overflow-y-auto">
              <p className="text-xs text-crt-white/70 font-mono">{transcript}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default VoiceOverlay;
