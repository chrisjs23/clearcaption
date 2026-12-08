import { defaultLanguage, type LanguageCode } from "./languages.ts";
import { emptySession, SessionPipeline, type FrameDetector } from "./session-pipeline.ts";

type Status = "Idle" | "Loading Whisper" | "Loading Silero" | "Opening microphone" | "Listening" | "Finalizing" | "Stopped" | "Error";
export interface EngineSnapshot extends Readonly<typeof emptySession> { status: Status; error: string }
export const initialSnapshot: EngineSnapshot = { ...emptySession, status: "Idle", error: "" };

interface Capture { stop(): Promise<void> }
interface Dependencies {
  vad: FrameDetector & { initialize(): Promise<void>; dispose(): Promise<void> };
  whisper: { initialize(): Promise<void>; transcribe(audio: Float32Array, language: LanguageCode): Promise<string>; dispose(): void };
  openCapture(device: string, receive: (audio: Float32Array) => void, signal: AbortSignal): Promise<Capture>;
}

export class TranscriptionEngine {
  private readonly deps: Dependencies;
  private readonly notify: (snapshot: EngineSnapshot) => void;
  private readonly lifetime = new AbortController();
  private snapshot = initialSnapshot;
  private capture?: Capture;
  private session?: SessionPipeline;
  private vadReady?: Promise<void>;
  private starting?: Promise<void>;
  private stopping?: Promise<void>;
  private disposal?: Promise<void>;

  constructor(deps: Dependencies, notify: (snapshot: EngineSnapshot) => void) {
    this.deps = deps;
    this.notify = notify;
  }

  private publish(update: Partial<EngineSnapshot>) {
    if (this.lifetime.signal.aborted) return;
    this.snapshot = { ...this.snapshot, ...update };
    this.notify(this.snapshot);
  }

  start(device = "", language: LanguageCode = defaultLanguage) {
    if (this.starting) return this.starting;
    if (this.capture || this.stopping || this.lifetime.signal.aborted) return Promise.resolve();
    this.starting = this.open(device, language).finally(() => { this.starting = undefined; });
    return this.starting;
  }

  private async open(device: string, language: LanguageCode) {
    const { vad, whisper, openCapture } = this.deps;
    const signal = this.lifetime.signal;
    try {
      this.publish({ status: "Loading Whisper", error: "" });
      await whisper.initialize();
      signal.throwIfAborted();
      this.publish({ status: "Loading Silero" });
      this.vadReady = vad.initialize();
      await this.vadReady;
      signal.throwIfAborted();
      vad.reset();
      const session = new SessionPipeline(vad, audio => whisper.transcribe(audio, language), () => {
        if (this.session === session && this.capture) this.publish(session.stats);
      });
      this.session = session;
      this.publish({ status: "Opening microphone" });
      const capture = await openCapture(device, samples => session.push(samples), signal);
      if (signal.aborted) {
        await capture.stop();
        return;
      }
      this.capture = capture;
      // Replace the prior draft only once the new microphone session is live.
      this.publish({ ...session.stats, status: "Listening" });
    } catch (error) {
      await this.session?.discard();
      this.session = undefined;
      this.publish({ status: "Error", error: describe(error) });
    }
  }

  stop() {
    if (this.stopping) return this.stopping;
    if (!this.capture || !this.session || this.lifetime.signal.aborted) return Promise.resolve();
    this.stopping = this.finalize(this.capture, this.session).finally(() => { this.stopping = undefined; });
    return this.stopping;
  }

  private async finalize(capture: Capture, session: SessionPipeline) {
    this.publish({ status: "Finalizing" });
    let error = "";
    try {
      await capture.stop();
    } catch (cause) {
      error = describe(cause);
    }
    try {
      await session.finish();
    } catch (cause) {
      error = describe(cause);
    }
    this.capture = undefined;
    this.session = undefined;
    this.publish({ ...session.stats, status: error ? "Error" : "Stopped", error });
  }

  dispose() {
    if (!this.disposal) this.disposal = this.release();
    return this.disposal;
  }

  private async release() {
    this.lifetime.abort();
    const drained = this.session?.discard();
    this.deps.whisper.dispose();
    try {
      if (this.stopping) await this.stopping;
      else await this.capture?.stop();
    } finally {
      await drained;
      // A permission prompt can outlive the route. Only VAD initialization and
      // active VAD frames need to settle before its session can be released.
      await this.vadReady?.catch(() => {});
      await this.deps.vad.dispose();
      this.capture = undefined;
      this.session = undefined;
    }
  }
}

function describe(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
