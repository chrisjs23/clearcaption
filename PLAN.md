# ClearCaption — Implementation Plan

**Status:** Proposed execution plan; prototype functionally verified, full-stack work pending  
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

**Status:** Functional implementation achieved in local tests; repository checkpoint still to confirm.

- [ ] Inventory `prototype/` and identify the exact working copies of `index.html`, `main.js`, `pcm-processor.js`, `silero-vad.js`, `speech-segmenter.js`, `whisper-worker.js` and `models/silero_vad.onnx`.
- [ ] Record current model IDs, versions, asset URLs, licenses and actual runtime configuration. Keep the existing model precision, segmentation parameters and queue behavior unless a compatibility fix is required.
- [ ] Verify local run instructions: `python -m http.server 8000 --directory prototype` (adjust only if repository layout differs).
- [ ] Record the observed prototype tests and their limitations in README or a test report. Preserve prior known-good behavior and commit the baseline.

**Checkpoint:** Identify the baseline commit and provide a short reproduction procedure. A new 30-minute stability run is not required at this checkpoint.

## 5. Stage 2 — Application foundation and transcription migration

**Objective:** Reproduce the existing engine inside the actual web application without simultaneously redesigning its algorithms.

### 2A. Initialize application

- [ ] Inspect the repository for existing package/config files. If absent, scaffold Next.js with TypeScript, App Router, Tailwind and linting without replacing `prototype/` or project documents.
- [ ] Add the required model-runtime dependencies with verified compatible versions. Prefer a reproducible npm installation and committed lockfile; document any CDN-loaded assets and version pins.
- [ ] Configure a minimal layout, development/test scripts and `.gitignore`. Commit `.env.example` with placeholder names only. Verify dev server, lint, typecheck and production build.
- [ ] Keep browser-only model imports, `Worker`, `AudioContext`, microphone access and runtime initialization out of server rendering. Initialize them from a client-side lifecycle or explicit action.
- [ ] Place worklet and model assets in a reproducible location such as `public/worklets/` and `public/models/`. Verify correct paths, content types, WASM assets and worker bundling. Check licenses and distribution requirements.

### 2B. Extract reusable engine components

Proposed structure (adapt to the repository; no need to create empty scaffolding):

```text
ClearCaption/
├── prototype/                     # preserve working reference
├── public/
│   ├── worklets/pcm-processor.js
│   └── models/silero_vad.onnx
├── src/
│   ├── app/
│   ├── components/
│   ├── hooks/useTranscription.ts
│   ├── lib/
│   │   ├── audio/audio-capture.ts
│   │   ├── transcription/
│   │   │   ├── transcription-engine.ts
│   │   │   ├── silero-vad.ts
│   │   │   ├── speech-segmenter.ts
│   │   │   ├── whisper-client.ts
│   │   │   └── types.ts
│   │   └── supabase/
│   └── workers/whisper-worker.ts
├── supabase/migrations/
├── tests/
├── PROJECT_OVERVIEW.md
├── REQUIREMENTS.md
├── PLAN.md
└── README.md
```

- [ ] Port the audio capture lifecycle and device selection. Maintain 16 kHz mono waveform input; if unsupported, show a clear error rather than silently passing wrong-rate audio.
- [ ] Port Silero wrapper and `SpeechSegmenter` with identical recurrent state, frame and duration semantics. Keep one sequential VAD pipeline independent of the sequential Whisper queue.
- [ ] Port worker initialization, request correlation, error handling, transferable audio buffers and worker reuse. Preserve the existing model ID, execution device and timeout behavior.
- [ ] Extract queue scheduling and session control from DOM-dependent `main.js` into a framework-independent engine. Expose status, transcript updates, diagnostics and lifecycle actions; do not read/write DOM from the engine.
- [ ] Implement a React hook that subscribes to engine state and exposes `initialize`/`start`/`stop`/`clear`/`dispose` as appropriate. Guard against duplicate initialization, overlapping sessions and stale callbacks on route changes or React development remounts. Release microphone and worker resources on disposal.
- [ ] Review shutdown order (stop capture, drain VAD, flush final audio, drain Whisper). Identify the prototype's potential in-flight AudioWorklet message loss and prevent late updates after session reset; document any unresolved final-frame limitation rather than promising lossless capture.
- [ ] Preserve explicit error/drop warnings and bounded queues. Do not place raw waveform data into React state or persist audio.

### 2C. Minimal integrated workspace and early deployment

- [ ] Render model loading, microphone selection, start/stop, transcript text and diagnostics in a simple client component. Keep UX polish for Stage 4.
- [ ] Add deterministic segmentation and buffering tests, including silence, pre-roll, pause, max duration, continuation, flush/reset and boundary-crossing samples. Mock model calls to verify queue ordering and lifecycle; use browser tests for actual inference.
- [ ] Verify short speech, whispering, silence, natural pause and maximum-duration segments, stopping during speech, repeated starts, permission failure and unsupported device handling. Compare against baseline behavior.
- [ ] Inspect network activity to ensure no audio/unsaved text uploads. Confirm external model/runtime downloads are expected.
- [ ] Deploy an initial HTTPS smoke build on the intended platform. Keep the test workspace protected or use a private preview with no real data; verify WebGPU, model downloads, worker and worklet assets in the production build.

**Checkpoint (V-03, partial V-08/V-09):** Integrated engine works in a real browser without changes to recognition/segmentation behavior, lint/typecheck/tests/build pass or have documented blockers, and early deployment risks are identified. Provide exact run/test commands, a manual verification script and any deployment errors. Do not start new model optimization work.

## 6. Stage 3 — Authentication, database and authorization

**Objective:** Establish the security boundary before introducing real persisted transcript workflows.

### 3A. Supabase setup

- [ ] Confirm access to the intended Supabase project (development/demo environment). Configure only necessary public project URL/publishable key and server secrets in environment settings; document variable names without values.
- [ ] Create version-controlled migrations for `profiles`, `transcripts`, and indexes/constraints. Add API usage storage after selecting the provider if needed. Define explicit title/content size limits and validated preferences. Use database-generated IDs/timestamps where appropriate.
- [ ] Define the profile provisioning path; default new profiles to `user`. Admin promotion only via trusted operator workflow. Avoid accepting role fields from untrusted sign-up metadata.
- [ ] Implement and test RLS and grants for all CRUD operations. Protect role fields and owner identity from mutation, including direct Supabase API calls. If using privileged SQL helper functions, restrict search path, grants and execution scope; avoid recursive RLS policies.

### 3B. Authentication and authorization

- [ ] Implement authenticated browser/server clients using the current supported Supabase/Next.js session pattern. Validate server-side identity for every protected operation; do not trust browser-supplied user IDs, role strings or UI visibility.
- [ ] Implement sign-in/out, protected application routes and role-aware navigation. Unauthorized API requests return an appropriate 401/403 or non-disclosing 404; unauthenticated page requests redirect to sign-in.
- [ ] Use the authenticated user's database context for normal CRUD, preserving RLS; do not expose or casually use service-role credentials.
- [ ] Provision admin, standard user A and a second standard user B for test isolation; use synthetic records. Public self-registration remains off by default. Share only the required two demo logins privately at handoff.
- [ ] Write integration tests for access control. With user A's actual token/session, attempt to list/read/update/delete B's transcript directly and via routes, create a transcript with B as owner, modify own role, change ownership, and invoke admin endpoints. Check DB policies as well as frontend routes. Confirm admin can read A and B records, but cannot modify them under the proposed read-only cross-user policy.

**Checkpoint (V-01, V-02, partial V-08):** Both demo roles authenticate. Unauthorized cross-user access and role escalation fail through direct backend/database tests. Do not proceed with persistent user content until isolation is verified. Record the migration application command and the exact test fixtures/results; do not include credentials.

## 7. Stage 4 — Product workflows and accessible UI

**Objective:** Connect the verified engine to a small, complete user-facing application.

### 4A. Workspace and settings

- [ ] Provide a simple landing/sign-in flow, authenticated navigation and `/transcribe` workspace (route names are proposed, not mandatory).
- [ ] Build clear idle/loading/listening/finalizing/error states, input device selection, keyboard-accessible start/stop and visible recording indicator.
- [ ] Show progressive finalized captions, adjustable text size, high contrast and optional auto-scroll. Avoid announcing the entire transcript on each update; use appropriate status semantics and test keyboard access/focus.
- [ ] Persist accessibility preferences without exposing role fields. Allow completed draft editing/clearing, local `.txt` export and explicit save. Disclose administrative visibility and applicable consent/data flow before saving.

### 4B. Transcript library

- [ ] Implement list, detail, create, rename/edit and delete endpoints with input validation, authenticated ownership and consistent error handling. Use bounded list queries and return only needed fields.
- [ ] Implement `/transcripts` and transcript detail/edit view, with confirmation for deletion and loading/empty/error states. Preserve unsaved draft if saving fails; avoid duplicate submissions.
- [ ] Verify persistence across reload/sign-out and exact text export. Keep export local and independent of any external API.

### 4C. Admin dashboard

- [ ] Implement `/admin` with cross-account profile and transcript visibility, counts and transcript detail. Keep cross-user operations read-only unless an approved requirement changes.
- [ ] Verify admin route handlers and RLS separately from role-based navigation. Avoid exposing unnecessary account metadata or private authentication data.
- [ ] Add API usage view only if straightforward and relevant to chosen integration.

**Checkpoint (V-04, V-05, V-06 plus repeat V-02):** Normal user can transcribe, customize, save, reload, edit, export and delete their records; admin can see test records across users; unauthorized data remains inaccessible. Demonstrate the whole flow from a clean sign-in. Core UI can be simple; no design polish should delay required functionality.

## 8. Stage 5 — External API selection and implementation

**Objective:** Satisfy the keyed live API requirement without creating avoidable costs or compromising the local-first design.

### 5A. Selection checkpoint (target Dec 4, parallel to application work)

- [ ] Compare shortlisted integrations against actual provider documentation: recurring free allocation, quota units, authentication, data retention/terms, commercial-use restrictions, overage behavior, key provisioning and required infrastructure. Do not assume earlier pricing estimates remain valid.
- [ ] Prefer an optional user-initiated feature, such as selected-text translation, dictionary lookup, advanced export or feedback notification. Confirm instructor acceptance before choosing a security-only API such as bot protection. Avoid dependency on a quota-limited external encryption service for basic saved transcript access.
- [ ] Choose exactly one feature/provider; record why it fits, what data leaves the app, exact quota policy and how billing will be capped. Confirm account/key availability before implementation. Do not create a paid subscription or accept overage risk without explicit approval.

### 5B. Implementation

- [ ] Implement a server-only provider adapter and authenticated route. Validate payload/size and authorize referenced transcripts before reading them. Send only required data after clear disclosure and user action.
- [ ] Add concurrency-safe usage reservation/checks for per-user and application-wide limits, using database transactions or equivalent. Fail closed if quota accounting unavailable. Set conservative limits below verified free allowance; avoid unbounded retry and log only safe operational metadata.
- [ ] Implement clear quota/timeout/unavailable states. Keep primary captioning, transcript management and local export available independently.
- [ ] Add automated tests with mocked provider responses for success, invalid/unauthorized request, quota exhausted, concurrency, provider failure. Make a real authenticated call in deployment to prove the requirement; avoid real private data in testing.

**Checkpoint (V-07):** Instructor can exercise a working external feature, provider credentials are not visible in client requests or bundles, quota enforcement is tested, and core functionality survives outage. Record provider, API endpoint, free-plan constraints and test evidence. No API feature is considered complete based on mocks alone.

## 9. Stage 6 — Release, security verification and presentation

### 6A. Production deployment

- [ ] Deploy Next.js frontend and backend with the intended Vercel environment, and apply Supabase migrations to the correct database. Confirm env vars, auth redirect URLs, HTTPS, build outputs, runtime paths, permissions, model license/asset handling and hosting limits.
- [ ] Provision synthetic demo data and the two handoff accounts. Verify both logins and normal user isolation on the deployed site. Keep demo credentials out of GitHub/README and logs.
- [ ] Execute V-01 through V-09 on the actual release candidate as appropriate. Record automated commands/results and manual browser evidence. Check network requests for raw audio or unexpected transcript uploads, unauthorized direct requests, role tampering, input validation and provider quota protections. Scan repository/current build and relevant history for secrets.
- [ ] Verify fresh browser model initialization, microphone access, start/stop, save, reload, edit, export, admin visibility and real external API operation. Test supported browser/hardware configuration; document unsupported configurations honestly. A local development success alone does not establish production readiness.

### 6B. Deferred validation (time permitting after required functionality)

- [ ] V-10: Run a 15–30 minute continuous speech/video-driven session. Log GPU memory with `nvidia-smi`, browser/system memory via OS metrics and application diagnostics (queue/drop/error counters and inference times). Record baseline, active, stopped and restart phases. Retained model memory after stop is expected; investigate sustained growth rather than requiring return to pre-load baseline.
- [ ] Test simultaneous speech/background noise and difficult speech; capture observed limitations. Avoid claiming a formal accuracy percentage without reference transcripts and evaluation.
- [ ] Consider only evidence-driven fixes. Do not add provisional captions, overlap, CPU fallback or additional workers solely to fill time. If V-10 cannot be run, document the unverified stability risk and do not call it passed.

### 6C. Documentation and handoff

- [ ] README: project purpose, screenshots if useful, setup, env variable names, migration/deployment steps, supported browser/hardware, model and library versions/licenses, privacy disclosures, external API and quotas, test commands/results and known limitations.
- [ ] Ensure `PROJECT_OVERVIEW.md`, `REQUIREMENTS.md` and `PLAN.md` are included in the repo; update any stale overview decisions or clearly point to the current requirements. Keep test data synthetic.
- [ ] Final release commit and working live URL. Provide GitHub repository and private admin/normal-user login details to the instructor.
- [ ] Prepare the presentation: business problem → local-first captioning demonstration → save/export → sign in as admin and show cross-user visibility → show normal user cannot access another account's record → demonstrate external API → explain security and remaining limitations.
- [ ] Prepare a short backup demo recording or screenshots with synthetic text if time permits. They do not replace the deployed application or role-testing credentials.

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
| External API | Open; release blocker | Select by Dec 4; verify free tier/key/terms and instructor fit; implement actual feature |
| Passport domain / topic approval | Not confirmed in current context | Verify designation and approval; do not invent them |
| Production worker/WASM/WebGPU | Unverified | Early HTTPS build and browser smoke test in Stage 2 |
| Database/hosting accounts | Proposed, access not confirmed | Configure or request needed access at appropriate checkpoint |
| Admin cross-user writes | Proposed read-only | Confirm against instructor expectations; keep backend/RLS consistent |
| Registration | Proposed closed demo accounts | Do not enable public signup until deliberate decision and abuse controls |
| End-of-session audio | Known prototype potential loss of queued worklet messages | Review while migrating; test stop during speech and document residual risk |
| Long-session resource usage | Deferred/unverified | V-10 after core release features; record hardware and limitations |
| Caption recognition errors | Known limitation | Preserve baseline; do not market as guaranteed accommodation replacement |
| Cost exposure | Open until API and hosting verified | Non-billable plans where possible, quotas, rate limits, no automatic paid upgrades |
| Dependency drift | Known risk from older demo repository | Pin working versions and commit lockfile; test builds rather than inheriting obsolete dependencies |

## 12. Implementation log

### 2026-12-03 — Stage 1 functional baseline (user-reported)
- Status: functional prototype; baseline commit and comprehensive test suite not confirmed.
- Established: prerecorded and microphone Whisper inference, persistent AudioWorklet capture, bounded sequential inference, Silero VAD, dynamic speech segmentation and dedicated Whisper worker.
- Evidence: five-second microphone inference in 699 ms; 10 completed dynamic segments and later six segments in roughly 25 seconds with no reported drops/errors and empty queues; successful informal silence, whispered speech, noise-only and start/stop tests. Interaction timings documented in conversation and summarized in requirements; no controlled causal performance conclusion.
- Decisions: preserve working model/segmentation settings; defer extended memory logging, speech with simultaneous background noise and further optimization; proceed with full-stack application foundation.
- Next: Stage 1 repository checkpoint, then Stage 2 migration and early deployment verification. Full-stack work not yet verified.
