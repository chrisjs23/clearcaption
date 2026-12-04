"use client";

import Image from "next/image";
import { useRef, useState, type FormEvent } from "react";
import { normalizeDictionaryWord } from "../../lib/dictionary/word";

export function DictionaryLookup() {
  const [word, setWord] = useState("");
  const [message, setMessage] = useState("");
  const [definitions, setDefinitions] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  async function lookUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const query = normalizeDictionaryWord(word);
    setDefinitions([]);
    if (!query) {
      setMessage("Enter one word of up to 64 characters.");
      return;
    }
    inFlight.current = true;
    setPending(true);
    setMessage("Looking up your word…");
    try {
      const response = await fetch("/api/dictionary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: query }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(typeof result.error === "string" ? result.error : "The dictionary is unavailable. Try again later.");
        return;
      }
      if (!Array.isArray(result.definitions) || !result.definitions.every((item: unknown) => typeof item === "string")) {
        throw new Error("Invalid dictionary response");
      }
      setDefinitions(result.definitions);
      setMessage(result.definitions.length ? `Definitions for “${query}”` : `No definition found for “${query}”.`);
    } catch {
      setMessage("The dictionary is unavailable. Try again later.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <details className="my-5 rounded-lg border border-teal-900/25 bg-white p-4">
      <summary className="cursor-pointer font-semibold">Dictionary lookup</summary>
      <div className="my-3 flex items-center gap-3">
        <Image src="/merriam-webster.png" alt="" width={50} height={50} unoptimized className="shrink-0" />
        <p className="font-semibold">Merriam-Webster’s Learner’s Dictionary with Audio</p>
      </div>
      <p id="lookup-disclosure" className="mb-3">Choosing Look up sends only the word you enter to Merriam-Webster Inc. for a definition.</p>
      <form method="post" onSubmit={lookUp}>
        <label htmlFor="dictionary-word" className="block font-semibold">Word</label>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <input id="dictionary-word" type="text" value={word} autoComplete="off" spellCheck={false} readOnly={pending}
            aria-describedby="lookup-disclosure" className="min-w-0 grow rounded border border-teal-900/40 px-3 py-2"
            onChange={event => { setWord(event.target.value); setMessage(""); setDefinitions([]); }} />
          <button type="submit" disabled={pending} aria-describedby="lookup-disclosure"
            className="rounded-lg bg-teal-900 px-4 py-2 font-semibold text-white disabled:opacity-60">Look up</button>
        </div>
      </form>
      <p role="status" className="mt-2">{message}</p>
      {definitions.length > 0 && (
        <ol aria-label="Dictionary definitions" className="mt-2 list-decimal space-y-1 pl-6">
          {definitions.map((definition, index) => <li key={index}>{definition}</li>)}
        </ol>
      )}
    </details>
  );
}
