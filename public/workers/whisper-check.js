import { env, pipeline } from "../vendor/whisper/transformers.min.js";

const revision = "794207fec2761281fe63a23a94b7e9f53a4efbc1";
// Transformers.js also probes configuration files before loading the pipeline.
env.remotePathTemplate = `{model}/resolve/${revision}/`;

const runtime = new URL("../vendor/whisper/", import.meta.url);
env.backends.onnx.wasm.wasmPaths = {
  mjs: new URL("ort-wasm-simd-threaded.asyncify.mjs", runtime).href,
  wasm: new URL("ort-wasm-simd-threaded.asyncify.wasm", runtime).href,
};

self.onmessage = async () => {
  try {
    if (!self.navigator.gpu || !(await self.navigator.gpu.requestAdapter())) {
      throw new Error("WebGPU is unavailable. Use a browser and device with WebGPU enabled.");
    }
    await pipeline("automatic-speech-recognition", "onnx-community/whisper-tiny.en", {
      device: "webgpu",
      revision,
    });
    self.postMessage({ type: "ready" });
  } catch (error) {
    self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
