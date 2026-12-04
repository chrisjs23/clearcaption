"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { exportText } from "../../../lib/export-text";
import { transcriptText } from "../../../lib/transcripts/input";
import type { Transcript } from "../../../lib/transcripts/queries";
import { LibraryNav } from "../library-nav";

const fieldStyle = "w-full rounded border border-teal-900/50 bg-white px-3 py-2";
const buttonStyle = "rounded border border-teal-900 px-4 py-2 font-semibold disabled:opacity-60";

export function TranscriptDetail({ transcript, isOwner, isAdmin }: {
  transcript: Transcript;
  isOwner: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const deleting = useRef(false);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState({ title: transcript.title, content: transcript.content });
  const [title, setTitle] = useState(saved.title);
  const [content, setContent] = useState(saved.content);
  const [pending, setPending] = useState<"save" | "delete" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const dirty = title !== saved.title || content !== saved.content;
  const endpoint = `/api/transcripts/${transcript.id}`;

  useEffect(() => {
    if (!dirty) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!deleting.current) event.preventDefault();
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  function confirmLeave() {
    return !busy.current && (!dirty || window.confirm("Discard your unsaved changes?"));
  }

  function cancelEditing() {
    if (!confirmLeave()) return;
    setTitle(saved.title);
    setContent(saved.content);
    setEditing(false);
    setError("");
    heading.current?.focus();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy.current || !dirty) return;
    setMessage("");
    setError("");
    if (!transcriptText(title.trim(), 160) || !transcriptText(content, 100_000)) {
      setError("Enter a title of up to 160 characters and transcript text of up to 100,000 characters.");
      return;
    }
    busy.current = true;
    setPending("save");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), content }),
      });
      if (!response.ok) {
        setError(response.status === 401 ? "Your session expired. Export your edits before signing in again."
          : "Could not save your changes. Your edits are still here.");
        return;
      }
      setSaved({ title: title.trim(), content });
      setTitle(title.trim());
      setEditing(false);
      setMessage("Changes saved.");
      heading.current?.focus();
      router.refresh();
    } catch {
      setError("Could not reach the server. Your edits are still here.");
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  async function remove() {
    if (busy.current || !window.confirm("Delete this saved transcript?")) return;
    busy.current = true;
    setPending("delete");
    setMessage("");
    setError("");
    try {
      const response = await fetch(endpoint, { method: "DELETE" });
      if (response.ok) {
        deleting.current = true;
        window.location.replace("/transcripts?deleted=1");
        return;
      }
      setError("Could not delete this transcript. Reload your library to check its status.");
    } catch {
      setError("Could not reach the server. Reload your library to check the transcript’s status.");
    }
    busy.current = false;
    setPending(null);
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <LibraryNav isAdmin={isAdmin} confirmLeave={confirmLeave} />
      <h1 ref={heading} tabIndex={-1} className="mb-3 text-4xl font-semibold tracking-tight [overflow-wrap:anywhere]">{saved.title}</h1>
      <p className="text-sm">Saved <time dateTime={transcript.created_at}>{transcript.created_at.slice(0, 10)}</time>
        {" · Updated "}<time dateTime={transcript.updated_at}>{transcript.updated_at.slice(0, 10)}</time>
        {transcript.duration_seconds !== null && <> · {transcript.duration_seconds} s</>}
      </p>
      {!isOwner && <p className="mt-1 break-all text-sm">Read-only · Owner {transcript.owner_id}</p>}

      {editing ? (
        <form onSubmit={save} className="mt-7 grid gap-3">
          <label htmlFor="saved-title" className="font-semibold">Title</label>
          <input id="saved-title" className={fieldStyle} value={title} autoFocus
            disabled={Boolean(pending)} required onChange={e => setTitle(e.target.value)} />
          <label htmlFor="saved-content" className="font-semibold">Transcript text</label>
          <textarea id="saved-content" className={fieldStyle} rows={10} value={content}
            disabled={Boolean(pending)} required onChange={e => setContent(e.target.value)} />
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={buttonStyle} disabled={Boolean(pending) || !dirty}>
              {pending === "save" ? "Saving…" : "Save changes"}
            </button>
            <button type="button" className={buttonStyle} onClick={cancelEditing} disabled={Boolean(pending)}>Cancel editing</button>
          </div>
        </form>
      ) : <section aria-label="Transcript text" className="my-7 rounded border border-teal-900/25 bg-white p-5">
        <p className="whitespace-pre-wrap text-lg [overflow-wrap:anywhere]">{saved.content}</p>
      </section>}

      <div className="mt-4 flex flex-wrap gap-3">
        {isOwner && !editing && <button type="button" className={buttonStyle} disabled={Boolean(pending)}
          onClick={() => { setError(""); setMessage(""); setEditing(true); }}>Edit transcript</button>}
        <button type="button" className={buttonStyle} disabled={!content.trim()}
          onClick={() => exportText(title, content)}>Export .txt</button>
        {isOwner && !editing && <button type="button" disabled={Boolean(pending)} onClick={remove}
          className="rounded border border-red-800 px-4 py-2 font-semibold text-red-900 disabled:opacity-60">
          {pending === "delete" ? "Deleting…" : "Delete transcript"}
        </button>}
      </div>
      <p role="status" className="mt-3">{message}</p>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
