"use client";

import { useState } from "react";

export type Preferences = {
  caption_size: "small" | "medium" | "large";
  high_contrast: boolean;
  auto_scroll: boolean;
};

export const defaultPrefs: Preferences = { caption_size: "medium", high_contrast: false, auto_scroll: true };

export function CaptionPreferences({ value, onChange, initiallyUnavailable }: {
  value: Preferences;
  onChange: (prefs: Preferences) => void;
  initiallyUnavailable: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(initiallyUnavailable ? "Your saved preferences could not be loaded. Using defaults." : "");
  const [error, setError] = useState(initiallyUnavailable);

  function update(patch: Partial<Preferences>) {
    onChange({ ...value, ...patch });
    setMessage("Preferences changed in this workspace.");
    setError(false);
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/preferences", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
      });
      if (!response.ok) throw new Error();
      setError(false);
      setMessage("Preferences saved.");
    } catch {
      setError(true);
      setMessage("Could not save preferences. Your selections still apply in this workspace. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="my-5 rounded-lg border border-teal-900/25 bg-white p-4">
      <summary className="cursor-pointer font-semibold">Caption preferences</summary>
      <fieldset disabled={busy} className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
        <legend className="sr-only">Caption preferences</legend>
        <label className="flex items-center gap-2">Caption size
          <select className="rounded border border-teal-900/40 p-1" value={value.caption_size}
            onChange={event => update({ caption_size: event.target.value as Preferences["caption_size"] })}>
            <option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option>
          </select>
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={value.high_contrast}
          onChange={event => update({ high_contrast: event.target.checked })} />High contrast</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={value.auto_scroll}
          onChange={event => update({ auto_scroll: event.target.checked })} />Auto-scroll captions</label>
        <button type="button" className="rounded border border-teal-900/60 px-3 py-1" onClick={save}>
          {busy ? "Saving preferences…" : "Save preferences"}
        </button>
      </fieldset>
      {message && <p className="mt-2" role={error ? "alert" : "status"}>{message}</p>}
    </details>
  );
}
