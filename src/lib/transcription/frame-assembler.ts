export const SAMPLE_RATE = 16_000;
export const FRAME_SIZE = 512;

export class FrameAssembler {
  private readonly onFrame: (frame: Float32Array<ArrayBuffer>) => void;
  private frame = new Float32Array(FRAME_SIZE);
  private offset = 0;

  constructor(onFrame: (frame: Float32Array<ArrayBuffer>) => void) {
    this.onFrame = onFrame;
  }

  push(samples: Float32Array): void {
    let offset = 0;
    while (offset < samples.length) {
      const count = Math.min(FRAME_SIZE - this.offset, samples.length - offset);
      this.frame.set(samples.subarray(offset, offset + count), this.offset);
      this.offset += count;
      offset += count;
      if (this.offset === FRAME_SIZE) {
        this.emitFrame();
      }
    }
  }

  flush(): void {
    if (this.offset > 0) {
      this.emitFrame();
    }
  }

  private emitFrame(): void {
    const frame = this.frame;
    this.frame = new Float32Array(FRAME_SIZE);
    this.offset = 0;
    this.onFrame(frame);
  }
}
