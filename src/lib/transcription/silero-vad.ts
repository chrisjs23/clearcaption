import type * as Ort from "onnxruntime-web/wasm";

const SAMPLE_RATE = 16_000;
const FRAME_SIZE = 512;
const CONTEXT_SIZE = 64;
const STATE_SIZE = 2 * 1 * 128;

export class SileroVAD {
  private engine: { ort: typeof Ort; session: Ort.InferenceSession } | undefined;
  private state = new Float32Array(STATE_SIZE);
  private context = new Float32Array(CONTEXT_SIZE);

  async initialize(): Promise<void> {
    if (this.engine) return;
    const ort = await import("onnxruntime-web/wasm");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = new URL("/vendor/silero/", window.location.href).href;
    const session = await ort.InferenceSession.create("/models/silero_vad.onnx", {
      executionProviders: ["wasm"],
    });
    this.engine = { ort, session };
  }

  reset(): void {
    this.state.fill(0);
    this.context.fill(0);
  }

  async processFrame(frame: Float32Array): Promise<number> {
    if (!this.engine) throw new Error("Silero VAD is not initialized.");
    if (frame.length !== FRAME_SIZE) throw new Error("Expected 512 audio samples.");

    const { ort, session } = this.engine;
    const input = new Float32Array(CONTEXT_SIZE + FRAME_SIZE);
    input.set(this.context);
    input.set(frame, CONTEXT_SIZE);
    const result = await session.run({
      input: new ort.Tensor("float32", input, [1, input.length]),
      state: new ort.Tensor("float32", this.state, [2, 1, 128]),
      sr: new ort.Tensor("int64", BigInt64Array.of(BigInt(SAMPLE_RATE)), []),
    });

    const probability = Number(result.output.data[0]);
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new Error("Silero returned an invalid speech probability.");
    }
    this.state = new Float32Array(result.stateN.data as Float32Array);
    this.context.set(frame.subarray(FRAME_SIZE - CONTEXT_SIZE));
    return probability;
  }

  async dispose(): Promise<void> {
    const engine = this.engine;
    this.engine = undefined;
    this.reset();
    if (engine) await engine.session.release();
  }
}
