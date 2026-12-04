import { FrameAssembler, SAMPLE_RATE } from "./frame-assembler.ts";
import { SpeechSegmenter } from "./speech-segmenter.ts";

export interface FrameDetector {
  processFrame(frame: Float32Array): Promise<number>;
  reset(): void;
}

export const emptySession = {
  transcript: "", pendingFrames: 0, droppedFrames: 0, vadErrors: 0,
  pendingSegments: 0, droppedSegments: 0, completedSegments: 0, inferenceErrors: 0,
  lastInferenceMs: 0, lastSegmentSeconds: 0,
};

export class SessionPipeline {
  readonly stats = { ...emptySession };
  private readonly frames: FrameAssembler;
  private readonly segmenter: SpeechSegmenter;
  private readonly vad: FrameDetector;
  private readonly transcribe: (segment: Float32Array) => Promise<string>;
  private readonly changed: () => void;
  private vadQueue = Promise.resolve();
  private whisperQueue = Promise.resolve();
  private gap = false;
  private accepting = true;
  private discarded = false;

  constructor(vad: FrameDetector, transcribe: (segment: Float32Array) => Promise<string>, changed: () => void) {
    this.vad = vad;
    this.transcribe = transcribe;
    this.changed = changed;
    this.segmenter = new SpeechSegmenter({}, audio => this.enqueueSegment(audio));
    this.frames = new FrameAssembler(frame => this.enqueueFrame(frame));
  }

  push(samples: Float32Array) {
    if (this.accepting) this.frames.push(samples);
  }

  private enqueueFrame(frame: Float32Array) {
    const stats = this.stats;
    if (stats.pendingFrames >= 160) {
      stats.droppedFrames++;
      this.gap = true;
      this.changed();
      return;
    }
    const gapBefore = this.gap;
    this.gap = false;
    stats.pendingFrames++;
    this.changed();
    this.vadQueue = this.vadQueue.then(async () => {
      try {
        if (this.discarded) return;
        if (gapBefore) {
          this.segmenter.flush();
          this.vad.reset();
        }
        const probability = await this.vad.processFrame(frame);
        if (!this.discarded) this.segmenter.processFrame(frame, probability);
      } catch {
        if (!this.discarded) {
          stats.vadErrors++;
          this.segmenter.flush();
          this.vad.reset();
        }
      } finally {
        stats.pendingFrames--;
        this.changed();
      }
    });
  }

  private enqueueSegment(segment: Float32Array) {
    const stats = this.stats;
    if (stats.pendingSegments >= 3) {
      stats.droppedSegments++;
      this.changed();
      return;
    }
    stats.pendingSegments++;
    this.changed();
    this.whisperQueue = this.whisperQueue.then(async () => {
      try {
        if (this.discarded) return;
        const start = performance.now();
        const duration = segment.length / SAMPLE_RATE;
        const text = (await this.transcribe(segment)).trim();
        if (this.discarded) return;
        stats.lastInferenceMs = performance.now() - start;
        stats.lastSegmentSeconds = duration;
        if (text) this.append(text);
        stats.completedSegments++;
      } catch {
        if (!this.discarded) {
          stats.inferenceErrors++;
          this.append("[Transcription error]");
        }
      } finally {
        stats.pendingSegments--;
        this.changed();
      }
    });
  }

  private append(text: string) {
    this.stats.transcript = this.stats.transcript ? `${this.stats.transcript} ${text}` : text;
  }

  async finish() {
    this.accepting = false;
    await this.vadQueue;
    // Free a Whisper slot before processing the padded tail or flushing speech.
    await this.whisperQueue;
    if (this.discarded) return;
    this.frames.flush();
    await this.vadQueue;
    if (!this.discarded) this.segmenter.flush();
    await this.whisperQueue;
  }

  async discard() {
    this.accepting = false;
    this.discarded = true;
    await this.vadQueue;
    await this.whisperQueue;
  }
}
