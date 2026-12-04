import { SileroVAD } from "../../lib/transcription/silero-vad";
import { WhisperClient } from "../../lib/transcription/whisper-client";

export async function checkWorklet() {
  const context = new AudioContext({ sampleRate: 16_000 });
  try {
    if (context.sampleRate !== 16_000) throw new Error("16 kHz audio is unavailable.");
    await context.audioWorklet.addModule("/worklets/pcm-processor.js");
    const node = new AudioWorkletNode(context, "pcm-processor");
    node.port.close();
    node.disconnect();
  } finally {
    await context.close();
  }
}

export async function checkSilero() {
  const vad = new SileroVAD();
  try {
    await vad.initialize();
    return await vad.processFrame(new Float32Array(512));
  } finally {
    await vad.dispose();
  }
}

export async function checkWhisper(signal: AbortSignal) {
  signal.throwIfAborted();
  const client = new WhisperClient();
  const cancel = () => client.dispose();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await client.initialize();
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    client.dispose();
  }
}
