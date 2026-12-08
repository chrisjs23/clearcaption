# ClearCaption — Implementation Plan

**Status:** Stage 6 deployed to Production on December 6. Automated production browser, database and access checks passed. The owner confirmed compatibility, transcription and live dictionary lookup on the presentation laptop. V-01 through V-09 passed on Production. Instructor handoff is underway. See the December 6 release record below.
**Presentation:** Tuesday, December 8, 2026  
**Inputs:** `PROJECT_OVERVIEW.md`, `REQUIREMENTS.md`, existing repository and `prototype/`

## 1. Execution principles

- Build the smallest complete, secure vertical slice first. Preserve local transcription functionality; do not make optional enhancements prerequisites for delivery.
- Inspect the actual repository before editing. The latest tested worker-based prototype is the behavioral reference; older copies of `main.js` may not contain the dynamic segmentation or worker changes.
- Keep `prototype/` intact and commit the working baseline before migration. Use focused changes and version-controlled migrations; do not overwrite unrelated work.
- Pin dependencies and model artifacts/configuration after verifying compatibility. Avoid unnecessary dependencies and major-version changes. Do not assume a newer library behaves identically.
- Implement and verify each stage before advancing. Run lint/typecheck/tests/build when available; report actual results, including failures and unexecuted manual tests. Never label a task complete without evidence.
- Keep production secrets out of prompts, source, tests, client bundles and logs. Use local environment configuration and managed deployment secrets. Stop at credential or provider-account blockers rather than inventing credentials or bypassing security.
- Do not implement speculative features that are outside `REQUIREMENTS.md`. Record open design decisions and trade-offs; obtain approval for changes affecting permissions, external data transmission, billing or scope.

## 2. Current progress and baseline

Stage 1 established local speech recognition in a plain JavaScript sandbox. User testing verified microphone inference, persistent capture, silence filtering with Silero, dynamic segmentation, separate bounded queues, and transcription after moving Whisper into a worker. Short-session results reported zero dropped frames/segments or inference/VAD errors. See `REQUIREMENTS.md` §3 for configuration and observed results.

Do not claim that all worker integration checklist items or production compatibility have been independently verified. Extended-session memory tests, speech with simultaneous background noise, CPU fallback and formal accuracy/latency benchmarking remain deferred. The existing prototype should be runnable independently of the new application until migration is validated.

## 3. Milestones and target schedule

| Stage | Target | Deliverable / exit gate |
|---|---|---|
| 1. Local transcription prototype | Dec 3 (functional baseline achieved) | Working reference; deferred validation documented |
| 2. Application foundation | Dec 3–4 | Next.js client reproduces local transcription; production build succeeds; early HTTPS smoke deployment |
| 3. Auth, database and roles | Dec 4 | Persistent schema, demo users, verified cross-user access denial |
| 4. Product workflows | Dec 5 | Accessible workspace, transcript CRUD/export, admin views |
| 5. External API | Select by Dec 4; implement by Dec 6 | Live authenticated feature, quotas and failure handling |
| 6. Release and verification | Dec 6–7 | Deployed end-to-end app, security tests, docs and demo handoff |
| Presentation | Dec 8 | Demonstration and submission links/credentials |

These are planning targets, not guaranteed completion dates. If schedule pressure arises, reduce optional UI scope, additional exports, profiling and enhancements before reducing security, deployment or the external API requirement.

## 4. Stage 1 — Freeze the reference prototype

**Status:** Functional behavior reported in Stage 1. Repository baseline confirmed at `c06bf5c`. See the December 3 inspection entry for independent checks and the reproduction procedure.

- [x] Inventory `prototype/` and identify the exact working copies of `index.html`, `main.js`, `pcm-processor.js`, `silero-vad.js`, `speech-segmenter.js`, `whisper-worker.js` and `models/silero_vad.onnx`.
- [ ] Record current model IDs, versions, asset URLs, licenses and actual runtime configuration. Keep the existing model precision, segmentation parameters and queue behavior unless a compatibility fix is required.
- [ ] Verify local run instructions: `python -m http.server 8000 --directory prototype` (adjust only if repository layout differs).
- [ ] Record the observed prototype tests and their limitations in README or a test report. Preserve prior known-good behavior and commit the baseline.

**Checkpoint:** Identify the baseline commit and provide a short reproduction procedure. A new 30-minute stability run is not required at this checkpoint.

## 5. Stage 2 — Application foundation and transcription migration

**Objective:** Reproduce the committed prototype in a browser-only engine inside a Next.js application. Use REQUIREMENTS.md §3 and CAP-01–07 as the baseline. Approval of this plan starts 2A. Report results and pause for review after each checkpoint.

### 2A. Application shell and browser runtime compatibility

- [x] Set up the root project alongside `prototype/`. Use App Router, React, strict TypeScript, Tailwind, ESLint CLI and npm. Select compatible, supported framework patch versions, pin direct dependencies, commit the lockfile and record Node/npm versions for local and hosted builds. Add `.gitignore`, placeholder-only `.env.example` and runnable scripts. Stage 2 requires no service credentials.
- [x] Add a minimal `/transcribe` client entry. Initialize browser APIs on explicit action after hydration. A page visit must work without WebGPU or microphone permission. Keep model code out of server modules and raw audio out of React state.
- [x] Use a module worker with the browser build of `@huggingface/transformers@4.3.2`. Retain `onnx-community/whisper-tiny.en`, WebGPU and library precision defaults. Record the model revision/files resolved on the reference run and pin the matching revision once confirmed. The prototype specifies no revision. Keep the worker's ORT dependency separate from Silero's direct `onnxruntime-web@1.22.0`, WASM, one thread. Inspect the lockfile and browser asset requests before accepting the package layout. [Transformers.js 4.3.2 manifest](https://raw.githubusercontent.com/huggingface/transformers.js/4.3.2/packages/transformers/package.json)
- [x] Serve the PCM module and checked model bytes at root-relative URLs such as `/worklets/pcm-processor.js` and `/models/silero_vad.onnx`. The prototype's document-relative paths and script-created global `ort` presume its HTML entry. Resolve the exact ORT JavaScript glue and matching WASM files in the application, inventory runtime/model download origins and include applicable license notices. [ORT deployment guidance](https://onnxruntime.ai/docs/tutorials/web/deploy.html)
- [x] In development and the locally served production build, load the worklet, run one synthetic 512-sample frame through Silero and obtain a ready response from Whisper in its worker. Check actual asset content, MIME types, redirects, CORS and browser console. If bundling fails, compare a static module worker using the prototype's pinned CDN import before proposing a dependency or model change.

**2A evidence.** Record the resolved versions and results of `npm ci`, `npm run lint`, `npm run typecheck` and `npm run build`. Visit `http://localhost:3000/transcribe` with `npm run dev`, then stop dev and repeat with `npm start` after building. Confirm a fresh load requests no microphone and explicit initialization passes the runtime checks. Report installation, bundling and actual browser outcomes separately.

### 2B. Engine extraction and behavioral comparison

**Passed.** The December 3 checkpoint entry in §12 records parity tests, browser runs and independent verification steps.

| Owner in the application | Source of behavior | Verification |
|---|---|---|
| Audio capture and frame assembler | `prototype/pcm-processor.js` and `main.js` | Keep transferred mono Float32 blocks, a checked 16 kHz AudioContext, complete 512-sample frames and a zero-padded final partial frame. Test blocks that cross a frame boundary. Add CAP-01 device enumeration and selected-device constraints on explicit start, with default input available. |
| Silero and segmenter | `silero-vad.js` and `speech-segmenter.js` | Preserve the 64-sample context and recurrent state. Port the per-frame path. Compare synthetic inputs against the unmodified segmenter for emitted samples, reasons and order. Cover silence, threshold equality, 320 ms pre-roll, 96 ms minimum speech, 512 ms pause, 160 ms tail, 4,992 ms maximum, one-frame continuation, flush and reset. |
| Scheduling and Whisper client | `main.js` and `whisper-worker.js` | Two independent serial queues. Caps of 160 frames and three segments **include in-flight work**. Drop incoming excess, count losses and flush/reset at the next accepted frame across a VAD gap. Use delayed/failing model doubles to check both caps, ordering, VAD recovery, request IDs, transfer ownership, worker termination/retry and the 300 s initialization / 60 s inference timeouts. |
| Session controller | `main.js` start, stop and reset | Retain models between sessions. On stop, close capture, drain queued VAD **and Whisper**, process the padded remainder, drain VAD, flush the segmenter and drain Whisper again. Draining existing Whisper work first leaves capacity for the tail. Test stopping under load, restart, failed start and disposal while initialization or permission is pending. |
| React adapter and workspace state | New `useTranscription` hook over the framework-independent engine | Subscribe to status, final text and diagnostic snapshots. Provide explicit actions, one active session, initialization deduplication and cleanup across unmount/remount. Release tracks, context, worker, pending requests and VAD session on disposal. Publish listening status only once capture succeeds. Preserve an existing draft on failed start and confirm before starting over with unsaved text. |

**2B evidence.** Run deterministic comparisons and lifecycle/queue tests with `npm test`, then lint, typecheck and build. Exercise start/stop/restart and route departure on the development workspace. Check empty queues, microphone release, model reuse and absence of late captions after disposal. Closing the prototype's worklet port can discard messages still in transit. Test stop during speech and document residual loss. Bring any change to the worklet protocol back for review.

### 2C. Integrated browser acceptance and protected HTTPS preview

- [x] Provide labeled microphone and start/stop controls, active-capture and finalizing indicators, progressive finalized text and visible backlog/drop/error diagnostics. Describe downloads and local processing. Use in-memory drafts and synthetic test speech. Auth, database, admin, persistence and the external service belong to later stages.
- [x] On the same supported browser and device, compare `http://localhost:8000/` (reference procedure in §12) with `http://localhost:3000/transcribe` from `npm run build` and `npm start`. Speak a short phrase, pause, remain silent, whisper, speak continuously for over five seconds and stop mid-phrase. Expect silence filtering, pause/max-duration captions, a finalized tail, zero nominal drops/errors, empty queues and a released mic. Restart, try another input if available, deny permission and check missing-device, unsupported-WebGPU and unsupported-sample-rate handling. Identify simulated failures as such.
- [x] Deploy the HTTPS preview on a verified Hobby project, record its URL and verify protection signed out.
- [x] Repeat the fresh-load and capture sequence in the authorized browser on the protected preview. In DevTools inspect network destinations and request payloads during load, capture, stop and restart. Expect only application, runtime and model downloads plus ordinary preview infrastructure traffic. No microphone samples or unsaved captions may leave the browser. See the hosted and local evidence in §12 for the scope of inspection.
- [x] Report browser/OS/GPU, versions, automated commands and actual results, manual observations, diagnostic counts, privacy findings and remaining blockers in §12. Repeat `npm ci`, lint, typecheck, tests and build from the lockfile. If preview access or hardware is unavailable, record the missing evidence and keep the checkpoint open.

**Stage exit (V-03, partial V-08/V-09).** Demonstrate integrated local inference and lifecycle behavior in a real browser, including the deployed asset paths and privacy checks. Obtain approval before Stage 3. The full V-08/V-09 release tests and deferred V-10 retain their existing scope.

## 6. Stage 3 — Authentication, database and authorization

**Objective:** Establish the security boundary before introducing real persisted transcript workflows.

### 3A. Supabase setup

- [x] Confirm access to the intended Supabase project (development/demo environment). Configure only necessary public project URL/publishable key and server secrets in environment settings; document variable names without values.
- [x] Create version-controlled migrations for `profiles`, `transcripts`, and indexes/constraints. Add API usage storage after selecting the provider if needed. Define explicit title/content size limits and validated preferences. Use database-generated IDs/timestamps where appropriate.
- [x] Define the profile provisioning path; default new profiles to `user`. Admin promotion only via trusted operator workflow. Avoid accepting role fields from untrusted sign-up metadata.
- [x] Implement and test RLS and grants for all CRUD operations. Protect role fields and owner identity from mutation, including direct Supabase API calls. If using privileged SQL helper functions, restrict search path, grants and execution scope; avoid recursive RLS policies.

### 3B. Authentication and authorization

- [x] Implement authenticated browser/server clients using the current supported Supabase/Next.js session pattern. Validate server-side identity for every protected operation; do not trust browser-supplied user IDs, role strings or UI visibility.
- [x] Implement sign-in/out, protected application routes and role-aware navigation. Unauthorized API requests return an appropriate 401/403 or non-disclosing 404; unauthenticated page requests redirect to sign-in.
- [x] Use the authenticated user's database context for normal CRUD, preserving RLS; do not expose or casually use service-role credentials.
- [x] Provision admin, standard user A and a second standard user B for test isolation; use synthetic records. Public self-registration remains off by default. Share only the required two demo logins privately at handoff.
- [x] Write integration tests for access control. With user A's actual token/session, attempt to list/read/update/delete B's transcript directly and via routes, create a transcript with B as owner, modify own role, change ownership, and invoke admin endpoints. Check DB policies as well as frontend routes. Confirm admin can read A and B records, but cannot modify them under the proposed read-only cross-user policy.

**Checkpoint (V-01, V-02, partial V-08):** Both demo roles authenticate. Unauthorized cross-user access and role escalation fail through direct backend/database tests. Do not proceed with persistent user content until isolation is verified. Record the migration application command and the exact test fixtures/results; do not include credentials.

## 7. Stage 4 — Product workflows and accessible UI

**Objective:** Connect the verified engine to a small, complete user-facing application.

### 4A. Workspace and settings

- [x] Provide a simple landing/sign-in flow, authenticated navigation and `/transcribe` workspace (route names are proposed, not mandatory).
- [x] Build clear idle/loading/listening/finalizing/error states, input device selection, keyboard-accessible start/stop and visible recording indicator.
- [x] Show progressive finalized captions, adjustable text size, high contrast and optional auto-scroll. Avoid announcing the entire transcript on each update; use appropriate status semantics and test keyboard access/focus.
- [x] Persist accessibility preferences without exposing role fields. Allow completed draft editing/clearing, local `.txt` export and explicit save. Disclose administrative visibility and applicable consent/data flow before saving.

### 4B. Transcript library

- [x] Implement list, detail, create, rename/edit and delete endpoints with input validation, authenticated ownership and consistent error handling. Use bounded list queries and return only needed fields.
- [x] Implement `/transcripts` and transcript detail/edit view, with confirmation for deletion and loading/empty/error states. Preserve unsaved draft if saving fails; avoid duplicate submissions.
- [x] Verify persistence across reload/sign-out and exact text export. Keep export local and independent of any external API.

### 4C. Admin dashboard

- [x] Implement `/admin` with cross-account profile and transcript visibility, counts and transcript detail. Keep cross-user operations read-only unless an approved requirement changes.
- [x] Verify admin route handlers and RLS separately from role-based navigation. Avoid exposing unnecessary account metadata or private authentication data.
- **Conditional, deferred to Stage 5.** Revisit an API usage view once the provider and quota units are known.

**Checkpoint (V-04, V-05, V-06 plus repeat V-02):** Normal user can transcribe, customize, save, reload, edit, export and delete their records; admin can see test records across users; unauthorized data remains inaccessible. Demonstrate the whole flow from a clean sign-in. Core UI can be simple; no design polish should delay required functionality.

## 8. Stage 5 — External API selection and implementation

**Objective:** Satisfy the keyed live API requirement without creating avoidable costs or compromising the local-first design.

### 5A. Selection checkpoint (target Dec 4, parallel to application work)

- [x] Compare shortlisted integrations against actual provider documentation: recurring free allocation, quota units, authentication, data retention/terms, commercial-use restrictions, overage behavior, key provisioning and required infrastructure. Do not assume earlier pricing estimates remain valid.
- [x] Prefer an optional user-initiated feature, such as selected-text translation, dictionary lookup, advanced export or feedback notification. Confirm instructor acceptance before choosing a security-only API such as bot protection. Avoid dependency on a quota-limited external encryption service for basic saved transcript access.
- [x] Choose exactly one feature/provider; record why it fits, what data leaves the app, exact quota policy and how billing will be capped. Confirm account/key availability before implementation. Do not create a paid subscription or accept overage risk without explicit approval.

### 5B. Implementation

- [x] Implement a server-only provider adapter and authenticated route. Validate payload/size and authorize referenced transcripts before reading them. Send only required data after clear disclosure and user action.
- [x] Add concurrency-safe usage reservation/checks for per-user and application-wide limits, using database transactions or equivalent. Fail closed if quota accounting unavailable. Set conservative limits below verified free allowance; avoid unbounded retry and log only safe operational metadata.
- [x] Implement clear quota/timeout/unavailable states. Keep primary captioning, transcript management and local export available independently.
- [x] Add automated tests with mocked provider responses for success, invalid/unauthorized request, quota exhausted, concurrency, provider failure. Make a real authenticated call in deployment to prove the requirement; avoid real private data in testing.

**Checkpoint (V-07):** Instructor can exercise a working external feature, provider credentials are not visible in client requests or bundles, quota enforcement is tested, and core functionality survives outage. Record provider, API endpoint, free-plan constraints and test evidence. No API feature is considered complete based on mocks alone.

## 9. Stage 6 — Release, security verification and presentation

### 6A. Production deployment

- [x] Deploy Next.js frontend and backend with the intended Vercel environment, and apply Supabase migrations to the correct database. Confirm env vars, auth redirect URLs, HTTPS, build outputs, runtime paths, permissions, model license/asset handling and hosting limits.
- [x] Provision synthetic demo data and the two handoff accounts. Verify both logins and normal user isolation on the deployed site. Keep demo credentials out of GitHub/README and logs.
- [x] Execute V-01 through V-09 on the actual release candidate as appropriate. Record automated commands/results and manual browser evidence. Check network requests for raw audio or unexpected transcript uploads, unauthorized direct requests, role tampering, input validation and provider quota protections. Scan repository/current build and relevant history for secrets.
- [x] Verify fresh browser model initialization, microphone access, start/stop, save, reload, edit, export, admin visibility and real external API operation. Test supported browser/hardware configuration; document unsupported configurations honestly. A local development success alone does not establish production readiness.

### 6B. Deferred validation (time permitting after required functionality)

- [x] V-10: Run a 15–30 minute continuous speech/video-driven session. Log GPU memory with `nvidia-smi`, browser/system memory via OS metrics and application diagnostics (queue/drop/error counters and inference times). Record baseline, active, stopped and restart phases. Retained model memory after stop is expected; investigate sustained growth rather than requiring return to pre-load baseline.
- [x] Test simultaneous speech/background noise and difficult speech; capture observed limitations. Avoid claiming a formal accuracy percentage without reference transcripts and evaluation.
- [x] Consider only evidence-driven fixes. Do not add provisional captions, overlap, CPU fallback or additional workers solely to fill time. If V-10 cannot be run, document the unverified stability risk and do not call it passed.

### 6C. Documentation and handoff

- [x] README: project purpose, screenshots if useful, setup, env variable names, migration/deployment steps, supported browser/hardware, model and library versions/licenses, privacy disclosures, external API and quotas, test commands/results and known limitations.
- [x] Ensure `PROJECT_OVERVIEW.md`, `REQUIREMENTS.md` and `PLAN.md` are included in the repo; update any stale overview decisions or clearly point to the current requirements. Keep test data synthetic.
- [x] Publish the release commit to the approved private GitHub repository and verify the production HTTPS URL.
- [ ] Deliver repository access, the live URL and private admin/standard-user login details to the instructor through the owner's submission channel (underway).
- [x] Prepare the presentation: business problem → local-first captioning demonstration → save/export → sign in as admin and show cross-user visibility → show normal user cannot access another account's record → demonstrate external API → explain security and remaining limitations.
- [x] Prepare a short backup demo recording or screenshots with synthetic text if time permits. The [production workspace screenshot](docs/demo-workspace.png) shows captions from synthetic speech.

**Release gate:** All six challenge requirements (CH-01–06) satisfied; V-01–09 pass with credible evidence; required submission artifacts verified. Deferred V-10 and other non-MVP items may remain open, with limitations documented. Security, authorization, real API and deployment failures must be fixed or explicitly disclosed as blockers, not treated as optional enhancements.

## 10. Verification handoff format

At the end of each stage, append a dated entry to the implementation log below. Keep evidence concise and actionable. Use actual repository paths and commands, not vague references. If a manual action is required, specify exactly how to run it and what success looks like. Stop for review at the stage boundary rather than proceeding automatically when a blocker or material design decision is unresolved.

```markdown
### YYYY-MM-DD — Stage X / checkpoint
- Status: passed | partial | blocked
- Commit / files changed:
- Requirements and tests addressed:
- Commands run and actual results:
- Manual verification steps and expected results:
- Observed performance / limitations:
- Decisions made and rationale:
- Blockers / user actions needed:
- Next step (pending approval if applicable):
```

## 11. Decision and risk register

| Item | Status | Action |
|---|---|---|
| External API | Learner’s Dictionary verified on Preview and Production | Owner confirmed the production lookup on the presentation laptop. |
| Passport domain / topic approval | Not confirmed in current context | Verify designation and approval; do not invent them |
| Production worker/WASM/WebGPU | Verified on Windows Edge 158 and RTX 3060 | See the production browser results below |
| Database/hosting accounts | Vercel Hobby and Supabase Free active | One demo backend serves Preview and Production |
| Admin cross-user writes | Read-only for other users’ transcripts | Verified in production UI, API and database |
| Registration | Closed | Three dedicated demo accounts provisioned |
| End-of-session audio | Known prototype potential loss of queued worklet messages | Review while migrating; test stop during speech and document residual risk |
| Long-session resource usage | V-10 passed for one 15-minute production session | Longer sessions, other devices and real-room conditions remain unverified |
| Caption recognition errors | Known limitation | Preserve baseline; do not market as guaranteed accommodation replacement |
| Cost exposure | Free/demo services configured | Monitor hosting usage and dictionary counters before the presentation |
| Dependency drift | Known risk from older demo repository | Pin working versions and commit lockfile; test builds rather than inheriting obsolete dependencies |

## 12. Implementation log

### 2026-12-03 — Stage 1 functional baseline (user-reported)
- Status: functional prototype; baseline commit and comprehensive test suite not confirmed.
- Established: prerecorded and microphone Whisper inference, persistent AudioWorklet capture, bounded sequential inference, Silero VAD, dynamic speech segmentation and dedicated Whisper worker.
- Evidence: five-second microphone inference in 699 ms; 10 completed dynamic segments and later six segments in roughly 25 seconds with no reported drops/errors and empty queues; successful informal silence, whispered speech, noise-only and start/stop tests. Interaction timings documented in conversation and summarized in requirements; no controlled causal performance conclusion.
- Decisions: preserve working model/segmentation settings; defer extended memory logging, speech with simultaneous background noise and further optimization; proceed with full-stack application foundation.
- Next: Stage 1 repository checkpoint, then Stage 2 migration and early deployment verification. Full-stack work not yet verified.


### 2026-12-03 — Stage 2 pre-implementation inspection

- **Status.** Review complete. Implementation awaits approval. Inspected the three project documents, HTML, all five JavaScript files and the ONNX asset. The working tree began clean at `52cb0c0`; `git diff --exit-code c06bf5c HEAD -- prototype` returned 0. The prototype already has its own baseline commit.
- **Repository and tools.** Node v24.18.0 and npm 11.16.0 available. No application manifest, lockfile, Next/TypeScript/Tailwind/lint configuration, app directory, README, test suite, Git remote or Vercel project configuration present. The tracked Windows Zone.Identifier sidecars are outside the runtime file set. No full-stack lint, typecheck, test or build scripts exist yet. Node meets the framework's documented minimum. [Next.js installation](https://nextjs.org/docs/app/getting-started/installation)
- **Source discrepancies.** The overview leaves model/segmentation open. Requirements §3 matches the implemented settings. Device selection is new work: capture currently uses `getUserMedia({audio: true})`. The prototype resets its transcript and shows “Listening...” before capture succeeds. Its worker and VAD are page-scoped, with no SPA unmount disposal. Its stop sequence includes an extra Whisper drain before tail processing. These details determine the 2B tests.
- **Assets.** The 2,327,524-byte local Silero file has SHA-256 `2623a2953f6ff3d2c1e61740c6cdb7168133479b267dfef114a4a3cc5bdd788f`, matching a separate download of the tagged v5.1.2 artifact. The upstream license is MIT. The Whisper model card lists Apache-2.0. The exact Whisper revision used in earlier manual tests was not recorded. [Tagged Silero artifact](https://github.com/snakers4/silero-vad/blob/v5.1.2/src/silero_vad/data/silero_vad.onnx) · [Silero license](https://raw.githubusercontent.com/snakers4/silero-vad/v5.1.2/LICENSE) · [Whisper model card](https://huggingface.co/onnx-community/whisper-tiny.en)
- **Independent checks.** All five JS files passed `node --input-type=module --check` via stdin. A loopback Python static server returned 200 and identical bytes for all seven runtime files. Node assertions against the original segmenter passed for silence (zero emissions), pre-roll plus speech/pause (18 frames), and sustained speech plus flush (156 frames then a one-frame continuation). These checks exercised asset serving and segmentation only.
- **Manual reference procedure.** From the repository root run `python3 -m http.server 8000 --bind 127.0.0.1 --directory prototype`. Open `http://localhost:8000/` on a WebGPU-capable browser, click **Run transcription**, allow the microphone and follow the 2C speech sequence. Expect finalized text, drained queues after Stop, zero nominal errors/drops and the microphone indicator to turn off. Stop the server with Ctrl+C. Browser inference and microphone behavior in this review rely on the prior user-reported tests.
- **Open dependencies.** Actual package resolution, worker/WASM behavior in the production bundle, model revision capture, presentation hardware and protected preview access need verification. No app build or deployment has been performed. The external API selection target remains December 4 and belongs to Stage 5. The immediate approval decision is whether to begin 2A.

### 2026-12-03 — Stage 2A / application foundation and runtime compatibility

**Passed locally.** The root app redirects to `/transcribe`. The compatibility screen initializes only on explicit action, uses synthetic silence and releases its AudioContext, Silero session and Whisper worker. The microphone capture and session port begins at 2B. The reference at `c06bf5c` remains intact.

**Build and dependencies.** Tested Node 24.18.0 and npm 11.16.0 on WSL2. The lockfile pins Next 16.5.0, React/DOM 19.3.1, TypeScript 5.9.3, Tailwind 4.3.5, Transformers.js 4.3.2 and the two separate ORT builds. Use Node 24.x on the eventual host. The install disables the unused native `onnxruntime-node` postinstall, which otherwise downloads server-side binaries. The Next ESLint configuration's React/import plugins declare ESLint 9 peer support. npm warns that the compatible 9.39.5 release is deprecated. Review this when updating the framework tooling.

**Runtime assets.** The dev and build scripts regenerate `public/models/`, `public/worklets/` and `public/vendor/` from the frozen prototype and locked npm files. The preparation step checks the Silero SHA-256. Its VAD uses ORT Web 1.22.0, one WASM thread. The static module worker loads the same Transformers.js browser distribution as the prototype from the app origin and pairs it with its own ORT Web 1.31.0-dev.20260914-8d85527a0 Asyncify glue and WASM. The application keeps library precision defaults. License notices are in `public/licenses/` and the generated `/vendor/whisper/LICENSE.txt`.

**Model comparison.** A fresh run of the unmodified prototype worker returned ready. Its Hugging Face metadata resolved to `794207fec2761281fe63a23a94b7e9f53a4efbc1`. Requests included config, generation config, tokenizer, tokenizer config, preprocessor config, `onnx/encoder_model.onnx` and `onnx/decoder_model_merged.onnx`. The app pins this revision for both pipeline loading and the library's preliminary metadata probes.

**Automated evidence.** Clean install from the lockfile passed using `npm ci --offline --cache=/tmp/clearcaption-registry --no-audit` with a populated cache. Lint, strict type checking and the Turbopack production build passed. The first sandboxed build failed when the CSS worker attempted to bind a local socket. After setting aside its failed cache and permitting loopback, the build generated the static workspace. `git diff c06bf5c --exit-code -- prototype` passed.

**Browser evidence.** A temporary Playwright driver exercised Windows Edge 158.0.4370.45 with a physical NVIDIA Ampere adapter, using separate fresh contexts against loopback development and production servers. Both pages opened idle without a model download. One click loaded the 16 kHz PCM processor, ran a real Silero frame (speech probability 0.0120), and initialized Whisper on WebGPU. Both runs observed zero calls to `getUserMedia`. The app served scripts and WASM with JavaScript and `application/wasm` content types. Model requests went to `huggingface.co` and its `us.aws.cdn.hf.co` download host. All observed application asset requests succeeded. The browser console also reported a 404 during page loading, consistent with the missing favicon. No model or worklet failure accompanied it.

**Independent reproduction.** In the repository root with Node 24.18.0 and npm 11.16.0:

1. Run `npm ci`, `npm run lint`, `npm run typecheck`, then `npm run dev`.
2. In a fresh Edge or Chrome profile on WebGPU-capable hardware, open `http://localhost:3000/transcribe`. Open DevTools Network. Expect three “Ready to check” rows, no model requests and no microphone prompt.
3. Click **Run compatibility check**. Allow for the initial model download. Expect three “Passed” rows including a finite Silero probability and “Whisper ready”. Verify first-party worklet/worker/WASM requests and Hugging Face model downloads. The microphone indicator should stay off.
4. Stop dev with Ctrl+C. Run `npm run build` followed by `npm start`. Repeat steps 2–3 in another fresh browser profile at the same URL. Stop with Ctrl+C.
5. Inspect `src/app/transcribe/`, `public/workers/whisper-check.js` and `scripts/prepare-assets.mjs` for the test inputs, worker options and asset sources.

**Next checkpoint.** Await approval for 2B. Live microphone transcription, engine parity and the protected HTTPS preview remain for 2B/2C. V-03 and the release checks are still open.

### 2026-12-03 — Stage 2B / transcription engine migration

**Status.** Passed the local 2B checkpoint. Before implementation the owner independently observed all three Stage 2A checks passing in development and production and approved 2B. The live workspace now runs at `/transcribe`. The original three-check screen is available at `/compatibility`.

**Implementation.** The framework-independent modules in `src/lib/transcription/` own capture, PCM framing, per-frame Silero state, speech segmentation, the worker client, inference queues and session lifecycle. The React hook in `src/hooks/use-transcription.ts` subscribes to text/status/diagnostic snapshots and releases the engine on unmount. Both routes share the same Silero adapter and pinned module worker. No new packages were required. The worklet and model bytes still come from the preserved prototype. `git diff c06bf5c --exit-code -- prototype` returned 0.

**Behavior.** Start opens the selected or default microphone after model initialization. A failed start preserves the previous draft. Stop releases the microphone, drains the VAD and existing Whisper work, pads the final partial frame, drains VAD, flushes speech and drains Whisper again. Models stay loaded across starts within the workspace. Closing the worklet port can still discard messages in transit at Stop. The padding and drain assertions cover samples delivered to the assembler. Frame/drop counters cannot detect messages that never arrived.

**Automated evidence.** `npm test` passed all 29 cases using Node's built-in test runner. Tests compared segment samples, metadata and order with the frozen segmenter and checked partial-frame ownership/padding, both in-flight-inclusive caps, gap recovery, inference failure, retry, worker message IDs/transfers, 300 s initialization and 60 s inference deadlines, shutdown under load and disposal during pending operations. `npm run lint`, `npm run typecheck` and `npm run build` passed. The production build generated both application routes.

**Browser evidence.** A local Playwright driver used Edge 158.0.4370.45 with real WebGPU Whisper, WASM Silero, and a virtual input playing the synthesized sentence “The library is open today.” Development and production both produced captions. In the comparison run, the prototype produced “The brewery is open today.” Development produced “The library is open today.” Production produced the prototype wording. Each of those three runs finished with one completed segment, both queues empty and zero reported drops or errors. An earlier development run also captured a trailing “The” from the looping fixture. This timing-sensitive speech check establishes the working audio path. Exact segmentation comparisons use identical frame inputs in the automated suite.

**Lifecycle evidence.** In each app build the page opened without requesting capture. Canceling a restart kept the draft. A simulated permission denial on a confirmed restart also kept the draft. A successful restart with an enumerated virtual device reused the single Whisper worker. After stopping the first session and navigating away during the second, both tracks were ended, the worker terminated and returning showed an idle, empty workspace. Production's separate compatibility check passed all three steps with Silero probability 0.0120 and no further microphone acquisition. Physical microphones and hosted HTTPS remain for the 2C acceptance run.

**Independent verification.** From the repository root with Node 24.18.0 and npm 11.16.0:

1. Run `npm ci`, `npm test`, `npm run lint`, `npm run typecheck` and `npm run dev`. Open `http://localhost:3000/transcribe` in a WebGPU-capable Edge or Chrome profile. The initial state should be **Idle** with no microphone prompt.
2. With consent, choose **System default** or an available input, start transcription and approve microphone access. Speak a short non-sensitive sentence and pause. Check that the page shows **Listening** only after capture opens, then displays finalized words. Click **Stop transcription**. Expect **Stopped**, the browser microphone indicator off, and empty queues with zero nominal drops/errors under **Session diagnostics**. Stop once during speech to observe finalization.
3. Click Start with a draft, then cancel the confirmation. Expect the draft to stay. Confirm a restart, speak again and stop. To check failed-start retention, deny microphone permission on a restart and confirm the prior draft is still visible. Restore permission to continue.
4. During another session, open **Browser compatibility** and confirm departure. Check microphone release. Run the synthetic compatibility check and expect three **Passed** rows. Return using **Transcription workspace** and expect an idle session. For comparison, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory prototype` in another terminal and visit `http://localhost:8000/`.
5. Stop development with Ctrl+C. Run `npm run build` followed by `npm start`, and repeat at `http://localhost:3000/transcribe`. Stop local servers with Ctrl+C.

**Next checkpoint.** Obtain approval for 2C before integrated browser acceptance and a protected HTTPS preview. V-03 and the deployment/privacy release checks remain open.

### 2026-12-03 — Stage 2C / integrated browser acceptance and protected preview

The owner independently confirmed the Stage 2B verification procedure and approved 2C. The build under test is `2a4befd`. The 2B workspace already contains the controls, status, warnings and diagnostics required for this checkpoint.

**Build verification.** From the repository root, `npm ci --offline --cache=/tmp/clearcaption-registry --no-audit` installed 392 packages from the populated cache. Node 24.18.0 and npm 11.16.0 ran all 29 tests, ESLint, strict type checking and the production build successfully. The production server ran on loopback port 3183 and the preserved prototype on port 3184.

**Preview source.** The CLI upload filter in `.vercelignore` excludes local environment files, build output, generated runtime assets and Windows metadata sidecars. It includes `prototype/pcm-processor.js` and `prototype/models/silero_vad.onnx`. The `npm run build` prebuild step copies them and the locked runtime files into the public paths.

A separate clean installation and production build using only the 30 tracked source files selected for upload also passed. Its generated public files matched the working build byte for byte. This was a local packaging check.

**Failure and keyboard verification.** Headless Windows Edge 158.0.4370.45 exercised the production server with a virtual microphone. Browser permission denial produced native `NotAllowedError`. An intentionally stale enumerated device ID produced native `OverconstrainedError`. In both cases the workspace displayed the relevant guidance and acquired no tracks. A controlled 48 kHz AudioContext produced the 16 kHz error, ended the track and closed the context. Retrying at 16 kHz reached Listening, Finalizing and Stopped. With GPU and software rasterization disabled, the dedicated worker reported that no WebGPU adapter was available on two attempts, both before microphone acquisition. Tab reached the compatibility link, labeled device selector, Start and diagnostics. Keyboard activation started and stopped capture and opened all nine diagnostic rows.


**Vercel preparation.** CLI 68.6.0 confirmed the `chris-47de` team uses Hobby. Created and linked `clearcaption` with the Next.js preset, Node 24.x, `npx --yes npm@11.16.0 ci` and `npm run build`. The API returned the Vercel Authentication setting `all_except_custom_domains` (Standard Protection). Linking created a local credential file excluded by both Git and the CLI upload filter. The first explicit `vercel deploy --environment preview` was rejected because the provider assigns the first deployment in a new project to Production. A production deployment requires separate owner approval. [Vercel Standard Protection](https://vercel.com/docs/deployment-protection#standard-protection) · [Hobby plan](https://vercel.com/docs/plans/hobby)

**Same-device speech comparison.** Windows 11 Home x64, Edge 158.0.4370.45, NVIDIA Ampere WebGPU. A virtual microphone played identical synthetic input to the frozen reference and the local production app. All cases ended with released tracks, zero queued items, and zero reported drops or inference/VAD errors.

| Input | Reference and production observations |
|---|---|
| Silence | Both completed zero segments and produced empty drafts. |
| Short phrase and pause, then restart | Both produced one 1,984 ms segment. The next session captured successfully. |
| Quiet phrase | At −18 dB relative to the synthetic recording, each produced one segment (2,016 ms reference, 1,984 ms app). This measures quiet voiced speech. |
| Sustained speech | Both emitted a 4,992 ms maximum-duration segment and a 2,112 ms continuation ending at a pause. Recognition differed on one repeated word. |
| Stop during speech | Neither had submitted a segment before Stop. Both submitted one final segment and drained it. Initial wall-clock-timed runs delivered different amounts of audio before cutoff. |

The owner answered “yes this sounds good” to the physical-microphone checklist after independently confirming 2B. Separate physical-device whisper timings, transcripts and counter readings were not supplied.

**Stop timing follow-up.** With each Stop triggered at 24,064 delivered samples, two warm trials with aligned speech onset produced matching 1,312 ms and 1,344 ms final segments and the same caption. Cold runs could start delivering samples at different offsets within the virtual microphone recording. No change to the engine, thresholds or worklet protocol was indicated. Audio still in transit when the port closes remains the documented limitation.

**Local network evidence.** Across the five production cases and the pause/restart repeat, the browser observed 200 HTTP GETs (65 during fresh loads and 135 during initialization), five local blob module events and zero HTTP request-body bytes. HTTP destinations were the app origin, Hugging Face and its model CDN. Query-bearing requests were framework prefetch or model initialization/cache redirects. Capture, Stop and restart generated no observed network requests or WebSocket events. A repeat observed no page WebRTC peers/data channels. The reference used 150 bodyless GETs and additionally contacted jsDelivr. The driver retained synthetic diagnostic counts and URL categories and omitted signed query values.

**First deployment.** The owner approved a static Production placeholder followed by a protected app Preview. From a separate directory, the CLI submitted a prebuilt single HTML page with `--prod --skip-domain`. Vercel returned READY with no production URL alias and Vercel Authentication enabled. The placeholder contains no application code or data.

**Hosted build and access gate.** Vercel reported READY for Preview deployment `dpl_F5eEdiJGbmcD2XAQfNd5h6M8HhWx`. Its log confirms the pinned npm install (392 packages), asset preparation, successful compilation of both routes and a 42 s build. Signed-out HTTPS requests to `/transcribe`, `/workers/whisper-worker.js` and `/models/silero_vad.onnx` each returned HTTP 302 to Vercel SSO. Tested application code is from `2a4befd`. [Protected preview workspace](https://clearcaption-eecx04aqd-chris-47de.vercel.app/transcribe)

**Independent reproduction.**

1. From the repository root run `npm ci`, `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, then `npm start`. Open `http://localhost:3000/transcribe`. In another terminal run `python3 -m http.server 8000 --bind 127.0.0.1 --directory prototype` and open `http://localhost:8000/` for comparison.
2. In a fresh signed-out browser open the protected preview workspace above. Expect Vercel sign-in. In an authorized browser visit the preview's `/compatibility` path and click **Run compatibility check**. Expect three Passed rows and no microphone prompt.
3. On each workspace use the same microphone and non-sensitive test phrases. Remain silent, say a short phrase and pause, whisper, speak continuously for more than five seconds, then stop mid-phrase. Check for pause and maximum-duration captions, a finalized tail, drained queues, zero nominal errors/drops and microphone release. Restart with another recognized input if available.
4. For the preview privacy check, open DevTools Network before the fresh workspace load, enable **Preserve log**, and include **All** request types. Check destinations, query parameters, request payloads and outgoing WebSocket frames during initialization, capture, Stop and restart. Expect model downloads from Hugging Face/CDN, application assets and ordinary Vercel infrastructure activity. Record any unexpected outbound payload by type and destination. Keep session cookies, signed download URLs, private speech and raw HAR files out of the project log.
5. For the hosted build record run `npx vercel inspect clearcaption-eecx04aqd-chris-47de.vercel.app --logs --scope chris-47de` from an authorized CLI session. The approved placeholder is the only content assigned the Production environment.

**Signed-in preview smoke test (owner-reported).** On the protected HTTPS deployment, the owner reported that all three browser compatibility checks passed, captions appeared and the microphone released. Signed-out protection was independently tested as described above. The local request trace and the owner's signed-in browser observations are separate evidence.

In a follow-up preview test, the owner confirmed that the opening phrase finalized after a pause, the draft stayed unchanged through silence, and another caption appeared during continuous speech around the five-second limit. Timing was observed by eye. The displayed text repeated “have” once. The exact split point and cause of the repetition remain unverified.

**Hosted network observations.** The owner saw Fetch, WASM and Script entries during loading. In their regular signed-in browser they confirmed that the only new Network row during speech, Stop and restart was a GET to the preview's `/worklets/pcm-processor.js`. Each Start opens a new audio context and loads this static module. Its message port transfers samples inside the browser. The identity provider declined sign-in from the separate automated browser, so the detailed request-body and WebSocket measurements above apply to the local production build. The hosted evidence is the owner's Network panel observation.

**Checkpoint decision.** The same-device comparison, local production traffic inspection and protected preview smoke test satisfy the Stage 2C exit check within the evidence described above. The prototype remains at its Stage 1 baseline. Obtain owner approval before Stage 3.

### 2026-12-04 — Independent 2C sign-off and Stage 3

The owner completed the 2C reproduction steps on the protected preview and reported successful transcription, microphone access and compatibility checks. They approved starting Stage 3.

**Database implementation.** The versioned migration creates profiles and transcripts with row-level security. Each auth user gets a standard profile from a trigger, including users already present at migration time. The role and record ownership are operator-controlled. Owners may update caption size (small, medium or large), contrast and auto-scroll. Titles allow 1–160 characters and text allows 1–100,000 characters. Both must contain non-whitespace text. Duration is optional and nonnegative in whole seconds. Deleting an auth user cascades to the profile and its transcripts. Cross-user administrator access is read-only.

**Database verification.** The migration and 44 rollback-only SQL assertions passed against embedded PostgreSQL 19.0 (PGlite 0.6.1) with a test implementation of the Supabase auth interface. The final fixture counts were zero. The tests cover default roles, owner CRUD, cross-user visibility, forbidden writes, anonymous access, constraints and cascade deletion. Hosted Auth and PostgREST verification requires the dedicated development project and three synthetic accounts.

**Next.js implementation and verification.** The app pins Supabase JS 2.120.0 and SSR 0.12.7. The sign-in form uses email and password. Protected server pages and APIs validate the user with Supabase Auth, read their role from the profile, and query data using that user's session. The proxy refreshes session cookies. The read-only `/api/transcripts/[id]` and `/api/admin/summary` routes allow direct checks of access to a saved record and the admin profile count. The authenticated workspace uses the existing client-side transcription engine. All 29 engine tests, ESLint, type checking and a production build passed. Turbopack needed a clean generated cache and permission to bind a local port. This first build verified compilation before the hosted project settings were supplied.

**Independent setup and verification.**

1. Create a dedicated project in a Free Supabase organization. From a WSL terminal, sign in with `npx --yes supabase@3.5.0 login`. Keep the verification code in that terminal. From the repository, link using `npx --yes supabase@3.5.0 link --project-ref YOUR_PROJECT_REF`. Confirm the linked target is the intended development project before applying the migration.
2. Preview the auth configuration with `npx --yes supabase@3.5.0 config diff --remote`. Apply the signup setting with `npx --yes supabase@3.5.0 config push --remote` after confirming the diff. Run `npx --yes supabase@3.5.0 db push --remote --dry-run`, then `npx --yes supabase@3.5.0 db push --remote`. The expected migration is `20261204000100_clearcaption_accounts.sql`. To rerun the SQL checks against the isolated development database, run `psql -X -v ON_ERROR_STOP=1 -f supabase/tests/authorization.sql` with an operator connection configured privately in the environment.
3. Add the project URL and **publishable** key from the project's Connect dialog to the two names listed in `.env.example` in your ignored `.env.local`. Preserve any existing local entries. The Next.js app uses the publishable key and the signed-in user's session. No operator or secret key belongs in the app. Populate the public build variables before building the app.
4. Provision three confirmed synthetic password accounts using a trusted operator session in Authentication → Users. Record unique credentials privately. Promote only the intended admin by verified auth user UUID, as the database operator: `update public.profiles set role = 'admin' where id = 'VERIFIED_ADMIN_UUID' returning id, role;` Expect one returned row. Both other users should retain the standard role.
5. Run `npm ci`, `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` and `npm start`. In a separate terminal set the three pairs of `CLEARCAPTION_TEST_{USER_A,USER_B,ADMIN}_{EMAIL,PASSWORD}` in a private, Git-ignored `.env.stage3-test`. Run `CLEARCAPTION_TEST_APP_URL=http://127.0.0.1:3000 node --env-file=.env.local --env-file=.env.stage3-test scripts/verify-access.mjs` to exercise Supabase and the Next.js routes. The test creates synthetic records with a unique title, cleans them up and signs out its sessions.
6. At `http://localhost:3000/transcribe`, verify a signed-out redirect, an accessible invalid-password error, sign-in and sign-out for each demo role, and denial of direct `/admin` navigation for the standard user. Expect the administrator to see the profile count. The Stage 3 gate requires results from real user sessions before starting Stage 4.

**Hosted checkpoint, December 4.** The owner created the Free `clearcaption-dev` project in US East and signed in to CLI 3.5.0. The project reported healthy. The config diff had one declared change, disabling public signup. The remote push applied that setting. The migration dry run listed only `20261204000100_clearcaption_accounts.sql`. The command `supabase db push --remote --skip-vault --yes` applied it. The 44 SQL assertions then passed on the hosted database using `supabase db query --remote --file supabase/tests/authorization.sql --yes`. The three confirmed synthetic password accounts were provisioned through the Auth Admin API. An operator updated the intended admin profile by verified UUID. The local app has the project URL and publishable key. The private test logins are in the Git-ignored `.env.stage3-test` file with owner-only read/write permissions.

**Production app and real sessions.** A clean `npm ci` installed 407 packages. All 29 unit tests, lint, type checking and the production build passed with the hosted project settings. npm reported the existing ESLint 9 support warning and blocked a transitive protobufjs postinstall. The app ran on `http://127.0.0.1:3183`. The access verifier from step 5 passed using all three accounts and real Supabase Auth, PostgREST and Next.js APIs. Standard users saw only their own profiles and transcripts. Admin could read across accounts. Cross-user writes, role changes and ownership changes were denied. The current app endpoint supports transcript reads; cross-user mutation requests to it were rejected as unsupported methods. The database separately enforced the ownership rule on supported write operations. Repeat these route-level mutation tests when Stage 4 adds write endpoints. A final operator count found one admin, two standard users and zero saved transcripts.

**Browser verification.** Automated Windows Edge 158.0.4370.45 testing of the local production app with the hosted accounts confirmed the signed-out redirect, accessible invalid-password error, successful sign-in and sign-out for both roles, standard-user access after a reload, direct standard-user admin page/API denial (404/403) and successful admin page and summary access (200). The admin API returned 401 after sign-out. A scan of 81 source and client-bundle files found zero matches for the generated demo passwords. The prototype matched its frozen baseline. The existing protected Vercel preview still serves Stage 2C. Stage 3 satisfies V-01, V-02 and the applicable part of V-08. The next checkpoint is Stage 4 with owner approval.

**Independent owner verification.** The owner confirmed that the test accounts behaved as expected and that the administrator could open the admin page and see three profiles. From the repository root, the owner ran `node --env-file=.env.local --env-file=.env.stage3-test scripts/verify-access.mjs` against hosted Supabase and observed both PASS lines. Afterward, the owner inspected the tables in the Supabase dashboard and found three profiles (one admin and two standard users) and zero transcripts, confirming cleanup of the test records.

### 2026-12-04 — Stage 4 workspace, transcript library and administration

The owner approved Stage 4 after independently verifying Stage 3 and confirming that a user can export a draft without saving. The workspace keeps finalized text editable in browser memory. **Export .txt** creates a local file, including when the title is empty. **Save transcript** requires a title and discloses Supabase storage and administrator access. Preferences for caption size, contrast and auto-scroll apply immediately and persist to the signed-in profile when explicitly saved.

The personal library lists the owner's records in pages of 25. Owners can open, edit, rename, export and delete a record after confirmation. The administrator view includes profile and saved transcript counts, paginated lists, ownership, profile details and read-only access to another person's saved record. Stage 4 adds no runtime packages. API usage reporting remains conditional on the Stage 5 provider decision.

**Schema and verification.** The CLI dry run on `clearcaption-dev` listed only `20261204000200_transcript_save_requests.sql`. The migration was applied with `supabase db push --remote --skip-vault --yes`. It adds an optional request UUID and a unique index scoped to its owner. Existing records remain valid. A retry can recover a committed save after a lost response. Ownership and role checks use the signed-in user's database session.

All 33 unit tests, ESLint, strict type checking and the production build passed. The five live access-verifier checks passed against hosted Supabase and the local production app on port 3184. They covered role isolation, anonymous and cross-origin denial, owner-only writes, invalid input, concurrent saves returning one record ID, pagination, preferences and cleanup. The verifier uses synthetic accounts and restores the preferences it changes.

**Independent verification.**

1. With the existing development project settings in `.env.local`, run `npm test`, `npm run lint`, `npm run typecheck` and `npm run build`. To start a fresh server use `npm start -- --hostname 127.0.0.1 --port 3184`. Open `http://127.0.0.1:3184/transcribe` and sign in as a standard demo user. The earlier hosted preview is the Stage 2C build.
2. Open **Caption preferences** using the keyboard. Change the size, contrast and auto-scroll, then select **Save preferences**. Sign out and sign back in. Verify the choices persist and affect live captions. Start capture, speak a synthetic phrase, pause and stop. Expect a released mic and an editable draft.
3. Record the current number of rows in Supabase's `transcripts` table. Edit the draft to include two lines and a non-ASCII character, leave the title empty, and click **Export .txt**. Open the downloaded file, compare its text and line breaks, and refresh the Supabase table. The count should stay the same. The draft should remain available.
4. Enter a synthetic title and select **Save transcript**. Open **My transcripts**, reload, and reopen the saved entry after signing out and back in. Edit the title and text, save, then export the saved version and compare it. With the admin account, open **Administration**, locate the same entry and its owner, and confirm the cross-user detail is read-only. Return as the owner, cancel a deletion once, then confirm deletion. The entry should disappear. Restore your initial preferences.
5. To repeat the five automated API and database checks with the local app running, use `CLEARCAPTION_TEST_APP_URL=http://127.0.0.1:3184 node --env-file=.env.local --env-file=.env.stage3-test scripts/verify-access.mjs`. Use the three dedicated demo accounts. Temporary transcripts are removed after the run.

**Browser evidence.** Automated Windows Edge 158.0.4370.45 checks on the local production build used a virtual microphone playing synthetic speech, real WebGPU transcription and the three hosted demo accounts. Keyboard activation started capture. Longer captions stayed in place with auto-scroll disabled and scrolled with it enabled in an overflowing caption area. Preferences survived sign-out and sign-in. Stop finalized the draft with empty queues and zero reported drops or errors.

With an empty title, Export downloaded `transcript.txt` containing the exact edited UTF-8 text and line breaks. The browser observed zero outgoing HTTP requests or WebSocket messages during that export. The saved transcript count stayed at zero. A controlled HTTP 503 on Save preserved the edited title and text. An explicit retry created one record with a positive duration. Renaming, editing, reloading and signing back in preserved the changes. Exporting the saved record returned the expected bytes. The administrator opened the read-only detail, and a different standard user could neither list nor open it. Canceling deletion kept the record and confirming removed it. The final database count was zero, and the original preferences were restored.

**Restart and clear regression.** The workspace now displays live text only during capture and finalization. An Edge rerun on the final production build confirmed visible keyboard focus, real microphone-fixture captions and draft preservation when restart was canceled. During a controlled microphone denial, the opening state showed no stale captions, and the edited title and text returned intact. Canceling Clear preserved them. Confirming Clear emptied both, disabled export and kept the draft empty through a second failed restart. The rerun made no database writes.

**Checkpoint decision.** Stage 4 passed V-04, V-05, V-06 and repeat V-02. The functioning prototype and its model, segmentation and queue settings are unchanged. Stop here for independent review before Stage 5.

### 2026-12-04 — Independent Stage 4 acceptance and Stage 5A provider comparison

The owner reproduced export without saving, observed new Supabase rows only on explicit save, confirmed read-only admin access to stored transcripts, and reported all automated API/database checks passed. The owner approved starting Stage 5. The choice of provider and the data it receives remain owner decisions.

| Candidate | Product fit and data flow | Free plan and setup |
|---|---|---|
| Merriam-Webster Learner’s Dictionary | A signed-in reader types one unfamiliar word and clicks **Look up**. The backend sends that word and the app key to the dictionary. No transcript ID, surrounding text, account identity or audio is needed. | Noncommercial license, 1,000 queries per day per reference/key, maximum two references. Registration and email verification provide a product-specific key. Display the required logo. The license describes developer IP/key logs and usage counts; a retention period for lookup terms was not established. Commercial use or greater volume requires separate licensing. [Product and endpoint](https://dictionaryapi.com/products/api-learners-dictionary) · [Licensing and data collection](https://dictionaryapi.com/info/terms-of-service) · [Registration and logo requirements](https://dictionaryapi.com/info/frequently-asked-questions) |
| Resend transactional email | A user submits a predefined accessibility feedback category to a fixed support mailbox. The provider receives sender, recipient and category. No free-text caption or transcript is needed. | Free plan lists 100 emails/day, 3,000/month and 30-day retention. Keep transactional overages disabled. An API key is needed. The test sender can deliver only to the account owner's email; other recipients require a verified sending domain. [Pricing and overages](https://resend.com/pricing) · [Sender restrictions](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) |

**Approved provider and scope.** For an educational, noncommercial demo, use one Learner’s Dictionary key dedicated to ClearCaption. Put a single-word input beside the captions and disclose the destination before the user submits. Proposed limits are 10 requests per user and 100 across the app per UTC day, at most one provider request per submitted word and no automatic retries. Reserve each attempt atomically in Supabase before contacting the provider. Fail closed when the quota cannot be reserved. Store counts only and omit outbound URLs from logs because the provider puts the key in the query string. The license restricts automated or recorded queries without written approval, so automated tests should use a mock and the deployed live check should be a person manually looking up a synthetic example word. The owner approved this dictionary integration for the educational demo. The owner confirmed access to the key. Store it privately in `.env.local` as the server-only variable `MERRIAM_WEBSTER_API_KEY` and configure it separately for the intended Vercel environment at deployment. The template contains only the variable name. V-07 remains open.

### 2026-12-04 — Stage 5B dictionary lookup

**Implementation.** The owner configured the product-specific key in the ignored local environment file. The optional workspace form accepts a single typed word, discloses the destination and submits only on explicit action. The official logo is served locally. The signed-in, same-origin `POST /api/dictionary` validates the request, reserves one attempt, and makes one server-side HTTPS call to `www.dictionaryapi.com/api/v3/references/learners/json/{word}` with a six-second deadline. It returns up to five definitions. Spelling suggestions without a matching entry yield a no-definition message. The app omits query URLs, keys and response bodies from its logs. [Learner’s Dictionary API](https://dictionaryapi.com/products/api-learners-dictionary) · [Branding guide](https://dictionaryapi.com/info/branding-guidelines)

**Quota.** The dry run listed only `20261204000300_dictionary_quota.sql`. The verified migration was applied to the linked `clearcaption-dev` project. A transaction serializes reservations for a UTC date and commits both the caller and global counts together. A provider timeout or error consumes the reserved attempt. No lookup is sent when accounting fails. Earlier reservations still count toward the global limit if an account is removed. The counters store dates, user IDs and counts. The hosted rollback suite passed with `supabase db query --remote --file supabase/tests/dictionary_quota.sql --yes`.

**Automated evidence.** All 39 unit tests, ESLint, strict type checking and the production build passed. The provider tests used mock responses. On a disposable PostgreSQL 17.12 database, 20 concurrent requests by one user produced exactly 10 reservations. With 95 global attempts used, 20 distinct users competing for the remaining five slots received exactly five reservations. Run `node supabase/tests/dictionary_concurrency.mjs` with the local PostgreSQL tools and test driver described in that file.

**Browser and privacy evidence.** Windows Edge 158.0.4370.45 verified keyboard use, invalid input, success, no match, quota, timeout and provider outage with responses intercepted in the local production build. Prior to submission, no dictionary request was observed. During the simulated outage, synthetic microphone transcription, exact local text export, saving, reading, editing and deleting still worked. The test removed its synthetic transcript. Source files and local client build assets were checked for the configured dictionary key and no matches were found.

**Deployment and independent verification.** Vercel reported READY for protected Preview deployment `dpl_8TK73T2b5t5DhNDiCpCU3HQcHW6s`. Its Supabase settings are scoped to Preview and the dictionary key is a sensitive Preview variable. A signed-out request to `/api/dictionary` received HTTP 302. For V-07, sign in to Vercel and then to a ClearCaption demo account. Open **Dictionary lookup**, type the ordinary test word **caption**, and click **Look up** once. Expect at least one definition. This action requires no microphone session or saved transcript. The owner confirmed that the deployed lookup returned correct definitions for “caption”. [Stage 5 Preview workspace](https://clearcaption-9uxlu6jls-chris-47de.vercel.app/transcribe)

**Stage 5 checkpoint.** Following the owner’s live lookup, a read-only Supabase query returned one global attempt and one attempt summed across user counters for the UTC day. The owner independently confirmed in Supabase that their account showed one lookup used and nine remaining. Together with the recorded automated authorization, quota and outage checks, this completes V-07. Stage 6 requires separate approval.

**December 6 display wording.** The lookup panel labels its definition source “Merriam-Webster’s Learner’s Dictionary.” ClearCaption displays text definitions. The upstream API product is [Merriam-Webster’s Learner’s Dictionary with Audio](https://dictionaryapi.com/products/api-learners-dictionary).


### 2026-12-06 — Stage 6 production release candidate

The owner approved Stage 6 and a private source repository. Vercel deployed the app to the production alias, deployment `dpl_3GcZqrvmc8KDnMQYKrfkMr1xefE7` (READY). The root redirects to the workspace, a signed-out workspace request redirects to the app’s sign-in page, sign-in returns 200, the admin API returns 401, and the AudioWorklet asset returns 200. An evaluator can reach sign-in without a Vercel account. [Production app](https://clearcaption.vercel.app) · [Private repository](https://github.com/chrisjs23/clearcaption)

**Infrastructure.** Production has the two public Supabase settings and the sensitive server-side dictionary key. The linked Supabase Free demo database already had all three migrations. The reviewed, production-scoped Auth change set its Site URL to the production alias. A second config diff found zero declared differences, public signup remains closed and the additional redirect list is empty. Preview and Production share this backend and its daily quotas.

| Verification | Result on release candidate |
|---|---|
| Build and source | Clean `npm ci`, 39 unit tests, ESLint, TypeScript and Next.js production build passed. The production dependency audit reported zero known advisories. A credential scan checked eight commits, the working tree, browser and prerendered output, and public assets. No matches. The reference prototype matches the original baseline. |
| V-01, V-02, V-04, V-06 | Fresh Windows Edge 158.0.4370.61 checked sign-in/out, invalid password feedback, standard-user denial on admin routes, preference persistence and administrator read-only access. All five access-script groups passed on the production origin, including direct application and Supabase checks with three real demo sessions. Both rollback-only SQL suites passed on the shared demo database. |
| V-03, V-05, V-08 | A fresh Edge profile passed all three compatibility checks without opening the microphone. Synthetic short and sustained speech produced three segments, initial silence produced none, stop drained both queues and released all tracks, and restart worked. Diagnostics showed zero errors or drops. A simulated microphone denial produced feedback. Unsaved export matched the edited UTF-8 draft and left the library unchanged. During capture, unsaved export and restart the browser observed seven bodyless read requests to the production host, no speech in queries and no outgoing WebSocket frames. A simulated save failure preserved the draft. Owner save, rename, edit, reload, export and deletion passed. The temporary record was removed and preferences restored. |
| V-07, V-09 | Production hosting, authentication, model loading and role workflows passed. Provider behavior and outage tests use mocks. Hosted quota assertions passed. Stage 5 recorded a human lookup on Preview and disposable PostgreSQL concurrency tests. The owner subsequently confirmed browser compatibility, working transcription and live dictionary lookup on the production alias using the presentation laptop. |

**Presentation accounts.** The standard handoff account owns *Listening practice*. A second standard account owns *Workshop agenda*. The actual production API returned each example to its owner and the administrator, and returned 404 to the other standard user. Setup, verification commands and the presentation walkthrough are in the [README](README.md). The operator's local ignored `.env.submission.txt` contains only the app/repository URLs and the two handoff logins (owner-only permissions). The owner will need to grant the instructor private repository access and deliver the login file through the private submission channel.

**Release source verification.** GitHub confirmed the private repository and its default branch `main`. A fresh Linux checkout of release commit `0ec83eb`, without either private environment file, installed 407 packages and passed 39 tests, lint, type checking and the production build. npm reported the pinned ESLint version is out of support and skipped an unapproved optional install script for protobufjs. The final 92 Git-eligible files and 90 Vercel build-log lines contained no configured private values. The runtime log query returned no entries during the sampled window. The signed-out production dictionary route returned 401.

**Accessibility and device checks.** In the deployed workspace the keyboard opened the preference panel and focused caption size. In an overflowing caption box, auto-scroll followed new text, held the reading position when disabled and resumed when enabled. Simulated microphone disconnection showed actionable feedback. A subsequent session opened and released the device.

**Independent release check.** Open [the production workspace](https://clearcaption.vercel.app/transcribe) on the presentation machine with the standard account. Run **Browser compatibility**, then **Start**, speak a short synthetic phrase, pause and **Stop**. Expect three passing checks, finalized captions and microphone release. In **Dictionary lookup**, submit **caption** once. Verify definitions appear and the attribution reads “Merriam-Webster’s Learner’s Dictionary.” Optionally reproduce the usage-counter check with the README queries. The owner’s verification result is recorded below.

**V-10 and difficult speech.** Windows Edge 158.0.4370.61 on a GeForce RTX 3060 Laptop GPU recorded a looped synthetic video audio stream for 15 minutes on Production. The fixture played speech at 1.33× speed with seeded pink noise after the opening four seconds. The browser harness supplied the decoded audio as a local MediaStream. The app ran its production worklet, VAD and Whisper pipeline. Stop finalized 171 segments (9,927 characters), released the stream and drained both queues. All eight selected fixture words appeared. Cumulative error and drop counters stayed at zero, and restart produced two segments. Unsaved audio and captions stayed local.

The [20 measurement samples](docs/stability-samples.csv) cover baseline, listening, each active minute, stop and restart. Across active minutes 1–15 the latest inference took 208–774 ms and Edge working sets totaled 2,045–2,154 MiB. The browser measured 534 MiB before loading, 2,143 MiB at Stop and 2,145 MiB after restart/Stop. Total GPU usage ranged from 1,919–2,568 MiB across the minute samples. Windows RAM in use ranged from 9,728–14,697 MiB. Samples sum Windows working sets for the isolated Edge process tree, use OS total minus free memory for system usage and read device-wide memory from `nvidia-smi`. Shared pages can count twice. Other processes contributed to system/GPU measurements, including other brief release checks early in the run. Momentary backlogs between samples and behavior beyond 15 minutes remain unmeasured. This single test supports continuous processing under the synthetic conditions; speech accuracy across speakers and rooms remains unmeasured.

**Independent production acceptance, December 6.** The owner reported that the browser compatibility checks passed on the presentation laptop and that transcription and dictionary lookup worked. Together with the automated production checks above, this closes V-07 and V-09. The owner has begun the instructor handoff. Delivery of repository access and the private demo logins remains open until complete.

## 13. Multilingual transcription — Select the spoken language for live captions

**Outcome.** On `/transcribe`, a user can choose the language they intend to speak, press Start and receive captions in that language. The defaults are English on first opening the workspace, one language per recording, and the last selection available for the next recording while the workspace stays open. The selector offers the 99 language codes declared by the multilingual Tiny checkpoint. Recognition quality can vary by language.

### Implementation checklist

| Order | File | Change |
|---|---|---|
| 1 | `src/lib/transcription/languages.ts` (new) | Check in a typed list of code and display-name pairs from the pinned model’s `lang_to_id`. Strip the token delimiters and retain the exact Whisper codes (including `jw` for Javanese and `haw` for Hawaiian). List the ten most spoken languages worldwide in order by total speakers (first- and second-language speakers). The 2026 order is English (`en`), Mandarin Chinese (`zh`), Hindi (`hi`), Spanish (`es`), Standard Arabic (`ar`), French (`fr`), Bengali (`bn`), Portuguese (`pt`), Indonesian (`id`) and Urdu (`ur`). Build the second group from the remaining entries, sorted alphabetically by display name. Export both groups, the language-code type and the default `en`. [Ethnologue 200, 2026 edition](https://www.ethnologue.com/insights/ethnologue200/) |
| 2 | `public/workers/whisper-worker.js` | Replace `onnx-community/whisper-tiny.en` with `onnx-community/whisper-tiny` and set the existing `revision` constant to `ff4177021cc41f7db950912b73ea4fdf7d01d8e7`. Both `env.remotePathTemplate` and the pipeline’s `revision` option already use this constant. Read `language` on each transcribe message and call `transcriber(audio, { language, task: "transcribe" })`. Keep one cached WebGPU pipeline across sessions. |
| 3 | `src/lib/transcription/whisper-client.ts` | Add `language` to the `transcribe` variant of `WorkerRequest`. Have `WhisperClient.transcribe(segment, language)` send it alongside the audio. Keep the transferable buffer, request ID and timeout behavior. Every request carries its language, including the first inference on a replacement worker. Model initialization takes no language argument. |
| 4 | `src/lib/transcription/engine.ts` | Extend the Whisper dependency signature. Pass the language from `start(device, language)` to `open` and capture it in the existing segment callback as `audio => whisper.transcribe(audio, language)`. Default the engine’s language argument to English for existing `start()` callers. The closure covers queued segments and the tail flushed by Stop. |
| 5 | `src/hooks/use-transcription.ts` | Forward both arguments from the hook’s `start` function to the existing engine instance. Selecting a language should neither create a worker nor open the microphone. |
| 6 | `src/app/transcribe/workspace.tsx` | Add a labeled native **Spoken language** select beside the microphone control. Render two native `optgroup` elements labeled **Common languages** and **Other languages**, in that order. Hold the typed selection in workspace state, initialize it to English, and pass it through the existing Start and draft-discard flow. Use `disabled={!canStart}` so loading, recording and finalization use the selection made at Start. Changing the selection after Stop must preserve the displayed draft. |
| 7 | `REQUIREMENTS.md`, `README.md` | Add CAP-08 in §4.2, cover it under V-03 and remove multilingual recognition from the §8 deferred list. Keep §3 as the historical prototype baseline. Update the README introduction, usage instructions, model link, revision and attribution for the new checkpoint. Record which languages and hardware were actually tested. |

The pinned repository lists the default encoder and merged decoder ONNX files used by this app. Its generation config defines 99 language tokens and separate transcription and translation tasks. Transformers.js 4.3.2 falls back to English when the caller omits the language. Use the selector for explicit source-language transcription. [Pinned model files](https://huggingface.co/onnx-community/whisper-tiny/tree/ff4177021cc41f7db950912b73ea4fdf7d01d8e7) · [Pinned generation config](https://huggingface.co/onnx-community/whisper-tiny/blob/ff4177021cc41f7db950912b73ea4fdf7d01d8e7/generation_config.json)

**Integration scope.** The selection belongs to the recording in this design. The existing Supabase API accepts Unicode transcript text, and text export already uses UTF-8. Account preferences, language tags on saved records, automatic language detection, translation and dictionary localization are separate features. The frozen English prototype remains the comparison point. The existing `SessionPipeline` inserts a space between finalized segments, so include a multi-segment sample in a language such as Japanese when checking text presentation.

### Verification checklist

- [x] In `tests/whisper-client.test.mjs`, pass an explicit code at each inference call. Extend the request-correlation test to send two languages through one worker and assert each message’s code and audio. Extend the replacement-worker test to assert that the first inference carries its selected code.
- [x] In `tests/session.test.mjs`, use the existing model doubles to capture language arguments. Verify the default English path, a second session started in Spanish on the same engine, and a segment emitted during Stop. Each segment must carry the language selected for its own session.
- [x] Verify that **Common languages** contains exactly the ten codes in the order specified in step 1, with English first and selected by default. Confirm that **Other languages** contains the remaining 89 entries in alphabetical order and that a keyboard user can select from either group. Compare the combined values with the pinned generation config and the installed Transformers.js language mapping. Each of the 99 codes must appear exactly once. Run `npm test`, `npm run lint`, `npm run typecheck` and `npm run build`.
- [x] Serve the production build on the reference WebGPU browser. From a fresh browser profile, run the existing `/compatibility` check and inspect the network requests. Configuration, tokenizer, preprocessor, encoder and merged decoder must resolve from the multilingual repository at the pinned commit. The compatibility check verifies initialization. Verify recognition separately with speech.
- [x] On `/transcribe`, use a keyboard to select a language and start a recording. Record a known English phrase with the default, then a Spanish phrase with Spanish selected in the same workspace. Confirm recognizable captions in the spoken language, final output after Stop, drained queues, and zero nominal drops or inference errors. Changing the selection should preserve the previous draft until the user confirms a new session. Check that the second recording reuses the loaded model.
- [x] Record a non-Latin sample, inspect a multi-segment boundary, then edit, save, reopen and export the draft. Compare the saved and exported characters with the edited text. Record the phrases, languages, device, inference timings and observed errors alongside the new acceptance result in this plan.

### Local production-build verification, December 8, 2026

All 41 unit tests, lint, type checking and the production build passed. A fresh Windows Edge 158.0.4370.61 session on the presentation machine (NVIDIA Ampere WebGPU adapter) passed all three compatibility checks. The browser requested the config, tokenizer, preprocessor, generation config and both ONNX files at the pinned multilingual revision. The dropdown’s 99 unique codes matched the model config and the installed Transformers.js mapping. Keyboard navigation reached both groups and English was initially selected.

The test fed synthesized speech through a local MediaStream into the production audio worklet, Silero VAD and Whisper worker. All three recordings reused one worker, finalized with empty queues, and reported zero drops or inference errors. Changing languages preserved the existing draft. Last-segment inference times below are from one run.

| Selected language | Input | Observed captions | Segments | Last inference |
|---|---|---|---:|---:|
| English | The library is open today. | The library is open today. | 1 | 963 ms |
| Spanish | Buenos días. Hoy hace mucho calor. | Buenos días. Oee, hace mucho calor. | 1 | 522 ms |
| Russian | Доброе утро. Сегодня хорошая погода. (spoken twice with a pause) | Доброе утро. С今а днёха воша я подгонда. Доброе утро! Себондина хорошая погода! | 2 | 465 ms |

The two Russian segments joined with a space. Whisper misheard part of the phrase and inserted a Chinese character. After editing this draft, the UTF-8 export and the saved transcript reopened from the library matched the edited text exactly. The test removed its temporary saved record. These samples cover the local pipeline and text preservation. Recognition accuracy across the other 96 languages and real microphones requires separate evaluation.
