const ort = globalThis.ort;

ort.env.wasm.numThreads = 1;

ort.env.wasm.wasmPaths =
    "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";

const SAMPLE_RATE = 16000;
const FRAME_SIZE = 512;
const CONTEXT_SIZE = 64;

export class SileroVAD {

    constructor() {
        this.session = null;
        this.reset();
    }

    async initialize() {
        if (this.session) return;

        this.session = await ort.InferenceSession.create(
            "./models/silero_vad.onnx",
            {
                executionProviders: ["wasm"]
            }
        );
    }

    reset() {
        this.state = new Float32Array(2 * 1 * 128);

        this.context = new Float32Array(CONTEXT_SIZE);
    }

    async processFrame(frame) {
        if (!this.session) {
            throw new Error("Silero VAD is not initialized");
        }

        if (frame.length !== FRAME_SIZE) {
            throw new Error("Expected 512 audio samples");
        }

        const input = new Float32Array(
            CONTEXT_SIZE + FRAME_SIZE
        );

        input.set(this.context, 0);
        input.set(frame, CONTEXT_SIZE);

        const feeds = {
            input: new ort.Tensor(
                "float32",
                input,
                [1, CONTEXT_SIZE + FRAME_SIZE]
            ),

            state: new ort.Tensor(
                "float32",
                this.state,
                [2, 1, 128]
            ),

            sr: new ort.Tensor(
                "int64",
                BigInt64Array.of(BigInt(SAMPLE_RATE)),
                []
            )
        };

        const result = await this.session.run(feeds);

        this.state = new Float32Array(
            result.stateN.data
        );

        this.context.set(
            frame.subarray(FRAME_SIZE - CONTEXT_SIZE)
        );

        return result.output.data[0];
    }

    async analyzeSegment(
        samples,
        threshold = 0.5,
        minSpeechMs = 96
    ) {
        // Treat each Whisper window independently.
        this.reset();

        let speechSamples = 0;
        let peakProbability = 0;

        for (
            let offset = 0;
            offset < samples.length;
            offset += FRAME_SIZE
        ) {
            const frame = new Float32Array(FRAME_SIZE);

            const source = samples.subarray(
                offset,
                offset + FRAME_SIZE
            );

            frame.set(source);

            const probability =
                await this.processFrame(frame);

            peakProbability = Math.max(
                peakProbability,
                probability
            );

            if (probability >= threshold) {
                speechSamples += source.length;
            }
        }

        const speechMs =
            speechSamples / SAMPLE_RATE * 1000;

        return {
            containsSpeech: speechMs >= minSpeechMs,
            speechMs,
            peakProbability
        };
    }
}