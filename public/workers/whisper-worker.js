import { env, pipeline } from "../vendor/whisper/transformers.min.js";

const revision = "ff4177021cc41f7db950912b73ea4fdf7d01d8e7";
// Transformers.js also probes configuration files before loading the pipeline.
env.remotePathTemplate = `{model}/resolve/${revision}/`;

const runtime = new URL("../vendor/whisper/", import.meta.url);
env.backends.onnx.wasm.wasmPaths = {
  mjs: new URL("ort-wasm-simd-threaded.asyncify.mjs", runtime).href,
  wasm: new URL("ort-wasm-simd-threaded.asyncify.wasm", runtime).href,
};

let model;

async function loadModel() {
  if (!self.navigator.gpu || !(await self.navigator.gpu.requestAdapter())) {
    throw new Error("WebGPU is unavailable. Use a browser and device with WebGPU enabled.");
  }
  return pipeline("automatic-speech-recognition", "onnx-community/whisper-tiny", {
    device: "webgpu",
    revision,
  });
}

function initializeModel() {
  model ??= loadModel().catch(error => {
    model = undefined;
    throw error;
  });
  return model;
}

self.onmessage = async ({ data: { id, type, audio, language } }) => {
  try {
    switch (type) {
      case "initialize":
        await initializeModel();
        self.postMessage({ id, type: "ready" });
        break;
      case "transcribe": {
        const transcriber = await initializeModel();
        const result = await transcriber(audio, { language, task: "transcribe" });
        self.postMessage({ id, type: "result", text: result.text });
        break;
      }
      default:
        throw new Error(`Unknown Whisper worker request: ${type}`);
    }
  } catch (error) {
    self.postMessage({ id, type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
