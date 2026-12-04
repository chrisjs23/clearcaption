import { copyFile, mkdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { createRequire } from "node:module";

async function publish(source, destination) {
  const path = `public/${destination}`;
  await mkdir(dirname(path), { recursive: true });
  await copyFile(source, path);
}

const model = "prototype/models/silero_vad.onnx";
const checksum = createHash("sha256").update(await readFile(model)).digest("hex");
if (checksum !== "2623a2953f6ff3d2c1e61740c6cdb7168133479b267dfef114a4a3cc5bdd788f") {
  throw new Error("Silero model differs from the verified v5.1.2 asset.");
}

await publish(model, "models/silero_vad.onnx");
await publish("prototype/pcm-processor.js", "worklets/pcm-processor.js");

const require = createRequire(import.meta.url);
const transformersEntry = require.resolve("@huggingface/transformers");
const whisperRequire = createRequire(transformersEntry);
const sileroDist = dirname(require.resolve("onnxruntime-web"));
const whisperDist = dirname(whisperRequire.resolve("onnxruntime-web"));
await publish(`${dirname(transformersEntry)}/transformers.min.js`, "vendor/whisper/transformers.min.js");
await publish(`${dirname(transformersEntry)}/../LICENSE`, "vendor/whisper/LICENSE.txt");
for (const extension of ["mjs", "wasm"]) {
  const silero = `ort-wasm-simd-threaded.${extension}`;
  const whisper = `ort-wasm-simd-threaded.asyncify.${extension}`;
  await publish(`${sileroDist}/${silero}`, `vendor/silero/${silero}`);
  await publish(`${whisperDist}/${whisper}`, `vendor/whisper/${whisper}`);
}
