// Windows filenames reserve punctuation and device names even with a .txt extension.
export function textFilename(title: string) {
  const normalized = title.normalize("NFC").replace(/[<>:"/\\|?*]/g, "-")
    .replace(/[\p{Cc}\p{Cf}]/gu, "").trim().replace(/^\.+/, "").replace(/\.txt$/i, "");
  let stem = Array.from(normalized).slice(0, 60).join("").replace(/[. ]+$/, "");
  if (!stem) stem = "transcript";
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(stem)) stem = "_" + stem;
  return stem + ".txt";
}

export function exportText(title: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = textFilename(title);
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
