
const SAMPLE_RATE = 16000;
const FRAME_SIZE = 512;
const FRAME_MS = FRAME_SIZE / SAMPLE_RATE * 1000;

const DEFAULT_CONFIG = {
    activationThreshold: 0.5,
    deactivationThreshold: 0.35,
    preSpeechMs: 320,
    silenceMs: 512,
    minSpeechMs: 96,
    maxSegmentMs: 5000,
    postSpeechMs: 160
};

export class SpeechSegmenter {
    constructor(config, onSegment) {
        this.config = { ...DEFAULT_CONFIG, ...config };
        this.onSegment = onSegment;

        const c = this.config;

        if (
            typeof onSegment !== "function" ||
            !Number.isFinite(c.activationThreshold) ||
            !Number.isFinite(c.deactivationThreshold) ||
            c.deactivationThreshold < 0 ||
            c.activationThreshold > 1 ||
            c.deactivationThreshold >= c.activationThreshold ||
            ![
                c.preSpeechMs,
                c.silenceMs,
                c.minSpeechMs,
                c.maxSegmentMs,
                c.postSpeechMs
            ].every(ms => Number.isFinite(ms) && ms >= 0)
        ) {
            throw new Error(
                "Invalid speech segmenter configuration"
            );
        }

        // Round minimum durations up and the hard limit down.

        this.preFrames = Math.ceil(
            c.preSpeechMs / FRAME_MS
        );

        this.endFrames = Math.max(
            1, Math.ceil(c.silenceMs / FRAME_MS)
        );

        this.minFrames = Math.max(
            1, Math.ceil(c.minSpeechMs / FRAME_MS)
        );

        this.maxFrames = Math.floor(
            c.maxSegmentMs / FRAME_MS
        );

        this.postFrames = Math.ceil(
            c.postSpeechMs / FRAME_MS
        );

        if (
            this.maxFrames < this.preFrames + this.minFrames ||
            this.postFrames > this.endFrames
        ) {
            throw new Error(
                "Incompatible speech segment durations"
            );
        }

        this.reset();
    }


    // RESET SESSION STATE

    reset() {
        this.active = false;
        this.preRoll = [];
        this.frames = [];
        this.speechFrames = 0;
        this.quietFrames = 0;
        this.continuation = false;
    }


    // PROCESS INCOMING AUDIO FRAME

    processFrame(frame, probability) {
        if (
            !(frame instanceof Float32Array) ||
            frame.length !== FRAME_SIZE
        ) {
            throw new Error(
                "Expected a 512-sample Float32Array"
            );
        }

        if (
            !Number.isFinite(probability) ||
            probability < 0 ||
            probability > 1
        ) {
            throw new Error("Invalid speech probability");
        }

        // Own a copy: the caller may reuse its input buffer.

        const audio = frame.slice();

        // Check for speech onset.

        if (!this.active) {
            if (
                probability <
                this.config.activationThreshold
            ) {
                this.remember(audio);
                return;
            }

            // Speech detected: preserve preceding audio.

            this.active = true;
            this.frames = this.preRoll;
            this.preRoll = [];
        }

        // Accumulate incoming audio.

        this.frames.push(audio);

        // Hysteresis: once active, use the lower threshold.

        if (
            probability >=
            this.config.deactivationThreshold
        ) {
            this.speechFrames++;
            this.quietFrames = 0;
        } else {
            this.quietFrames++;
        }

        // Finalize at a natural pause.

        if (this.quietFrames >= this.endFrames) {
            this.finishUtterance("silence");

        // Alternatively, enforce maximum duration.

        } else if (this.frames.length >= this.maxFrames) {
            this.splitAtLimit();
        }
    }


    // MAINTAIN PRE-SPEECH BUFFER

    remember(frame) {
        if (this.preFrames === 0) return;

        this.preRoll.push(frame);

        if (this.preRoll.length > this.preFrames) {
            this.preRoll.shift();
        }
    }


    // VALIDATE SPEECH DURATION

    hasEnoughSpeech() {
        // After a forced split, even a short continuation
        // may contain a real word.

        return this.speechFrames >= (
            this.continuation ? 1 : this.minFrames
        );
    }


    // FINALIZE AN UTTERANCE

    finishUtterance(reason) {
        const valid = this.hasEnoughSpeech();

        // Retain a little trailing silence, but not
        // the entire detection pause.

        const trim = Math.min(
            this.frames.length,
            Math.max(
                0,
                this.quietFrames - this.postFrames
            )
        );

        const end = this.frames.length - trim;

        const segment = valid
            ? this.frames.slice(0, end)
            : [];

        const unused = valid
            ? this.frames.slice(end)
            : this.frames;

        this.reset();

        // Keep only audio not already emitted,
        // avoiding deliberate overlap.

        if (reason === "silence") {
            for (const frame of unused) {
                this.remember(frame);
            }
        }

        if (segment.length > 0) {
            this.emit(segment, reason);
        }
    }


    // HANDLE MAXIMUM SEGMENT DURATION

    splitAtLimit() {
        const valid = this.hasEnoughSpeech();

        const segment = this.frames;

        const wasContinuation = this.continuation;

        // Do not reset the speech state or pause counter
        // at a forced boundary. The next frame may be
        // part of the same utterance.

        this.frames = [];
        this.speechFrames = 0;

        this.continuation = wasContinuation || valid;

        if (valid) {
            this.emit(segment, "max-duration");
        }
    }


    // EMIT COMPLETED AUDIO SEGMENT

    emit(frames, reason) {
        const audio = new Float32Array(
            frames.length * FRAME_SIZE
        );

        let offset = 0;

        for (const frame of frames) {
            audio.set(frame, offset);
            offset += FRAME_SIZE;
        }

        this.onSegment(audio, {
            reason,
            durationMs: frames.length * FRAME_MS
        });
    }


    // FINALIZE REMAINING SPEECH ON STOP

    flush() {
        if (this.active) {
            this.finishUtterance("flush");
        } else {
            this.reset();
        }
    }
}
