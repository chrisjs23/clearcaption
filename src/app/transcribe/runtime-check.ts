export async function checkWorklet() {
  const context = new AudioContext({ sampleRate: 16_000 });
  try {
    if (context.sampleRate !== 16_000) throw new Error("16 kHz audio is unavailable.");
    await context.audioWorklet.addModule("/worklets/pcm-processor.js");
    const node = new AudioWorkletNode(context, "pcm-processor");
    node.port.close();
    node.disconnect();
  } finally {
    await context.close();
  }
}

export async function checkSilero() {
  const ort = await import("onnxruntime-web/wasm");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = new URL("/vendor/silero/", window.location.href).href;
  const session = await ort.InferenceSession.create("/models/silero_vad.onnx", {
    executionProviders: ["wasm"],
  });
  try {
    // One silent 512-sample frame, preceded by the initial 64-sample context.
    const result = await session.run({
      input: new ort.Tensor("float32", new Float32Array(576), [1, 576]),
      state: new ort.Tensor("float32", new Float32Array(256), [2, 1, 128]),
      sr: new ort.Tensor("int64", BigInt64Array.of(16_000n), []),
    });
    const probability = Number(result.output.data[0]);
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new Error("Silero returned an invalid speech probability.");
    }
    return probability;
  } finally {
    await session.release();
  }
}

export async function checkWhisper(signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = new Worker("/workers/whisper-check.js", { type: "module" });
  let cancel: (() => void) | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      timeout = setTimeout(() => reject(new Error("Whisper initialization timed out after five minutes.")), 300_000);
      worker.onmessage = ({ data }) => {
        if (data.type === "ready") resolve();
        else reject(new Error(data.message || "Unexpected Whisper worker response."));
      };
      worker.onerror = (event) => reject(new Error(event.message || "Whisper worker could not load."));
      worker.onmessageerror = () => reject(new Error("Whisper worker response could not be read."));
      worker.postMessage({ type: "initialize" });
    });
  } finally {
    clearTimeout(timeout);
    if (cancel) signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}
