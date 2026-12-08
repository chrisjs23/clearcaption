"use client";

import { useEffect, useRef, useState } from "react";
import type { LanguageCode } from "../lib/transcription/languages";
import { openCapture } from "../lib/transcription/capture";
import { initialSnapshot, TranscriptionEngine } from "../lib/transcription/engine";
import { SileroVAD } from "../lib/transcription/silero-vad";
import { WhisperClient } from "../lib/transcription/whisper-client";

export function useTranscription() {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const engine = useRef<TranscriptionEngine | null>(null);

  useEffect(() => {
    const instance = new TranscriptionEngine(
      { openCapture, vad: new SileroVAD(), whisper: new WhisperClient() },
      setSnapshot,
    );
    engine.current = instance;
    return () => {
      engine.current = null;
      void instance.dispose().catch(() => console.warn("Could not finish releasing transcription resources."));
    };
  }, []);

  // Labels and device IDs can become available only after microphone permission.
  const listening = snapshot.status === "Listening";
  useEffect(() => {
    const media = navigator.mediaDevices;
    let latest = 0;
    async function refresh() {
      const request = ++latest;
      try {
        const devices = await media?.enumerateDevices();
        if (request === latest) setDevices((devices ?? []).filter(d => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default"));
      } catch {
        if (request === latest) setDevices([]);
      }
    }
    void refresh();
    media?.addEventListener("devicechange", refresh);
    return () => {
      latest++;
      media?.removeEventListener("devicechange", refresh);
    };
  }, [listening]);

  return {
    snapshot, devices,
    start: (device: string, language: LanguageCode) => engine.current?.start(device, language),
    stop: () => engine.current?.stop(),
  };
}
