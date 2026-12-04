"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { checkSilero, checkWhisper, checkWorklet } from "./runtime-check";

const checks = ["Audio worklet", "Silero voice detection", "Whisper WebGPU worker"];
const initial = ["Ready to check", "Ready to check", "Ready to check"];

export default function CompatibilityPage() {
  const [results, setResults] = useState(initial);
  const [running, setRunning] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  async function run() {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setRunning(true);
    setResults(initial);

    let step = 0;
    function report(message: string) {
      controller.signal.throwIfAborted();
      const index = step;
      setResults(previous => previous.map((value, i) => i === index ? message : value));
    }

    try {
      report("Loading processor…");
      await checkWorklet();
      report("Passed · 16 kHz processor loaded");
      step++;
      report("Checking a silent frame…");
      const probability = await checkSilero();
      report(`Passed · speech probability ${probability.toFixed(4)}`);
      step++;
      report("Initializing model on the GPU…");
      await checkWhisper(controller.signal);
      report("Passed · Whisper ready");
    } catch (error) {
      if (!controller.signal.aborted) report(`Failed · ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      current.current = null;
      if (!controller.signal.aborted) setRunning(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-16 sm:py-24">
      <p className="mb-3 font-semibold text-teal-800">ClearCaption</p>
      <h1 className="mb-4 text-4xl font-semibold tracking-tight">Browser compatibility</h1>
      <p className="max-w-xl leading-relaxed">
        Check whether this browser can run local captions. The first check downloads the
        Whisper model from Hugging Face. It uses synthetic silence and leaves your microphone off.
      </p>
      <dl className="my-8 divide-y divide-teal-900/15 border-y border-teal-900/20" aria-live="polite">
        {checks.map((name, index) => (
          <div key={name} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-4">
            <dt className="font-semibold">{name}</dt>
            <dd className="break-words text-sm leading-6">{results[index]}</dd>
          </div>
        ))}
      </dl>
      <button type="button" onClick={run} disabled={running}
        className="rounded-lg bg-teal-900 px-5 py-3 font-semibold text-white hover:bg-teal-800 disabled:opacity-65">
        {running ? "Checking…" : "Run compatibility check"}
      </button>
      <Link href="/transcribe" className="ml-4 underline">Transcription workspace</Link>
    </main>
  );
}
