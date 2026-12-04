"use client";

import Link from "next/link";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { exportText } from "../../lib/export-text";
import { transcriptText } from "../../lib/transcripts/input";

export type DraftHandle = { hasUnsavedDraft: () => boolean; isSaving: () => boolean };
const secondary = "rounded-lg border border-teal-900/50 px-4 py-2 font-semibold disabled:opacity-50";

export function DraftEditor({ ref, transcript, duration, hidden, captionClass }: {
  ref: Ref<DraftHandle>; transcript: string; duration: number | null; hidden: boolean; captionClass: string;
}) {
  const [edited, setEdited] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [saved, setSaved] = useState<{ id: string; title: string; content: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestId = useRef<string | null>(null);
  const submitting = useRef(false);
  const content = edited ?? transcript;
  const matchesSaved = saved?.title === title.trim() && saved.content === content;
  const dirty = Boolean(content || title) && !matchesSaved;

  useImperativeHandle(ref, () => ({ hasUnsavedDraft: () => dirty, isSaving: () => submitting.current }), [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function clear() {
    if (!window.confirm("Clear this draft? Any saved copy stays in your library.")) return;
    setEdited("");
    setTitle("");
    setSaved(null);
    requestId.current = null;
    setError("");
    setNotice("Draft cleared.");
  }

  async function save() {
    if (submitting.current || matchesSaved) return;
    setError("");
    setNotice("");
    const cleanTitle = title.trim();
    if (!content.trim() || !cleanTitle) {
      setError("Enter a title and some transcript text to save.");
      return;
    }
    if (!transcriptText(cleanTitle, 160) || !transcriptText(content, 100_000)) {
      setError("Use valid text with up to 160 characters for the title and 100,000 for the transcript. You can still export the full draft.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      let id = saved?.id;
      const fields = { title: cleanTitle, content };
      const headers = { "Content-Type": "application/json" };
      let mustUpdate = Boolean(id);
      if (!id) {
        requestId.current ??= crypto.randomUUID();
        const response = await fetch("/api/transcripts", {
          method: "POST", headers,
          body: JSON.stringify({ ...fields, duration_seconds: duration, request_id: requestId.current }),
        });
        const result = await response.json();
        // A lost first response can leave an existing copy while the user keeps editing.
        mustUpdate = response.status === 409 && typeof result.id === "string";
        if ((!response.ok && !mustUpdate) || typeof result.id !== "string") throw new Error();
        id = result.id as string;
      }
      if (mustUpdate) {
        const response = await fetch("/api/transcripts/" + id, {
          method: "PATCH", headers, body: JSON.stringify(fields),
        });
        if (!response.ok) throw new Error();
      }
      setSaved({ id, ...fields });
      setNotice("Transcript saved.");
    } catch {
      setError("Could not confirm the save. Your draft is still here. Try saving again or export a text file.");
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  function editText(value: string) {
    setEdited(value); setNotice(""); setError("");
  }

  return (
    <div hidden={hidden} className="mt-5">
      <label htmlFor="draft-content" className="block font-semibold">Draft text</label>
      <textarea id="draft-content" rows={7} value={content} disabled={busy}
        className={`mt-2 w-full rounded-lg border p-4 leading-relaxed ${captionClass}`}
        onChange={e => editText(e.target.value)} />
      <label htmlFor="draft-title" className="mt-3 block font-semibold">Title <span className="font-normal">(required to save)</span></label>
      <input id="draft-title" value={title} disabled={busy} className="my-2 w-full rounded border border-teal-900/40 bg-white px-3 py-2"
        onChange={e => { setTitle(e.target.value); setNotice(""); setError(""); }} />
      <p id="save-disclosure" className="my-2">Saving stores this text in your account on Supabase, where authorized administrators can read it. Export downloads a text file directly from this browser.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" aria-describedby="save-disclosure" disabled={busy || matchesSaved}
          className="rounded-lg bg-teal-900 px-4 py-2 font-semibold text-white disabled:opacity-50" onClick={save}>
          {busy ? "Saving…" : saved ? "Save changes" : "Save transcript"}
        </button>
        <button type="button" className={secondary} disabled={!content} onClick={() => {
          exportText(title, content); setNotice("Text file exported.");
        }}>Export .txt</button>
        <button type="button" className={secondary} disabled={busy || !(title || content)} onClick={clear}>Clear draft</button>
      </div>
      {error && <p className="mt-2" role="alert">{error}</p>}
      <p className="mt-2" role="status">{notice}</p>
      {saved && matchesSaved && <Link href={`/transcripts/${saved.id}`} className="underline">Open saved transcript</Link>}
    </div>
  );
}
