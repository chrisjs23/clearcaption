export async function openCapture(
  deviceId: string,
  onSamples: (samples: Float32Array) => void,
  signal: AbortSignal,
): Promise<{ stop(): Promise<void> }> {
  signal.throwIfAborted();
  const mediaDevices = globalThis.navigator?.mediaDevices;
  if (!mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
    throw new Error("Microphone capture requires a supported browser and a secure page.");
  }

  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let processor: AudioWorkletNode | undefined;
  let closing: Promise<void> | undefined;
  let stopped = false;
  let rejectAborted: (reason: unknown) => void;
  const aborted = new Promise<never>((_, reject) => {
    rejectAborted = reject;
  });

  function stop() {
    if (stopped) return closing ?? Promise.resolve();
    stopped = true;
    signal.removeEventListener("abort", abort);
    if (processor) {
      processor.port.onmessage = null;
      processor.port.close();
      processor.disconnect();
    }
    source?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    closing = context && context.state !== "closed" ? context.close() : Promise.resolve();
    return closing;
  }

  function abort() {
    rejectAborted(signal.reason);
    // During setup the race rejects. After startup, abort still closes capture.
    void stop().catch(() => {});
  }

  async function start() {
    const audio = deviceId && deviceId !== "default"
      ? { deviceId: { exact: deviceId } }
      : true;
    let granted: MediaStream;
    try {
      granted = await mediaDevices.getUserMedia({ audio });
    } catch (cause) {
      const name = cause instanceof Error ? cause.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        throw new Error("Microphone permission was denied. Allow microphone access and try again.", { cause });
      }
      if (name === "NotFoundError" || name === "OverconstrainedError") {
        throw new Error("The selected microphone is unavailable.", { cause });
      }
      if (name === "NotReadableError" || name === "AbortError") {
        throw new Error("The microphone could not be opened. Check whether another app is using it.", { cause });
      }
      throw new Error("Could not access the microphone.", { cause });
    }

    if (signal.aborted) {
      // A browser permission prompt can outlive the cancelled session.
      granted.getTracks().forEach((track) => track.stop());
      signal.throwIfAborted();
    }

    stream = granted;
    context = new AudioContext({ sampleRate: 16_000 });
    if (context.sampleRate !== 16_000) throw new Error("16 kHz audio is unavailable.");
    if (!context.audioWorklet || typeof AudioWorkletNode === "undefined") {
      throw new Error("This browser does not support AudioWorklet microphone capture.");
    }
    await context.audioWorklet.addModule("/worklets/pcm-processor.js");
    signal.throwIfAborted();

    source = context.createMediaStreamSource(stream);
    processor = new AudioWorkletNode(context, "pcm-processor", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    processor.port.onmessage = ({ data }) => {
      if (!stopped) onSamples(data);
    };
    source.connect(processor);
    processor.connect(context.destination);
    await context.resume();
    signal.throwIfAborted();
    return { stop };
  }

  signal.addEventListener("abort", abort, { once: true });
  try {
    return await Promise.race([aborted, start()]);
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
}
