'use client';

import { useState, useRef, useCallback } from 'react';

export type RecordingState = 'idle' | 'recording' | 'processing';

interface UseVoiceRecorderOptions {
  maxDurationMs?: number; // Maximum recording duration in milliseconds
  onTranscription?: (text: string) => void;
  onError?: (error: string) => void;
}

interface UseVoiceRecorderReturn {
  state: RecordingState;
  isRecording: boolean;
  isProcessing: boolean;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  cancelRecording: () => void;
  recordingDuration: number; // Duration in seconds
  error: string | null;
}

export function useVoiceRecorder(
  options: UseVoiceRecorderOptions = {}
): UseVoiceRecorderReturn {
  const { 
    maxDurationMs = 120000, // 2 minutes max by default
    onTranscription, 
    onError 
  } = options;

  const [state, setState] = useState<RecordingState>('idle');
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);

  const cleanup = useCallback(() => {
    // Stop all tracks in the stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    // Clear timer
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // Reset refs
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    startTimeRef.current = 0;
  }, []);

  const startRecording = useCallback(async () => {
    try {
      setError(null);
      setState('recording');
      chunksRef.current = [];

      // Request microphone access
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16000,
        } 
      });
      streamRef.current = stream;

      // Determine best MIME type
      const mimeType = getSupportedMimeType();
      
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 128000,
      });
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const duration = (Date.now() - startTimeRef.current) / 1000;
        setRecordingDuration(duration);

        if (chunksRef.current.length === 0) {
          setError('No audio recorded');
          setState('idle');
          cleanup();
          return;
        }

        // Create blob from chunks
        const audioBlob = new Blob(chunksRef.current, { type: mimeType });
        
        // Process the audio
        setState('processing');
        await processAudio(audioBlob);
        cleanup();
      };

      mediaRecorder.onerror = (event) => {
        console.error('MediaRecorder error:', event);
        setError('Recording failed');
        onError?.('Recording failed');
        setState('idle');
        cleanup();
      };

      // Start recording
      startTimeRef.current = Date.now();
      mediaRecorder.start(1000); // Collect data every second

      // Start duration timer
      timerRef.current = setInterval(() => {
        const elapsed = (Date.now() - startTimeRef.current) / 1000;
        setRecordingDuration(Math.floor(elapsed));

        // Auto-stop if max duration reached
        if (elapsed * 1000 >= maxDurationMs) {
          stopRecording();
        }
      }, 100);

    } catch (err) {
      console.error('Error starting recording:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to access microphone';
      setError(errorMessage);
      onError?.(errorMessage);
      setState('idle');
      cleanup();
    }
  }, [maxDurationMs, onError, cleanup]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }, [state]);

  const cancelRecording = useCallback(() => {
    if (mediaRecorderRef.current && state === 'recording') {
      mediaRecorderRef.current.stop();
      chunksRef.current = []; // Clear chunks so nothing is processed
    }
    setState('idle');
    setRecordingDuration(0);
    cleanup();
  }, [state, cleanup]);

  const processAudio = async (audioBlob: Blob) => {
    try {
      const formData = new FormData();
      formData.append('audio', audioBlob, 'recording.webm');

      const response = await fetch('/api/stt', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        const errorMessage = data.error || 'Transcription failed';
        setError(errorMessage);
        onError?.(errorMessage);
        setState('idle');
        return;
      }

      if (data.success && data.text) {
        onTranscription?.(data.text);
        setError(null);
      } else {
        setError('No transcription received');
        onError?.('No transcription received');
      }

      setState('idle');
    } catch (err) {
      console.error('Error processing audio:', err);
      const errorMessage = 'Failed to process audio';
      setError(errorMessage);
      onError?.(errorMessage);
      setState('idle');
    }
  };

  return {
    state,
    isRecording: state === 'recording',
    isProcessing: state === 'processing',
    startRecording,
    stopRecording,
    cancelRecording,
    recordingDuration,
    error,
  };
}

/**
 * Get the best supported MIME type for MediaRecorder
 */
function getSupportedMimeType(): string {
  const types = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
    'audio/wav',
  ];

  for (const type of types) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }

  // Fallback
  return 'audio/webm';
}

export default useVoiceRecorder;
