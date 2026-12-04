
import { SileroVAD } from "./silero-vad.js";
import { SpeechSegmenter } from "./speech-segmenter.js";

const button = document.getElementById("start");
const output = document.getElementById("output");


// AUDIO CONFIGURATION

const SAMPLE_RATE = 16000;
const FRAME_SIZE = 512;

let frameBuffer = new Float32Array(FRAME_SIZE);
let frameOffset = 0;


// MODEL INSTANCES
const vad = new SileroVAD();

const segmenter = new SpeechSegmenter(
    {},
    (audio, metadata) => {
        console.log("Speech segment completed:", metadata);

        enqueueInference(audio);
    }
);


// WHISPER WORKER STATE

let whisperWorker = null;
let nextRequestId = 0;

const pendingRequests = new Map();


// HANDLE WORKER FAILURE

function failWhisperWorker(worker, error) {
    if (worker !== whisperWorker) return;

    worker.terminate();

    whisperWorker = null;

    for (const request of pendingRequests.values()) {
        clearTimeout(request.timeout);
        request.reject(error);
    }

    pendingRequests.clear();
}


// CREATE WHISPER WORKER

function getWhisperWorker() {
    if (whisperWorker) {
        return whisperWorker;
    }

    const worker = new Worker(
        new URL("./whisper-worker.js", import.meta.url),
        {
            type: "module"
        }
    );

    whisperWorker = worker;

    worker.onmessage = (event) => {
        const message = event.data;

        const request = pendingRequests.get(message.id);

        if (!request) return;

        clearTimeout(request.timeout);

        pendingRequests.delete(message.id);

        if (message.type === "error") {
            request.reject(new Error(message.message));
        } else {
            request.resolve(message);
        }
    };

    worker.onerror = (event) => {
        failWhisperWorker(
            worker,
            new Error(event.message || "Whisper worker failed")
        );
    };

    worker.onmessageerror = () => {
        failWhisperWorker(
            worker,
            new Error("Whisper worker message could not be decoded")
        );
    };

    return worker;
}


// SEND A REQUEST TO WHISPER

async function requestWhisper(type, audio = null) {
    const worker = getWhisperWorker();

    const id = nextRequestId++;

    // Allow additional time for initial model downloads.

    const timeoutMs = type === "initialize"
        ? 300000
        : 60000;

    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            failWhisperWorker(
                worker,
                new Error(`Whisper ${type} request timed out`)
            );
        }, timeoutMs);

        pendingRequests.set(id, {
            resolve,
            reject,
            timeout
        });

        try {
            if (audio) {
                worker.postMessage(
                    {
                        id,
                        type,
                        audio
                    },
                    [audio.buffer]
                );

            } else {
                worker.postMessage({
                    id,
                    type
                });
            }

        } catch (error) {
            failWhisperWorker(worker, error);
        }
    });
}



// SESSION STATE

let capture = null;
let transcript = "";
let sessionStatus = "Idle";


// VAD QUEUE

let vadQueue = Promise.resolve();

let pendingFrames = 0;
let droppedFrames = 0;
let vadErrors = 0;
let vadGapPending = false;

const MAX_PENDING_FRAMES = 160;


// WHISPER QUEUE

let inferenceQueue = Promise.resolve();

let pendingSegments = 0;
let droppedSegments = 0;
let completedSegments = 0;
let inferenceErrors = 0;

const MAX_PENDING_SEGMENTS = 3;

let lastInferenceTime = 0;
let lastSegmentDuration = 0;


// UPDATE DISPLAY

function updateDisplay() {
    output.textContent =
        transcript.trim() + "\n\n" +
        `Status: ${sessionStatus}\n` +
        `Completed segments: ${completedSegments}\n` +
        `Last segment: ${lastSegmentDuration.toFixed(2)} s\n` +
        `Last inference: ${lastInferenceTime.toFixed(0)} ms\n` +
        `Pending VAD frames: ${pendingFrames}\n` +
        `Pending inference segments: ${pendingSegments}\n` +
        `Dropped VAD frames: ${droppedFrames}\n` +
        `Dropped segments: ${droppedSegments}\n` +
        `VAD errors: ${vadErrors}\n` +
        `Inference errors: ${inferenceErrors}`;

    if (
        droppedFrames > 0 ||
        droppedSegments > 0 ||
        vadErrors > 0 ||
        inferenceErrors > 0
    ) {
        output.textContent +=
            "\nWarning: Some audio may not have been transcribed.";
    }
}


// HANDLE INCOMING AUDIO SAMPLES

function handleSamples(samples) {
    let offset = 0;

    while (offset < samples.length) {
        const remaining = FRAME_SIZE - frameOffset;

        const count = Math.min(
            remaining,
            samples.length - offset
        );

        frameBuffer.set(
            samples.subarray(offset, offset + count),
            frameOffset
        );

        frameOffset += count;
        offset += count;

        // Silero requires complete 512-sample frames.

        if (frameOffset === FRAME_SIZE) {
            const frame = frameBuffer;

            frameBuffer = new Float32Array(FRAME_SIZE);
            frameOffset = 0;

            enqueueVAD(frame);
        }
    }
}


// CONTINUOUS VOICE ACTIVITY DETECTION

function enqueueVAD(frame) {
    // Prevent unbounded accumulation of audio frames.

    if (pendingFrames >= MAX_PENDING_FRAMES) {
        droppedFrames++;
        vadGapPending = true;

        console.warn("VAD queue overloaded");

        updateDisplay();

        return;
    }

    // If audio was dropped, mark the discontinuity
    // before processing the next accepted frame.

    const gapBefore = vadGapPending;
    vadGapPending = false;

    pendingFrames++;

    vadQueue = vadQueue.then(async () => {
        try {
            if (gapBefore) {
                // Do not join speech across missing audio.

                segmenter.flush();
                vad.reset();
            }

            // Process one frame while preserving
            // Silero's recurrent state.

            const probability = await vad.processFrame(frame);

            // Pass the waveform and probability
            // to the speech segmenter.

            segmenter.processFrame(
                frame,
                probability
            );

        } catch (error) {
            vadErrors++;

            console.error("VAD processing failed:", error);

            // Recover without carrying model state
            // across the failed frame.

            segmenter.flush();
            vad.reset();

        } finally {
            pendingFrames--;
        }
    });
}


// WHISPER INFERENCE


function enqueueInference(segment) {
    if (pendingSegments >= MAX_PENDING_SEGMENTS) {
        droppedSegments++;

        console.warn("Whisper inference queue overloaded");

        updateDisplay();

        return;
    }

    pendingSegments++;

    inferenceQueue = inferenceQueue.then(async () => {
        try {
            const start = performance.now();

            // Record duration before transferring the buffer.

            const duration = segment.length / SAMPLE_RATE;

            // Perform inference inside the worker.

            const result = await requestWhisper(
                "transcribe",
                segment
            );

            lastInferenceTime =
                performance.now() - start;

            lastSegmentDuration = duration;

            const text = result.text.trim();

            if (text.length > 0) {
                transcript += text + " ";
            }

            completedSegments++;

            console.debug("Whisper performance:", {
                modelInferenceMs: result.inferenceTime,
                totalRequestMs: lastInferenceTime
            });

        } catch (error) {
            inferenceErrors++;

            console.error("Whisper inference failed:", error);

            transcript += "[Transcription error] ";

        } finally {
            pendingSegments--;

            updateDisplay();
        }
    });
}


// MICROPHONE CAPTURE

async function captureAudio(onSamples) {
    const stream = await navigator.mediaDevices.getUserMedia({
        audio: true
    });

    let context;
    let source;
    let processor;

    async function stop() {
        if (processor) {
            processor.port.onmessage = null;
            processor.disconnect();
            processor.port.close();
        }

        source?.disconnect();

        stream.getTracks().forEach(
            track => track.stop()
        );

        if (context && context.state !== "closed") {
            await context.close();
        }
    }

    try {
        context = new AudioContext({
            sampleRate: SAMPLE_RATE
        });

        if (context.sampleRate !== SAMPLE_RATE) {
            throw new Error("Unsupported sample rate");
        }

        await context.audioWorklet.addModule(
            "./pcm-processor.js"
        );

        source = context.createMediaStreamSource(stream);

        processor = new AudioWorkletNode(
            context,
            "pcm-processor",
            {
                channelCount: 1,
                channelCountMode: "explicit"
            }
        );

        processor.port.onmessage = (event) => {
            onSamples(event.data);
        };

        source.connect(processor);
        processor.connect(context.destination);

        await context.resume();

        return { stop };

    } catch (error) {
        await stop();
        throw error;
    }
}


// RESET SESSION STATE

function resetSession() {
    transcript = "";

    frameBuffer = new Float32Array(FRAME_SIZE);
    frameOffset = 0;

    vadQueue = Promise.resolve();
    inferenceQueue = Promise.resolve();

    pendingFrames = 0;
    droppedFrames = 0;
    vadErrors = 0;
    vadGapPending = false;

    pendingSegments = 0;
    droppedSegments = 0;
    completedSegments = 0;
    inferenceErrors = 0;

    lastInferenceTime = 0;
    lastSegmentDuration = 0;

    vad.reset();
    segmenter.reset();
}


// START TRANSCRIPTION


async function startTranscription() {
    output.textContent = "Loading Whisper...";

    await requestWhisper("initialize");

    output.textContent = "Loading Silero VAD...";

    await vad.initialize();

    resetSession();

    sessionStatus = "Listening...";

    updateDisplay();

    capture = await captureAudio(handleSamples);

    button.textContent = "Stop transcription";
}



// STOP TRANSCRIPTION

async function stopTranscription() {
    sessionStatus = "Finalizing...";

    updateDisplay();

    // Stop receiving microphone samples.

    await capture.stop();

    capture = null;

    // Finish processing all queued VAD frames.

    await vadQueue;

    // Finish existing Whisper requests before
    // submitting the remaining speech.

    await inferenceQueue;

    // Process any remaining partial audio frame.
    // The unused portion is already zero-padded.

    if (frameOffset > 0) {
        enqueueVAD(frameBuffer);

        frameBuffer = new Float32Array(FRAME_SIZE);
        frameOffset = 0;

        await vadQueue;
    }

    // Emit any remaining valid speech.

    segmenter.flush();

    // Wait for the final transcription.

    await inferenceQueue;

    sessionStatus = "Transcription stopped.";

    button.textContent = "Start transcription";

    updateDisplay();
}


// BUTTON EVENT HANDLER

button.addEventListener("click", async () => {
    button.disabled = true;

    try {
        if (capture) {
            await stopTranscription();
        } else {
            await startTranscription();
        }

    } catch (error) {
        console.error(error);

        sessionStatus = "Error";

        output.textContent = String(error);

    } finally {
        button.disabled = false;
    }
});
