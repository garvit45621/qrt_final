import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import * as Haptics from 'expo-haptics';
import { requireOptionalNativeModule } from 'expo-modules-core';

const TRIGGER_REGEX = /\b(help|bachao|bachaao|bacaho|bacho|bacha\s*lo|madad|save\s*me|emergency|sos|danger|police)\b/i;
const CONTEXTUAL_TRIGGERS = ['Help', 'Bachao', 'Madad', 'Save me', 'Emergency', 'SOS', 'Police'];
const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://suraksha-backend-bobz.onrender.com/api').replace(/\/$/, '');
const ANALYZE_AUDIO_URLS = [
  `${API_BASE_URL}/agnes/analyze-audio`,
  'https://suraksha-backend-bobz.onrender.com/api/agnes/analyze-audio',
];

async function verifyPersonalVoice(audioBase64: string): Promise<{ matched: boolean; prob?: number } | null> {
  for (const url of ANALYZE_AUDIO_URLS) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio_base64: audioBase64 }),
        signal: controller.signal,
      });
      clearTimeout(t);
      if (res.ok) {
        const data = await res.json();
        if (typeof data.personal_voice_match === 'boolean') {
          return { matched: data.personal_voice_match, prob: data.personal_voice_probability };
        }
      }
    } catch {
      // Try next URL
    }
  }
  return null;
}

function getSpeechModule() {
  try {
    if (!requireOptionalNativeModule('ExpoSpeechRecognition')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-speech-recognition').ExpoSpeechRecognitionModule;
  } catch {
    return null;
  }
}

interface UseVoiceSosOptions {
  onTriggerSos: (matchedWord: string, decibelSpike?: number, audioBase64?: string) => void;
  isSosActive: boolean;
}

async function readUriAsBase64(uri?: string | null): Promise<string | undefined> {
  if (!uri) return undefined;
  try {
    const res = await fetch(uri);
    const blob = await res.blob();
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const idx = result.indexOf(',');
        resolve(idx >= 0 ? result.slice(idx + 1) : undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export function useVoiceSos({ onTriggerSos, isSosActive }: UseVoiceSosOptions) {
  const [isListening, setIsListening] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const lastTriggerAtRef = useRef<number>(0);
  const armedAtRef = useRef<number>(0);
  const loudTicksRef = useRef<number>(0);
  const shouldListenRef = useRef<boolean>(false);
  const recorderRef = useRef<{ stop: () => Promise<void>; getStatus: () => { metering?: number } } | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ambientDbRef = useRef<number>(-45);

  const onTriggerRef = useRef(onTriggerSos);
  onTriggerRef.current = onTriggerSos;

  const stopAll = useCallback(async () => {
    shouldListenRef.current = false;
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    try {
      getSpeechModule()?.stop?.();
    } catch {
      // Ignore if native module unavailable
    }
    try {
      if (recorderRef.current) {
        await recorderRef.current.stop();
        recorderRef.current = null;
      }
    } catch {
      recorderRef.current = null;
    }
    setIsListening(false);
  }, []);

  const triggerSosOnce = useCallback((label: string, decibelSpike = 85, audioBase64?: string) => {
    const now = Date.now();
    if (now - lastTriggerAtRef.current < 4000) return;
    lastTriggerAtRef.current = now;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    setStatusText(`Voice SOS triggered ("${label}")!`);
    onTriggerRef.current(label, decibelSpike, audioBase64);
  }, []);

  const startListening = useCallback(async () => {
    const speechMod = getSpeechModule();

    // 1. Dev Build path: exact "Help" / "Bachao" speech recognition
    if (speechMod?.requestPermissionsAsync) {
      try {
        const perm = await speechMod.requestPermissionsAsync();
        if (!perm.granted) {
          setIsListening(false);
          setStatusText('Microphone permission required');
          if (!perm.canAskAgain) {
            Alert.alert(
              'Microphone Permission Required',
              'Enable Microphone & Speech Recognition in Settings for Voice SOS.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: () => void Linking.openSettings() },
              ]
            );
          }
          return;
        }
        shouldListenRef.current = true;
        speechMod.start({
          lang: 'en-IN',
          interimResults: true,
          continuous: true,
          addsPunctuation: false,
          contextualStrings: CONTEXTUAL_TRIGGERS,
        });
        setIsListening(true);
        setStatusText('Listening for "Help" or "Bachao"...');
        return;
      } catch {
        setIsListening(false);
        setStatusText('Could not start speech recognition');
        return;
      }
    }

    // 2. Expo Go path: real live microphone monitoring via expo-audio
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const expoAudio = require('expo-audio') as typeof import('expo-audio');
      const micPerm = await expoAudio.requestRecordingPermissionsAsync();
      if (!micPerm.granted) {
        setIsListening(false);
        setStatusText('Microphone permission denied');
        if (!micPerm.canAskAgain) {
          Alert.alert(
            'Microphone Permission Required',
            'Enable Microphone access in Settings for Voice SOS.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => void Linking.openSettings() },
            ]
          );
        }
        return;
      }

      await stopAll();
      await expoAudio.setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const AudioMod = require('expo-audio/build/AudioModule').default;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createRecordingOptions } = require('expo-audio/build/utils/options');
      const platformOptions = createRecordingOptions({
        ...expoAudio.RecordingPresets.HIGH_QUALITY,
        isMeteringEnabled: true,
      });

      const recorder = new AudioMod.AudioRecorder(platformOptions);
      await recorder.prepareToRecordAsync();
      recorder.record();
      recorderRef.current = recorder;
      ambientDbRef.current = -40;
      loudTicksRef.current = 0;
      armedAtRef.current = Date.now() + 1500;

      pollRef.current = setInterval(() => {
        const status = recorder.getStatus?.();
        if (typeof status?.metering === 'number') {
          const level = status.metering;
          const db = Math.round(level);
          const now = Date.now();

          // Calibrate room noise during the 1.5s post-login grace period
          if (now < armedAtRef.current) {
            ambientDbRef.current = ambientDbRef.current * 0.75 + Math.min(level, -22) * 0.25;
            setStatusText(`Calibrating mic (${db} dB)...`);
            return;
          }

          const spike = level - ambientDbRef.current;
          // Trigger on firm vocal distress (~150ms) over ambient room noise
          if (level > -24 && spike >= 12) {
            loudTicksRef.current += 1;
            if (loudTicksRef.current >= 3) {
              loudTicksRef.current = 0;
              const estimatedSpl = Math.round(Math.max(45, Math.min(105, level + 100)));
              if (pollRef.current) {
                clearInterval(pollRef.current);
                pollRef.current = null;
              }
              const activeRec = recorderRef.current as (typeof recorderRef.current & { uri?: string | null }) | null;
              recorderRef.current = null;
              void (async () => {
                let audioBase64: string | undefined;
                try {
                  await activeRec?.stop();
                  audioBase64 = await readUriAsBase64(activeRec?.uri);
                } catch {}
                if (audioBase64) {
                  setStatusText('Verifying your voice...');
                  const check = await verifyPersonalVoice(audioBase64);
                  if (check && !check.matched) {
                    setStatusText('Not your enrolled voice — listening...');
                    void startListening();
                    return;
                  }
                }
                triggerSosOnce('Help / Bachao', estimatedSpl, audioBase64);
              })();
            }
          } else {
            loudTicksRef.current = Math.max(0, loudTicksRef.current - 1);
            // Smoothly track ambient room noise floor
            ambientDbRef.current = ambientDbRef.current * 0.92 + Math.min(level, -18) * 0.08;
            setStatusText(`Mic live (${db} dB) — say "Help!" or "Bachao!"`);
          }
        }
      }, 50);

      setIsListening(true);
      setStatusText('Mic live — shout "Help!" or "Bachao!"');
    } catch {
      setIsListening(false);
      setStatusText('Tap Voice SOS to start microphone');
    }
  }, [stopAll, triggerSosOnce]);

  // Subscribe to Dev Build speech recognition events
  useEffect(() => {
    const speechMod = getSpeechModule();
    if (!speechMod?.addListener) return;

    const resultSub = speechMod.addListener(
      'result',
      (event: { results?: Array<{ transcript?: string }> }) => {
        const transcript = (event.results ?? [])
          .map((r) => r.transcript ?? '')
          .join(' ')
          .trim();
        if (!transcript) return;

        const match = transcript.match(TRIGGER_REGEX);
        if (!match) {
          setStatusText(`Listening ("${transcript}")`);
          return;
        }
        const word = /bacha|madad/i.test(match[1]) ? 'Bachao' : match[1];
        triggerSosOnce(word);
      }
    );

    const endSub = speechMod.addListener('end', () => {
      if (!shouldListenRef.current) {
        setIsListening(false);
        return;
      }
      setTimeout(() => {
        if (!shouldListenRef.current) return;
        try {
          speechMod.start({
            lang: 'en-IN',
            interimResults: true,
            continuous: true,
            addsPunctuation: false,
            contextualStrings: CONTEXTUAL_TRIGGERS,
          });
          setIsListening(true);
        } catch {
          setIsListening(false);
        }
      }, 250);
    });

    const errorSub = speechMod.addListener('error', () => {
      setIsListening(false);
    });

    return () => {
      resultSub?.remove?.();
      endSub?.remove?.();
      errorSub?.remove?.();
    };
  }, [triggerSosOnce]);

  // Auto-start on mount and clean up on unmount
  useEffect(() => {
    void startListening();
    return () => {
      void stopAll();
    };
  }, [startListening, stopAll]);

  useEffect(() => {
    if (isSosActive) {
      void stopAll();
    } else {
      void startListening();
    }
  }, [isSosActive, startListening, stopAll]);

  const toggleListening = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (isListening) {
      void stopAll();
      setStatusText('Voice SOS paused (Tap to resume)');
    } else {
      void startListening();
    }
  }, [isListening, startListening, stopAll]);

  return {
    isListening,
    statusText,
    setStatusText,
    toggleListening,
  };
}
