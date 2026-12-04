
import { pipeline } from
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";


// MODEL CONFIGURATION

const MODEL_ID = "onnx-community/whisper-tiny.en";
const DEVICE = "webgpu";

let modelPromise = null;


// MODEL INITIALIZATION

async function initializeModel() {
    if (!modelPromise) {
        modelPromise = pipeline(
            "automatic-speech-recognition",
            MODEL_ID,
            {
                device: DEVICE
            }
        );
    }

    try {
        return await modelPromise;

    } catch (error) {
        // Allow initialization to be retried.

        modelPromise = null;

        throw error;
    }
}


// MESSAGE HANDLER

self.onmessage = async (event) => {
    const { id, type, audio } = event.data;

    try {
        switch (type) {
            case "initialize": {
                await initializeModel();

                self.postMessage({
                    id,
                    type: "ready"
                });

                break;
            }

            case "transcribe": {
                const transcriber = await initializeModel();

                const start = performance.now();

                const result = await transcriber(audio);

                const elapsed = performance.now() - start;

                self.postMessage({
                    id,
                    type: "result",
                    text: result.text,
                    inferenceTime: elapsed
                });

                break;
            }

            default:
                throw new Error(
                    `Unknown worker request: ${type}`
                );
        }

    } catch (error) {
        self.postMessage({
            id,
            type: "error",
            message: String(error)
        });
    }
};
