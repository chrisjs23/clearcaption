import { env, pipeline } from "../vendor/whisper/transformers.min.js";

const revision = "794207fec2761281fe63a23a94b7e9f53a4efbc1";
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
  return pipeline("automatic-speech-recognition", "onnx-community/whisper-tiny.en", {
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

self.onmessage = async ({ data: { id, type, audio } }) => {
  try {
    switch (type) {
      case "initialize":
        await initializeModel();
        self.postMessage({ id, type: "ready" });
        break;
      case "transcribe": {
        const transcriber = await initializeModel();
        const result = await transcriber(audio);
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
