"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranscription } from "../../hooks/use-transcription";
import { SignOutButton } from "../sign-out-button";

export default function Workspace({ isAdmin }: { isAdmin: boolean }) {
  const { snapshot, devices, start, stop } = useTranscription();
  const [device, setDevice] = useState("");
  const listening = snapshot.status === "Listening";
  const canStart = ["Idle", "Stopped", "Error"].includes(snapshot.status);
  const loss = snapshot.vadErrors + snapshot.inferenceErrors + snapshot.droppedFrames + snapshot.droppedSegments;

  function toggle() {
    if (listening) void stop();
    else if (!snapshot.transcript || window.confirm("Start a new session and discard the current draft?")) {
      void start(device);
    }
  }

  function confirmLeave() {
    return (canStart && !snapshot.transcript) || window.confirm("Leave this workspace and discard this session?");
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <p className="font-semibold text-teal-800">ClearCaption</p>
        <nav aria-label="Account and workspace" className="flex flex-wrap items-center gap-4">
          <Link href="/compatibility" className="underline" onNavigate={event => {
            if (!confirmLeave()) event.preventDefault();
          }}>Browser compatibility</Link>
          {isAdmin && <Link href="/admin" className="underline" onNavigate={event => {
            if (!confirmLeave()) event.preventDefault();
          }}>Administration</Link>}
          <SignOutButton confirmLeave={confirmLeave} />
        </nav>
      </header>
      <h1 className="text-4xl font-semibold tracking-tight">Live transcription</h1>
      <p className="my-4 max-w-xl leading-relaxed">
        Speech is processed on this device. The first session downloads Whisper from Hugging Face.
        Get participants’ consent before starting. Your draft stays in this tab.
      </p>
      <label className="block font-semibold" htmlFor="microphone">Microphone</label>
      <div className="my-2 flex flex-wrap items-center gap-3">
        <select id="microphone" value={device} disabled={!canStart} onChange={e => setDevice(e.target.value)}
          className="max-w-full rounded border border-teal-900/40 bg-white px-3 py-2">
          <option value="">System default</option>
          {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
          {device && !devices.some(d => d.deviceId === device) && <option value={device}>Selected microphone unavailable</option>}
        </select>
        <button type="button" disabled={!listening && !canStart} onClick={toggle}
          className="rounded-lg bg-teal-900 px-5 py-2 font-semibold text-white disabled:opacity-60">
          {listening ? "Stop transcription" : "Start transcription"}
        </button>
      </div>
      <p role="status" className="my-4">{snapshot.status}{snapshot.error && ` · ${snapshot.error}`}</p>
      <section aria-labelledby="caption-title" className="my-6 min-h-36 rounded border border-teal-900/20 bg-white p-5">
        <h2 id="caption-title" className="mb-3 font-semibold">Captions</h2>
        <p className="whitespace-pre-wrap text-xl">{snapshot.transcript}</p>
      </section>
      {loss > 0 && <p role="alert">Some audio may not have been transcribed.</p>}
      <details>
        <summary className="cursor-pointer font-semibold">Session diagnostics</summary>
        <dl className="mt-2 grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1">
          {Object.entries({
            "Completed segments": snapshot.completedSegments,
            "Pending VAD frames": snapshot.pendingFrames, "Pending Whisper segments": snapshot.pendingSegments,
            "Dropped frames": snapshot.droppedFrames, "Dropped segments": snapshot.droppedSegments,
            "VAD errors": snapshot.vadErrors, "Inference errors": snapshot.inferenceErrors,
            "Last segment": `${snapshot.lastSegmentSeconds.toFixed(2)} s`,
            "Last inference": `${Math.round(snapshot.lastInferenceMs)} ms`,
          }).map(([label, value]) => <div className="contents" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </details>
    </main>
  );
}
