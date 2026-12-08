"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranscription } from "../../hooks/use-transcription";
import { commonLanguages, defaultLanguage, otherLanguages, type LanguageCode } from "../../lib/transcription/languages";
import { SignOutButton } from "../sign-out-button";
import { CaptionPreferences, defaultPrefs, type Preferences } from "./caption-preferences";
import { DraftEditor, type DraftHandle } from "./draft-editor";
import { DictionaryLookup } from "./dictionary-lookup";

const sizes = { small: "text-base", medium: "text-xl", large: "text-3xl" };

export default function Workspace({ isAdmin, initialPreferences }: {
  isAdmin: boolean; initialPreferences: Preferences | null;
}) {
  const { snapshot, devices, start, stop } = useTranscription();
  const [device, setDevice] = useState("");
  const [language, setLanguage] = useState<LanguageCode>(defaultLanguage);
  const [prefs, setPrefs] = useState(initialPreferences ?? defaultPrefs);
  const [duration, setDuration] = useState<number | null>(null);
  const draft = useRef<DraftHandle>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const startedAt = useRef<number | null>(null);
  const listening = snapshot.status === "Listening";
  const live = listening || snapshot.status === "Finalizing";
  const editable = snapshot.status === "Stopped" || snapshot.status === "Error";
  const canStart = editable || snapshot.status === "Idle";
  const loss = snapshot.vadErrors + snapshot.inferenceErrors + snapshot.droppedFrames + snapshot.droppedSegments;
  const captionClass = sizes[prefs.caption_size] + (prefs.high_contrast ? " border-black bg-black text-white" : " border-teal-900/30 bg-white text-slate-900");

  useEffect(() => {
    if (listening) startedAt.current = performance.now();
  }, [listening]);

  useEffect(() => {
    const el = viewport.current;
    if (el && prefs.auto_scroll && live) el.scrollTop = el.scrollHeight;
  }, [snapshot.transcript, prefs.auto_scroll, prefs.caption_size, live]);

  useEffect(() => {
    if (canStart) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [canStart]);

  function toggle() {
    if (listening) {
      const startTime = startedAt.current;
      setDuration(startTime === null ? null : Math.round((performance.now() - startTime) / 1000));
      void stop();
    } else if (!draft.current?.isSaving() && (!draft.current?.hasUnsavedDraft() ||
      window.confirm("Start a new session and discard the current draft?"))) {
      void start(device, language);
    }
  }

  function confirmLeave() {
    if (draft.current?.isSaving()) return false;
    return (canStart && !draft.current?.hasUnsavedDraft()) || window.confirm("Leave this workspace and discard this session?");
  }
  function guardLink(event: { preventDefault: () => void }) {
    if (!confirmLeave()) event.preventDefault();
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <p className="font-semibold text-teal-800">ClearCaption</p>
        <nav aria-label="Account and workspace" className="flex flex-wrap items-center gap-4">
          <Link href="/transcripts" className="underline" onNavigate={guardLink}>My transcripts</Link>
          <Link href="/compatibility" className="underline" onNavigate={guardLink}>Browser compatibility</Link>
          {isAdmin && <Link href="/admin" className="underline" onNavigate={guardLink}>Administration</Link>}
          <SignOutButton confirmLeave={confirmLeave} />
        </nav>
      </header>
      <h1 className="text-4xl font-semibold tracking-tight">Live transcription</h1>
      <p className="my-4 max-w-xl leading-relaxed">
        Speech is processed on this device. The first session downloads Whisper from Hugging Face.
        Get participants’ consent before starting. Your draft stays in this tab until you save or export it.
      </p>
      <div className="my-2 flex flex-wrap items-end gap-3">
        <div className="max-w-full">
          <label className="mb-1 block font-semibold" htmlFor="microphone">Microphone</label>
          <select id="microphone" value={device} disabled={!canStart} onChange={e => setDevice(e.target.value)}
            className="max-w-full rounded border border-teal-900/40 bg-white px-3 py-2">
            <option value="">System default</option>
            {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
            {device && !devices.some(d => d.deviceId === device) && <option value={device}>Selected microphone unavailable</option>}
          </select>
        </div>
        <div>
          <label className="mb-1 block font-semibold" htmlFor="spoken-language">Spoken language</label>
          <select id="spoken-language" value={language} disabled={!canStart}
            onChange={e => setLanguage(e.target.value as LanguageCode)}
            className="max-w-full rounded border border-teal-900/40 bg-white px-3 py-2">
            <optgroup label="Common languages">
              {commonLanguages.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </optgroup>
            <optgroup label="Other languages">
              {otherLanguages.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </optgroup>
          </select>
        </div>
        <button type="button" disabled={!listening && !canStart} onClick={toggle}
          className="rounded-lg bg-teal-900 px-5 py-2 font-semibold text-white disabled:opacity-60">
          {listening ? "Stop transcription" : "Start transcription"}
        </button>
      </div>
      <p role="status" className="my-4">{snapshot.status}{snapshot.error && ` · ${snapshot.error}`}</p>
      <CaptionPreferences value={prefs} onChange={setPrefs} initiallyUnavailable={!initialPreferences} />
      <section aria-labelledby="caption-title" className="my-6">
        <h2 id="caption-title" className="mb-2 text-xl font-semibold">Captions</h2>
        {!editable && <div ref={viewport} role="region" aria-label="Live captions" tabIndex={0}
          className={`min-h-36 max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border p-5 leading-relaxed ${captionClass}`}>
          {live ? snapshot.transcript : ""}
        </div>}
        {!live && <DraftEditor ref={draft} transcript={snapshot.transcript} duration={duration} hidden={!editable} captionClass={captionClass} />}
      </section>
      {loss > 0 && <p role="alert">Some audio may not have been transcribed.</p>}
      <DictionaryLookup />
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
