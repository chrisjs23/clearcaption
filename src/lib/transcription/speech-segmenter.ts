import { FRAME_SIZE, SAMPLE_RATE } from "./frame-assembler.ts";

const FRAME_MS = FRAME_SIZE / SAMPLE_RATE * 1000;
const DEFAULT_CONFIG = {
  activationThreshold: 0.5,
  deactivationThreshold: 0.35,
  preSpeechMs: 320,
  silenceMs: 512,
  minSpeechMs: 96,
  maxSegmentMs: 5000,
  postSpeechMs: 160,
};

export type SpeechSegmenterConfig = Partial<typeof DEFAULT_CONFIG>;
export type SegmentReason = "silence" | "max-duration" | "flush";
export type SegmentMetadata = { reason: SegmentReason; durationMs: number };

type SegmentHandler = (audio: Float32Array<ArrayBuffer>, metadata: SegmentMetadata) => void;

export class SpeechSegmenter {
  private readonly config: typeof DEFAULT_CONFIG;
  private readonly onSegment: SegmentHandler;
  private readonly preFrames: number;
  private readonly endFrames: number;
  private readonly minFrames: number;
  private readonly maxFrames: number;
  private readonly postFrames: number;
  private active = false;
  private preRoll: Float32Array[] = [];
  private frames: Float32Array[] = [];
  private speechFrames = 0;
  private quietFrames = 0;
  private continuation = false;

  constructor(config: SpeechSegmenterConfig, onSegment: SegmentHandler) {
    const c = { ...DEFAULT_CONFIG, ...config };
    if (
      typeof onSegment !== "function" ||
      !Number.isFinite(c.activationThreshold) ||
      !Number.isFinite(c.deactivationThreshold) ||
      c.deactivationThreshold < 0 ||
      c.activationThreshold > 1 ||
      c.deactivationThreshold >= c.activationThreshold ||
      ![c.preSpeechMs, c.silenceMs, c.minSpeechMs, c.maxSegmentMs, c.postSpeechMs]
        .every((ms) => Number.isFinite(ms) && ms >= 0)
    ) {
      throw new Error("Invalid speech segmenter configuration");
    }

    this.config = c;
    this.onSegment = onSegment;

    // Round minimum durations up and the hard limit down.
    this.preFrames = Math.ceil(c.preSpeechMs / FRAME_MS);
    this.endFrames = Math.max(1, Math.ceil(c.silenceMs / FRAME_MS));
    this.minFrames = Math.max(1, Math.ceil(c.minSpeechMs / FRAME_MS));
    this.maxFrames = Math.floor(c.maxSegmentMs / FRAME_MS);
    this.postFrames = Math.ceil(c.postSpeechMs / FRAME_MS);
    if (this.maxFrames < this.preFrames + this.minFrames || this.postFrames > this.endFrames) {
      throw new Error("Incompatible speech segment durations");
    }
  }

  reset(): void {
    this.active = false;
    this.preRoll = [];
    this.frames = [];
    this.speechFrames = 0;
    this.quietFrames = 0;
    this.continuation = false;
  }

  processFrame(frame: Float32Array, probability: number): void {
    if (!(frame instanceof Float32Array) || frame.length !== FRAME_SIZE) {
      throw new Error("Expected a 512-sample Float32Array");
    }
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new Error("Invalid speech probability");
    }

    // The caller may reuse its input buffer.
    const audio = frame.slice();
    if (!this.active) {
      if (probability < this.config.activationThreshold) {
        this.remember(audio);
        return;
      }

      this.active = true;
      this.frames = this.preRoll;
      this.preRoll = [];
    }

    this.frames.push(audio);
    if (probability >= this.config.deactivationThreshold) {
      this.speechFrames++;
      this.quietFrames = 0;
    } else {
      this.quietFrames++;
    }

    if (this.quietFrames >= this.endFrames) {
      this.finishUtterance("silence");
    } else if (this.frames.length >= this.maxFrames) {
      this.splitAtLimit();
    }
  }

  flush(): void {
    if (this.active) {
      this.finishUtterance("flush");
    } else {
      this.reset();
    }
  }

  private remember(frame: Float32Array): void {
    if (this.preFrames === 0) return;

    this.preRoll.push(frame);
    if (this.preRoll.length > this.preFrames) {
      this.preRoll.shift();
    }
  }

  private hasEnoughSpeech(): boolean {
    // After a forced split, even a short continuation may contain a real word.
    return this.speechFrames >= (this.continuation ? 1 : this.minFrames);
  }

  private finishUtterance(reason: "silence" | "flush"): void {
    const valid = this.hasEnoughSpeech();
    const trim = Math.min(this.frames.length, Math.max(0, this.quietFrames - this.postFrames));
    const end = this.frames.length - trim;
    const segment = valid ? this.frames.slice(0, end) : [];
    const unused = valid ? this.frames.slice(end) : this.frames;

    this.reset();

    // Reuse only the frames that were not emitted, so segments do not overlap.
    if (reason === "silence") {
      for (const frame of unused) {
        this.remember(frame);
      }
    }
    if (segment.length > 0) {
      this.emit(segment, reason);
    }
  }

  private splitAtLimit(): void {
    const valid = this.hasEnoughSpeech();
    const segment = this.frames;

    // Preserve the active state and pause counter across a forced boundary.
    this.frames = [];
    this.speechFrames = 0;
    this.continuation = this.continuation || valid;

    if (valid) {
      this.emit(segment, "max-duration");
    }
  }

  private emit(frames: Float32Array[], reason: SegmentReason): void {
    const audio = new Float32Array(frames.length * FRAME_SIZE);
    let offset = 0;
    for (const frame of frames) {
      audio.set(frame, offset);
      offset += FRAME_SIZE;
    }
    this.onSegment(audio, { reason, durationMs: frames.length * FRAME_MS });
  }
}
