import type { LanguageCode } from "./languages.ts";

type WorkerRequest =
  | { type: "initialize" }
  | { type: "transcribe"; audio: Float32Array; language: LanguageCode };

type WorkerReply =
  | { id: number; type: "ready" }
  | { id: number; type: "result"; text: string }
  | { id: number; type: "error"; message: string };

type Reply = Exclude<WorkerReply, { type: "error" }>;
type PendingRequest = {
  timeout: ReturnType<typeof setTimeout>;
  resolve: (reply: Reply) => void;
  reject: (error: unknown) => void;
};

export class WhisperClient {
  private worker: Worker | null = null;
  private initialization: Promise<void> | null = null;
  private disposed = false;
  private nextId = 0;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly createWorker: () => Worker;

  constructor(createWorker = () => new Worker("/workers/whisper-worker.js", { type: "module" })) {
    this.createWorker = createWorker;
  }

  initialize(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error("Whisper client was disposed."));
    if (this.initialization) return this.initialization;

    const initialization = Promise.resolve().then(async () => {
      let worker: Worker | undefined;
      try {
        if (this.disposed) throw new Error("Whisper client was disposed.");
        worker = this.openWorker();
        const reply = await this.request(worker, { type: "initialize" });
        if (this.worker !== worker) throw new Error("Whisper worker is no longer available.");
        if (reply.type !== "ready") throw new Error("Unexpected Whisper initialization response.");
      } catch (error) {
        if (worker) this.closeWorker(worker, error);
        if (this.initialization === initialization) this.initialization = null;
        throw error;
      }
    });
    this.initialization = initialization;
    return initialization;
  }

  // Transfers ownership of the segment's backing buffer to the worker.
  async transcribe(segment: Float32Array, language: LanguageCode): Promise<string> {
    if (this.disposed) throw new Error("Whisper client was disposed.");
    // A replacement worker loads its model inside the 60-second inference
    // request, as in the prototype. Only explicit initialization gets 300 s.
    const worker = this.worker ?? this.openWorker();
    const audio = segment.buffer instanceof ArrayBuffer ? segment : segment.slice();
    const reply = await this.request(worker, { type: "transcribe", audio, language }, [audio.buffer]);
    if (reply.type !== "result" || typeof reply.text !== "string") {
      throw new Error("Unexpected Whisper transcription response.");
    }
    return reply.text;
  }

  dispose(): void {
    this.disposed = true;
    if (this.worker) this.closeWorker(this.worker, new Error("Whisper client was disposed."));
  }

  private openWorker(): Worker {
    const worker = this.createWorker();
    this.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (this.worker !== worker) return;
      const request = this.pending.get(data?.id);
      if (!request) return;
      clearTimeout(request.timeout);
      this.pending.delete(data.id);
      if (data.type === "error") request.reject(new Error(data.message));
      else request.resolve(data);
    };
    worker.onerror = (event) => {
      this.closeWorker(worker, new Error(event.message || "Whisper worker could not load."));
    };
    worker.onmessageerror = () => {
      this.closeWorker(worker, new Error("Whisper worker response could not be read."));
    };
    return worker;
  }

  private request(worker: Worker, message: WorkerRequest, transfer: Transferable[] = []): Promise<Reply> {
    const id = this.nextId++;
    const initializing = message.type === "initialize";
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        const message = initializing
          ? "Whisper initialization timed out after five minutes."
          : "Whisper inference timed out after 60 seconds.";
        this.closeWorker(worker, new Error(message));
      }, initializing ? 300_000 : 60_000);
      this.pending.set(id, { timeout, resolve, reject });

      try {
        worker.postMessage({ id, ...message }, transfer);
      } catch (error) {
        this.closeWorker(worker, error);
      }
    });
  }

  private closeWorker(worker: Worker, error: unknown): void {
    if (this.worker !== worker) return;
    this.worker = null;
    this.initialization = null;
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;
    worker.terminate();
    for (const request of this.pending.values()) {
      clearTimeout(request.timeout);
      request.reject(error);
    }
    this.pending.clear();
  }
}
