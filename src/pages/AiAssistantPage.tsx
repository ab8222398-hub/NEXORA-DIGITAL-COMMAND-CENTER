import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Loader2,
  Mic,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import {
  clearAiHistory,
  logActivity,
  recordAiWorkloadTrace,
  saveAiMessage,
} from '../lib/nexoraDb';
import {
  AiWorkloadStatus,
  ComplianceFramework,
  DEFAULT_AI_GUARDRAIL_POLICY,
  getLocalDateKey,
  InjectionRiskLevel,
} from '../types/nexora';

const QUICK_PROMPTS = [
  'Prioritize my open tasks for today',
  'Create a 90-minute focus plan from my queue',
  'Review my active goals and suggest next milestones',
  'Identify bottlenecks across my active projects',
];

const MAX_VOICE_SECONDS = 45;
const SILENCE_AUTO_STOP_MS = 1800;

interface BrowserSpeechRecognitionAlternative {
  transcript?: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal?: boolean;
  0?: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognitionInstance;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'audio/webm';
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function AiAssistantPage() {
  const {
    firebaseUser,
    profile,
    projects,
    tasks,
    goals,
    habits,
    focusSessions,
    aiMessages,
    aiPolicy,
    dataLoading,
    showToast,
    queuedAiPrompt,
    clearQueuedAiPrompt,
    setActivePage,
  } = useNexora();

  const [input, setInput] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Voice-to-text state
  const [voiceState, setVoiceState] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [autoSendVoice, setAutoSendVoice] = useState(true);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<BrowserSpeechRecognitionInstance | null>(null);
  const interimTextRef = useRef<string>('');
  const cancelRequestedRef = useRef(false);
  const hasDetectedSpeechRef = useRef(false);
  const silenceStartRef = useRef<number | null>(null);
  const autoSendVoiceRef = useRef(autoSendVoice);

  useEffect(() => {
    autoSendVoiceRef.current = autoSendVoice;
  }, [autoSendVoice]);

  useEffect(() => {
    const draft = sessionStorage.getItem('nexora_draft_prompt');
    if (draft) {
      sessionStorage.removeItem('nexora_draft_prompt');
      setInput(draft);
    }
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [aiMessages.length, streamingText]);

  const cleanupAudioCapture = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.abort();
      } catch {
        // Ignore cleanup errors on SpeechRecognition
      }
      speechRecRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setMicLevel(0);
    setRecordingSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      cancelRequestedRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore recorder stop errors on unmount
        }
      }
      cleanupAudioCapture();
    };
  }, [cleanupAudioCapture]);

  const sendPrompt = useCallback(
    async (promptText: string) => {
      const clean = promptText.trim();
      if (!clean || !firebaseUser || sending) return;

      setSending(true);
      setErrorMsg(null);
      setInput('');
      setStreamingText('');

      try {
        await saveAiMessage(firebaseUser.uid, 'user', clean);

        const idToken = await firebaseUser.getIdToken();
        const todayKey = getLocalDateKey();
        const focusMinutesToday = focusSessions
          .filter((s) => s.dateKey === todayKey)
          .reduce((sum, s) => sum + s.durationMinutes, 0);

        const contextPayload = {
          displayName: profile?.displayName || firebaseUser.displayName || '',
          roleTitle: profile?.roleTitle || '',
          localDateTime: new Date().toLocaleString(),
          activeProjects: projects.map((p) => ({
            title: p.title,
            status: p.status,
            priority: p.priority,
            dueDate: p.dueDate,
          })),
          openTasks: tasks
            .filter((t) => t.status !== 'done')
            .map((t) => ({
              title: t.title,
              status: t.status,
              priority: t.priority,
              dueDate: t.dueDate,
              estimatedMinutes: t.estimatedMinutes,
            })),
          goals: goals.map((g) => ({
            title: g.title,
            currentValue: g.currentValue,
            targetValue: g.targetValue,
            unit: g.unit,
            status: g.status,
          })),
          habits: habits.map((h) => ({
            title: h.title,
            streak: h.streak,
            targetPerWeek: h.targetPerWeek,
            completedToday: h.completedDates.includes(todayKey),
          })),
          focusMinutesToday,
          dailyFocusTargetMinutes: profile?.dailyFocusTargetMinutes || 120,
        };

        const activePolicy = aiPolicy || DEFAULT_AI_GUARDRAIL_POLICY;

        const response = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            message: clean,
            history: aiMessages.slice(-12).map((m) => ({
              role: m.role,
              content: m.content,
            })),
            context: contextPayload,
            policy: {
              blockPromptInjection: activePolicy.blockPromptInjection,
              redactPiiAndSecrets: activePolicy.redactPiiAndSecrets,
              enforceWorkspaceGrounding: activePolicy.enforceWorkspaceGrounding,
              maxPromptChars: activePolicy.maxPromptChars,
              rateLimitPerMinute: activePolicy.rateLimitPerMinute,
              complianceFramework: activePolicy.complianceFramework,
            },
          }),
        });

        if (!response.ok) {
          const errJson = (await response.json().catch(() => ({}))) as {
            error?: string;
            guardrail?: {
              status?: AiWorkloadStatus;
              latencyMs?: number;
              estimatedTokens?: number;
              piiRedactedCount?: number;
              injectionRisk?: InjectionRiskLevel;
              complianceFramework?: ComplianceFramework;
              policyFindings?: string[];
              sanitizedPreview?: string;
              executionHash?: string;
            };
          };
          if (errJson.guardrail) {
            const g = errJson.guardrail;
            void recordAiWorkloadTrace(firebaseUser.uid, {
              model: 'gemini-4-hydrogen',
              status: g.status || 'blocked',
              latencyMs: g.latencyMs || 0,
              estimatedTokens: g.estimatedTokens || 0,
              piiRedactedCount: g.piiRedactedCount || 0,
              injectionRisk: g.injectionRisk || 'high',
              complianceFramework:
                g.complianceFramework || activePolicy.complianceFramework,
              promptPreview: g.sanitizedPreview || clean.slice(0, 110),
              policyFindings: g.policyFindings || [],
              executionHash: g.executionHash || 'blocked00',
            });
          }
          throw new Error(errJson.error || `Request failed with status ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('Streaming response body unavailable.');
        }

        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        let capturedMeta: {
          model?: string;
          status?: AiWorkloadStatus;
          latencyMs?: number;
          estimatedTokens?: number;
          piiRedactedCount?: number;
          injectionRisk?: InjectionRiskLevel;
          complianceFramework?: ComplianceFramework;
          policyFindings?: string[];
          sanitizedPreview?: string;
          executionHash?: string;
        } | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const rawEvent of events) {
            const lines = rawEvent.split('\n');
            let eventType = 'message';
            let dataLine = '';
            for (const line of lines) {
              if (line.startsWith('event: ')) eventType = line.slice(7).trim();
              if (line.startsWith('data: ')) dataLine += line.slice(6);
            }
            if (!dataLine) continue;
            const parsed = JSON.parse(dataLine) as {
              text?: string;
              error?: string;
              model?: string;
              status?: AiWorkloadStatus;
              latencyMs?: number;
              estimatedTokens?: number;
              piiRedactedCount?: number;
              injectionRisk?: InjectionRiskLevel;
              complianceFramework?: ComplianceFramework;
              policyFindings?: string[];
              sanitizedPreview?: string;
              executionHash?: string;
            };
            if (eventType === 'chunk' && parsed.text) {
              accumulated += parsed.text;
              setStreamingText(accumulated);
            } else if (eventType === 'meta') {
              capturedMeta = parsed;
            } else if (eventType === 'error') {
              if (capturedMeta) {
                void recordAiWorkloadTrace(firebaseUser.uid, {
                  model: capturedMeta.model || 'gemini-4-hydrogen',
                  status: 'error',
                  latencyMs: capturedMeta.latencyMs || 0,
                  estimatedTokens: capturedMeta.estimatedTokens || 0,
                  piiRedactedCount: capturedMeta.piiRedactedCount || 0,
                  injectionRisk: capturedMeta.injectionRisk || 'none',
                  complianceFramework:
                    capturedMeta.complianceFramework || activePolicy.complianceFramework,
                  promptPreview: capturedMeta.sanitizedPreview || clean.slice(0, 110),
                  policyFindings: capturedMeta.policyFindings || [],
                  executionHash: capturedMeta.executionHash || 'err00000',
                });
              }
              throw new Error(parsed.error || 'AI generation failed.');
            }
          }
        }

        if (capturedMeta) {
          void recordAiWorkloadTrace(firebaseUser.uid, {
            model: capturedMeta.model || 'gemini-4-hydrogen',
            status: capturedMeta.status || 'completed',
            latencyMs: capturedMeta.latencyMs || 0,
            estimatedTokens: capturedMeta.estimatedTokens || 0,
            piiRedactedCount: capturedMeta.piiRedactedCount || 0,
            injectionRisk: capturedMeta.injectionRisk || 'none',
            complianceFramework:
              capturedMeta.complianceFramework || activePolicy.complianceFramework,
            promptPreview: capturedMeta.sanitizedPreview || clean.slice(0, 110),
            policyFindings: capturedMeta.policyFindings || [],
            executionHash: capturedMeta.executionHash || 'ok000000',
          });
          if ((capturedMeta.piiRedactedCount || 0) > 0) {
            showToast(
              `AI Guardrail redacted ${capturedMeta.piiRedactedCount} sensitive item(s) under ${
                capturedMeta.complianceFramework || activePolicy.complianceFramework
              }.`
            );
          }
        }

        if (accumulated.trim()) {
          await saveAiMessage(firebaseUser.uid, 'assistant', accumulated.trim());
          await logActivity(firebaseUser.uid, 'Consulted NEXORA AI Assistant', 'ai');
        }
        setStreamingText('');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI service.');
      } finally {
        setSending(false);
      }
    },
    [firebaseUser, sending, focusSessions, profile, projects, tasks, goals, habits, aiMessages, aiPolicy, showToast]
  );

  const stopVoiceRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupAudioCapture();
        setVoiceState('idle');
      }
    }
  }, [cleanupAudioCapture]);

  const cancelVoiceRecording = useCallback(() => {
    cancelRequestedRef.current = true;
    setInterimTranscript('');
    interimTextRef.current = '';
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    cleanupAudioCapture();
    setVoiceState('idle');
  }, [cleanupAudioCapture]);

  const startVoiceRecording = useCallback(async () => {
    if (!firebaseUser || sending || voiceState !== 'idle') return;
    setErrorMsg(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMsg('Microphone recording is not supported in this browser environment.');
      return;
    }

    cancelRequestedRef.current = false;
    hasDetectedSpeechRef.current = false;
    silenceStartRef.current = null;
    chunksRef.current = [];
    interimTextRef.current = '';
    setInterimTranscript('');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const errName =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name || '')
          : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setErrorMsg('Microphone permission denied. Allow microphone access in your browser site settings and try again.');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setErrorMsg('No microphone device detected. Connect a microphone and try again.');
      } else {
        setErrorMsg('Could not access microphone for voice input.');
      }
      return;
    }

    mediaStreamRef.current = stream;
    const chosenMime = pickSupportedAudioMime();
    const recorder = new MediaRecorder(stream, { mimeType: chosenMime });
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      const recordedChunks = chunksRef.current.slice();
      const wasCancelled = cancelRequestedRef.current;
      const fallbackInterim = interimTextRef.current.trim();
      cleanupAudioCapture();

      if (wasCancelled) {
        setVoiceState('idle');
        return;
      }

      if (recordedChunks.length === 0 && !fallbackInterim) {
        setVoiceState('idle');
        return;
      }

      void (async () => {
        setVoiceState('transcribing');
        try {
          const audioBlob = new Blob(recordedChunks, {
            type: recorder.mimeType || chosenMime,
          });

          if (audioBlob.size < 512 && fallbackInterim) {
            if (autoSendVoiceRef.current) {
              await sendPrompt(fallbackInterim);
            } else {
              setInput((prev) => (prev.trim() ? `${prev.trim()} ${fallbackInterim}` : fallbackInterim));
            }
            return;
          }

          const base64Audio = await blobToBase64(audioBlob);
          const idToken = await firebaseUser.getIdToken();
          const activePolicy = aiPolicy || DEFAULT_AI_GUARDRAIL_POLICY;

          const resp = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: audioBlob.type || chosenMime,
              policy: {
                redactPiiAndSecrets: activePolicy.redactPiiAndSecrets,
                maxPromptChars: activePolicy.maxPromptChars,
                rateLimitPerMinute: activePolicy.rateLimitPerMinute,
              },
            }),
          });

          const payload = (await resp.json().catch(() => ({}))) as {
            transcript?: string;
            piiRedactedCount?: number;
            error?: string;
          };

          if (!resp.ok) {
            if (fallbackInterim) {
              if (autoSendVoiceRef.current) {
                await sendPrompt(fallbackInterim);
              } else {
                setInput((prev) => (prev.trim() ? `${prev.trim()} ${fallbackInterim}` : fallbackInterim));
              }
              return;
            }
            throw new Error(payload.error || 'Voice transcription failed.');
          }

          const transcript = (payload.transcript || fallbackInterim).trim();
          if (!transcript) {
            showToast('No speech detected. Tap the microphone and speak clearly.');
            return;
          }

          if ((payload.piiRedactedCount || 0) > 0) {
            showToast(`Redacted ${payload.piiRedactedCount} sensitive item(s) from voice transcript.`);
          }

          if (autoSendVoiceRef.current) {
            await sendPrompt(transcript);
          } else {
            setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
            showToast('Voice command transcribed. Review or press Send.');
          }
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to transcribe audio right now.');
        } finally {
          setInterimTranscript('');
          interimTextRef.current = '';
          setVoiceState('idle');
        }
      })();
    };

    // Optional live interim speech preview when supported by browser
    const speechWin = window as unknown as {
      SpeechRecognition?: BrowserSpeechRecognitionCtor;
      webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
    };
    const SpeechCtor = speechWin.SpeechRecognition || speechWin.webkitSpeechRecognition;
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || 'en-US';
        rec.onresult = (evt) => {
          let combined = '';
          for (let i = 0; i < evt.results.length; i += 1) {
            const phrase = evt.results[i]?.[0]?.transcript;
            if (phrase) combined += `${phrase} `;
          }
          const trimmed = combined.trim();
          interimTextRef.current = trimmed;
          setInterimTranscript(trimmed);
        };
        rec.onerror = () => {
          // Non-fatal; server Gemini transcription handles audio cleanly
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {
        speechRecRef.current = null;
      }
    }

    // Real-time Web Audio microphone level monitor & hands-free silence auto-stop
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      let lastUiUpdate = 0;
      const sampleLevel = (now: number) => {
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') {
          return;
        }
        analyser.getByteTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i += 1) {
          const normalized = (dataArray[i] - 128) / 128;
          sumSq += normalized * normalized;
        }
        const rms = Math.sqrt(sumSq / dataArray.length);

        if (rms > 0.028) {
          hasDetectedSpeechRef.current = true;
          silenceStartRef.current = null;
        } else if (hasDetectedSpeechRef.current && rms < 0.015) {
          if (silenceStartRef.current === null) {
            silenceStartRef.current = now;
          } else if (now - silenceStartRef.current >= SILENCE_AUTO_STOP_MS) {
            stopVoiceRecording();
            return;
          }
        }

        if (now - lastUiUpdate > 65) {
          lastUiUpdate = now;
          setMicLevel(Math.min(1, rms * 6.5));
        }

        rafRef.current = window.requestAnimationFrame(sampleLevel);
      };
      rafRef.current = window.requestAnimationFrame(sampleLevel);
    } catch {
      // Fallback safely without analyser if AudioContext is restricted
    }

    setVoiceState('recording');
    setRecordingSeconds(0);
    recorder.start(250);

    const startedAt = Date.now();
    timerIntervalRef.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setRecordingSeconds(elapsed);
      if (elapsed >= MAX_VOICE_SECONDS) {
        stopVoiceRecording();
      }
    }, 500);
  }, [aiPolicy, cleanupAudioCapture, firebaseUser, sendPrompt, sending, showToast, stopVoiceRecording, voiceState]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        if (voiceState === 'recording') {
          stopVoiceRecording();
        } else if (voiceState === 'idle') {
          void startVoiceRecording();
        }
      } else if (e.key === 'Escape' && voiceState === 'recording') {
        e.preventDefault();
        cancelVoiceRecording();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelVoiceRecording, startVoiceRecording, stopVoiceRecording, voiceState]);

  useEffect(() => {
    if (!queuedAiPrompt || !firebaseUser) return;
    if (queuedAiPrompt.autoSend) {
      if (!sending) {
        const promptToRun = queuedAiPrompt.text;
        clearQueuedAiPrompt();
        void sendPrompt(promptToRun);
      }
    } else {
      setInput(queuedAiPrompt.text);
      clearQueuedAiPrompt();
    }
  }, [queuedAiPrompt, firebaseUser, sending, sendPrompt, clearQueuedAiPrompt]);

  const handleClear = async () => {
    if (!firebaseUser || aiMessages.length === 0) return;
    await clearAiHistory(
      firebaseUser.uid,
      aiMessages.map((m) => m.id)
    );
    showToast('Conversation cleared.');
  };

  return (
    <div className="flex flex-col h-[calc(100vh-11rem)] lg:h-[calc(100vh-8rem)] max-w-4xl mx-auto nexora-glass-elevated rounded-3xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white truncate">NEXORA AI Assistant</h2>
            <p className="text-xs text-slate-400 truncate">
              Grounded in {tasks.filter((t) => t.status !== 'done').length} open tasks ·{' '}
              {projects.length} projects · {goals.length} goals
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAutoSendVoice((prev) => !prev)}
            title="Toggle whether spoken commands automatically send after transcription"
            className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              autoSendVoice
                ? 'border-cyan-400/40 bg-cyan-500/10 text-cyan-200'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {autoSendVoice ? 'Hands-Free Auto-Send' : 'Voice Draft Mode'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActivePage('ai_governance')}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-800 bg-slate-900/70 hover:border-cyan-400/40 text-xs text-slate-300 hover:text-cyan-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden sm:inline">
              {(aiPolicy || DEFAULT_AI_GUARDRAIL_POLICY).complianceFramework} Guardrails
            </span>
          </button>

          {aiMessages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClear()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs text-slate-400 hover:text-rose-300 hover:bg-slate-800/60 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
        {dataLoading ? (
          <div className="space-y-3">
            <div className="h-16 w-2/3 rounded-2xl nexora-glass animate-pulse" />
            <div className="h-24 w-3/4 rounded-2xl nexora-glass animate-pulse ml-auto" />
          </div>
        ) : aiMessages.length === 0 && !streamingText ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-5 py-8">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
              <Bot className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-semibold text-white">Command Intelligence Ready</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Ask by text or tap the microphone to issue commands hands-free. Every reply uses your stored workspace data.
              </p>
            </div>
            <div className="w-full grid grid-cols-1 gap-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendPrompt(q)}
                  className="min-h-[42px] px-4 py-2.5 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-400/50 text-left text-xs sm:text-sm text-slate-200 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {aiMessages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-400/35 text-white'
                        : 'bg-slate-900/80 border border-slate-800 text-slate-200'
                    }`}
                  >
                    {msg.content}
                  </div>
                  {isUser && (
                    <div className="w-8 h-8 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })}

            {streamingText && (
              <div className="flex items-start gap-3 justify-start">
                <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words bg-slate-900/80 border border-cyan-400/30 text-slate-100">
                  {streamingText}
                </div>
              </div>
            )}
          </>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Active Voice Dictation Strip */}
      {voiceState !== 'idle' && (
        <div className="px-4 py-2.5 border-t border-cyan-500/25 bg-slate-950/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {voiceState === 'recording' ? (
              <div className="flex items-end gap-0.5 h-5 shrink-0" aria-hidden="true">
                {[0.35, 0.65, 1, 0.7, 0.4].map((weight, idx) => {
                  const barHeight = Math.max(22, Math.round(micLevel * weight * 100));
                  return (
                    <span
                      key={idx}
                      className="w-1 rounded-full bg-cyan-400 transition-all duration-75"
                      style={{ height: `${barHeight}%` }}
                    />
                  );
                })}
              </div>
            ) : (
              <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
            )}

            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-cyan-200 truncate">
                {voiceState === 'transcribing'
                  ? 'Transcribing voice command with Gemini...'
                  : interimTranscript
                    ? interimTranscript
                    : 'Listening — speak your command, then pause to send automatically'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {voiceState === 'recording' && (
              <>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {formatDuration(recordingSeconds)} / {formatDuration(MAX_VOICE_SECONDS)}
                </span>
                <button
                  type="button"
                  onClick={stopVoiceRecording}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Square className="w-3 h-3 fill-current" />
                  Finish
                </button>
                <button
                  type="button"
                  onClick={cancelVoiceRecording}
                  aria-label="Cancel voice recording"
                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="p-3 sm:p-4 border-t border-slate-800/80 bg-[#070B16]/80 flex items-center gap-2.5"
      >
        <button
          type="button"
          disabled={sending || voiceState === 'transcribing'}
          onClick={() => {
            if (voiceState === 'recording') {
              stopVoiceRecording();
            } else {
              void startVoiceRecording();
            }
          }}
          aria-label={
            voiceState === 'recording'
              ? 'Stop voice recording'
              : 'Start hands-free voice command (Alt+M)'
          }
          title={
            voiceState === 'recording'
              ? 'Stop & transcribe (or pause speaking to auto-send)'
              : 'Speak a hands-free command (Alt+M)'
          }
          className={`min-w-[46px] min-h-[46px] px-3.5 rounded-xl border transition-colors flex items-center justify-center shrink-0 disabled:opacity-50 ${
            voiceState === 'recording'
              ? 'bg-rose-500/20 border-rose-400/60 text-rose-200 hover:bg-rose-500/30'
              : voiceState === 'transcribing'
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                : 'bg-slate-900/80 border-slate-700/80 text-slate-300 hover:text-cyan-300 hover:border-cyan-400/50'
          }`}
        >
          {voiceState === 'transcribing' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : voiceState === 'recording' ? (
            <Square className="w-4 h-4 fill-current" />
          ) : (
            <Mic className="w-4 h-4" />
          )}
        </button>

        <input
          type="text"
          value={input}
          disabled={sending || voiceState !== 'idle'}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            voiceState === 'recording'
              ? 'Listening hands-free...'
              : 'Ask NEXORA AI or tap the mic to speak...'
          }
          className="flex-1 min-w-0 min-h-[46px] px-4 rounded-xl bg-slate-950/80 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || voiceState !== 'idle' || !input.trim()}
          aria-label="Send message"
          className="min-w-[46px] min-h-[46px] px-4 rounded-xl bg-cyan-500 text-slate-950 font-semibold hover:bg-cyan-400 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline text-sm">{sending ? 'Thinking...' : 'Send'}</span>
        </button>
      </form>
    </div>
  );
}
