# ClearCaption — Requirements

**Status:** MVP requirements baseline, proposed for review  
**Target presentation:** Tuesday, December 8, 2026  
**Companion documents:** `PROJECT_OVERVIEW.md` (vision and rationale), `PLAN.md` (implementation and verification)

## 1. Purpose and scope

ClearCaption is a browser-based, local-first speech transcription and accessibility application for workplace and educational settings. It helps people who are deaf or hard of hearing follow spoken discussions and retain transcripts without requiring paid cloud speech recognition. It is an assistive tool, not a guaranteed replacement for professional captioning or formal accommodations.

The MVP must deliver a working captioning workspace, authenticated personal transcript storage, administrator oversight, a meaningful authenticated external API integration, and a secure live deployment. The existing `prototype/` is the reference implementation for transcription behavior. This document supersedes the project overview where it records newer implementation decisions; it does not replace the overview's product rationale.

**Priority terminology:** MUST = required for MVP; SHOULD = preferred if time permits; DEFERRED = outside the initial release. Requirements are not considered implemented merely because they are documented here.

## 2. Assignment requirements

| ID | Requirement from challenge | ClearCaption acceptance evidence |
|---|---|---|
| CH-01 | Database stores application data | User profiles, roles, preferences and transcripts persist across sign-out/reload. |
| CH-02 | Users can sign in | Dedicated admin and standard-user accounts authenticate on the deployed app. |
| CH-03 | Admin sees everyone's data; standard user sees only their own; backend enforcement | Admin can view saved transcripts across accounts; standard users cannot read or mutate another user's data via API or database access. |
| CH-04 | At least one live external API requiring a key | A working product feature makes a real authenticated external request from the backend; credentials and quota controls are verified. |
| CH-05 | Frontend and backend deployed live | Public HTTPS link; authenticated frontend, backend routes and database work together. |
| CH-06 | No exposed secrets or personal data | No secrets in repository/client bundles/logs; no unauthorized access to private records; synthetic demo data. |

Required submission: live application URL, GitHub repository, one admin login and one standard-user login. Present on December 8. Supply demo credentials privately through the submission channel, not in source control or public documentation.

## 3. Established prototype baseline

Preserve `prototype/` as a known working reference; do not rewrite transcription algorithms during initial integration.

| Component | Current configuration or observed behavior |
|---|---|
| Speech recognition | Transformers.js 4.3.2; `onnx-community/whisper-tiny.en`; WebGPU; existing precision defaults |
| Capture | MediaDevices + AudioWorklet; 16 kHz mono Float32 PCM; persistent start/stop capture |
| Voice activity detection | Silero v5.1.2 ONNX via ONNX Runtime Web 1.22.0 / WASM, 512-sample frames (32 ms), recurrent state and context retained during a session |
| Dynamic segmentation | Activation 0.5, deactivation 0.35; 320 ms pre-roll; 512 ms end silence; 96 ms minimum speech; 160 ms trailing padding; 5 s maximum (4,992 ms frame-aligned) |
| Scheduling | Sequential VAD queue (160 pending frames maximum); separate sequential Whisper queue (3 pending segments maximum); visible error/drop counters |
| Whisper execution | Dedicated module Web Worker; reusable model across recording sessions; transfer audio buffers and await correlated responses |
| Transcript assembly | Append finalized segments; no overlapping windows or provisional captions yet |

Evidence from user-reported tests: prerecorded and microphone inference succeeded; five-second microphone sample processed in 699 ms; persistent capture and repeated start/stop worked; Silero rejected silence, keyboard sounds and tested microphone wind noise and recognized quiet/whispered speech. Dynamic segmentation produced both silence-terminated and maximum-duration segments, including a short continuation; one 10-segment test and one roughly 25-second test ended with zero reported drops/errors and empty queues. Worker-based interaction measurements were around 184–200 ms, compared with 184–208 ms idle and one 240 ms active-silence observation. These are informal observations, not controlled benchmarks or proof of general accuracy or worker performance gains.

The current local repository must be inspected before migration: the latest complete worker-based `main.js` and companion files have not been independently inspected in this document. Confirm actual versions/configuration against the working files and record discrepancies instead of silently changing behavior.

## 4. Functional requirements

### 4.1 Accounts and permissions

- **AUTH-01 (MUST):** Users can sign in and sign out using Supabase Auth. Invalid credentials produce an accessible error. Authenticated routes and private data are protected even when accessed directly.
- **AUTH-02 (MUST):** Persist a profile associated with the authenticated user. Assign the standard role by default. Provision administrator roles through a trusted operator or migration, never a client-supplied role.
- **AUTH-03 (MUST):** Use validated server-side identity and authoritative role information for authorization. Normal users may not elevate privileges or change ownership of records.
- **AUTH-04 (MUST):** Provision a dedicated admin and standard-user demo account. Provision a second standard account or equivalent isolated fixture to test cross-user access. Public self-registration is not required; closed/provisioned accounts are the proposed MVP default to reduce abuse.
- **AUTH-05 (MUST):** Users can view and update their own accessibility preferences; administrators can view application profiles across users. Do not expose password hashes, credentials, provider tokens or unrelated authentication metadata.

### 4.2 Transcription workspace

- **CAP-01 (MUST):** Capture audio only after explicit user activation and browser permission. Show a clear active capture indicator. Support the default microphone and selection among browser-recognized audio input devices where available.
- **CAP-02 (MUST):** Execute speech recognition and VAD on the user's device. Preserve verified prototype model and segmentation settings for initial integration. No raw audio upload or permanent raw audio storage.
- **CAP-03 (MUST):** Start, stop and restart transcription. Model initialization is visible; stop releases microphone tracks, drains pending operations and finalizes remaining valid speech. Retain loaded models between sessions as appropriate; dispose of workers and capture resources when the workspace is abandoned. Warn if audio is lost or inference fails.
- **CAP-04 (MUST):** Display finalized captions progressively after natural pauses or maximum-duration boundaries. Prevent unbounded raw-audio buffering and concurrent inference against a single stateful model; retain bounded queues and meaningful error reporting.
- **CAP-05 (MUST):** Keep transcript drafts in browser memory until an explicit save. Allow users to clear or edit the completed draft, then save or export it. Warn before intentionally discarding unsaved content where practical.
- **CAP-06 (MUST):** Provide understandable error states for denied microphone permission, missing device, unsupported WebGPU or sample-rate configuration, model initialization failure and interrupted inference. A failed transcription must not prevent access to the transcript library. Do not claim CPU fallback support until verified.
- **CAP-07 (MUST):** Reproduce the core prototype behavior in the integrated application before altering model parameters, adding overlap, or attempting accuracy/latency optimization.
- **CAP-08 (MUST)** Let the user select the spoken language before starting capture. Default to English and show the ten most spoken languages first, followed by the other 89 in alphabetical order. Transcribe every segment in the selected language through Stop. Allow a new selection between recordings and reuse the loaded multilingual Tiny model.

### 4.3 Accessibility and preferences

- **A11Y-01 (MUST):** Provide readable caption text, adjustable caption size, high-contrast display, and automatic scrolling that users can disable.
- **A11Y-02 (MUST):** Interactive controls have accessible names, visible focus, logical keyboard navigation, and understandable loading/error states. Do not rely solely on color to communicate state. Avoid repeatedly announcing the entire accumulating transcript to assistive technologies.
- **A11Y-03 (MUST):** Persist basic accessibility preferences to the user's account and apply them after sign-in. Provide sensible defaults.
- **A11Y-04 (SHOULD):** Responsive layout, distraction-free caption mode and a reduced-motion-friendly interface. Full accessibility certification is not part of the MVP.

### 4.4 Transcript library and export

- **TR-01 (MUST):** Save completed text under a user-supplied title, associated with the authenticated owner and timestamps. Record session duration when known. Persist across reload and sign-out.
- **TR-02 (MUST):** List and open saved transcripts; standard users see only their own; admins can see all saved records through authorized views.
- **TR-03 (MUST):** Owners can rename, edit and delete their own transcripts. Destructive actions require confirmation. Validate content/title/size at the server and handle empty and invalid inputs predictably.
- **TR-04 (MUST):** Export unsaved or saved text locally as `.txt`; export never requires a paid API or an external service. Use a safe filename and preserve readable text.
- **TR-05 (MUST):** Handle persistence failures without silently losing the unsaved draft. Display loading, empty, success and error states; avoid duplicate saves on repeated submission.

### 4.5 Administrator dashboard

- **ADM-01 (MUST):** Administrators can view application user profiles and saved transcripts across users, including ownership and basic metadata. Provide simple aggregate counts and a list/detail view.
- **ADM-02 (MUST):** Standard users cannot access administrator endpoints or data. Hiding navigation links is not authorization.
- **ADM-03 (MUST):** Disclose administrative visibility before saving transcripts. Do not represent saved transcripts as private from authorized administrators.
- **ADM-04 (SHOULD):** Show external API usage counters and limits where useful.
- **Proposed least-privilege decision:** Cross-user admin access is read-only for the MVP (the challenge requires visibility, not cross-user edits/deletes). Admins can manage their own transcripts; cross-user mutations, account management and role editing via UI are deferred unless explicitly approved.

### 4.6 External API

- **API-01 (MUST):** Select and implement one independent, meaningful external feature that makes a live API-key-authenticated request. A local model download, native browser API or Supabase alone is not the intended external integration. Provider and feature remain open decisions.
- **API-02 (MUST):** Call the service through an authenticated backend endpoint; keep the secret server-side. Authorize any referenced transcript before accessing or transmitting it. Validate request size and parameters; do not accept arbitrary outbound URLs or expose provider credentials.
- **API-03 (MUST):** Prefer a recurring free tier, infrequent or explicitly initiated calls, fixed per-user and global usage limits, and non-billable/no-overage settings where available. Enforce limits atomically or through an equivalent concurrency-safe mechanism. Verify actual quota units, provider terms and billing behavior at selection time; fail closed when usage cannot be tracked. Do not assume a free-tier allowance alone is a spending cap.
- **API-04 (MUST):** Core transcription, transcript CRUD and local export remain usable when the API is down or its quota is exhausted. Handle timeout, rate limit and provider errors gracefully. Do not retry indefinitely.
- **API-05 (MUST):** Never send raw audio. If the feature transmits transcript text or personal information, disclose the destination and purpose and require explicit user action/consent; send only necessary data. No sensitive request bodies in logs.

Candidate features: file conversion, selected-text translation, dictionary lookup, accessibility feedback notifications, account protection, or key management. Security-only integrations require instructor confirmation if their fit with the challenge is unclear. Prefer an optional content or support feature over making encryption/decryption depend on a quota-limited provider. Encryption at the application level is not currently required; no provider is selected in this document.

## 5. Technical and data requirements

Proposed stack: Next.js App Router, React, TypeScript, Tailwind CSS, Next.js server-side route handlers, Supabase Auth and PostgreSQL, Vercel hosting, GitHub. Native audio APIs, Transformers.js and ONNX Runtime Web remain the client-side inference dependencies. Verify supported versions and pin a working dependency lockfile; verify worker/model asset loading in a production build.

### 5.1 Minimal data model

| Entity | Required fields / constraints |
|---|---|
| `profiles` | `id` UUID primary key linked to auth user, `role` restricted to `user` or `admin`, accessibility preferences (validated fields or JSON), `created_at`; role not writable by normal users |
| `transcripts` | UUID primary key, `owner_id` linked to profile, nonempty bounded `title`, bounded `content`, `created_at`, `updated_at`, optional nonnegative `duration_seconds`; index owner and creation time; owner immutable through normal CRUD |
| API usage records/counters (if applicable) | authenticated actor, operation, quota period, reserved/consumed units and timestamps; no raw audio or transcript contents; concurrency-safe quota enforcement |

Database migrations and constraints are version controlled; all exposed tables have row-level security (RLS). Use a trusted role lookup with no recursive policy or writable-role bypass. Split role and preference update paths, or use column permissions/restricted functions to prevent self-promotion. Specify actual column types, validation bounds and deletion behavior during schema implementation; do not collect unnecessary personal information.

### 5.2 Permissions matrix (MVP)

| Action | Unauthenticated | Standard user | Admin |
|---|---|---|---|
| Sign in / public landing | Yes | Yes | Yes |
| Open authenticated workspace | No | Yes | Yes |
| Read own profile/preferences | No | Yes | Yes |
| Update own preferences (not role) | No | Yes | Yes |
| Create/read/update/delete own transcripts | No | Yes | Yes |
| View another user's saved transcripts/profiles | No | No | Yes |
| Change/delete another user's transcript | No | No | No (proposed least privilege) |
| Change role or ownership through normal UI/API | No | No | No |
| Invoke external feature | No | Within authorized scope/quota | Within authorized scope/quota |

Server-side authorization and database RLS must agree with this matrix. Any privileged service credentials must be narrowly scoped, server-only and never used to bypass ownership checks for ordinary CRUD. RLS is not a substitute for validating identity in server handlers.

## 6. Security, privacy and operations

- **SEC-01 (MUST):** Use HTTPS in deployment; supported localhost for development. Use secure session management appropriate to the auth framework. Validate sessions on protected routes; apply CSRF/origin defenses where relevant to cookie-authenticated mutations.
- **SEC-02 (MUST):** Protect database records with RLS for SELECT/INSERT/UPDATE/DELETE and appropriate grants. Test direct API/data-access attempts, including altered IDs, forged owner/role fields, bulk/list access and unauthorized mutations; deny by default.
- **SEC-03 (MUST):** Protect external API keys, service-role keys, database credentials and demo passwords in environment/secret stores. Commit `.env.example` with placeholders only; ignore actual env files. Public Supabase publishable/anon configuration may be exposed only with correctly enforced RLS. Scan repository history and client build for accidental secrets; rotate any exposed credential.
- **SEC-04 (MUST):** Validate user-provided values server-side, enforce bounded request sizes and render transcript content as text rather than executable HTML. Avoid sensitive payloads in telemetry, errors and logs.
- **SEC-05 (MUST):** Store only explicitly saved text and necessary metadata; use synthetic or non-sensitive demo data. Provide deletion of active saved records; disclose relevant provider backup retention rather than promising immediate irreversible erasure. Explain that local audio processing is not end-to-end encryption of saved transcripts.
- **SEC-06 (MUST):** Disclose model downloads, cloud storage on save, administrator visibility and any optional external text processing. Ask users to obtain necessary participant consent before recording/transcribing. No microphone activation without explicit action; no raw audio transmission.
- **OPS-01 (MUST):** Deploy frontend/backend and database, verify model assets, worker and WASM loading, network requests, secure contexts, authentication and API functionality on deployed HTTPS. Keep hosting and API usage within verified provider limits.
- **OPS-02 (MUST):** Document setup, environment variables, migrations, model provenance/license and usage limits, known supported hardware/browser configuration, limitations and deployment steps. Do not embed real credentials or private transcripts in docs/tests.

## 7. Acceptance and verification matrix

Use automated tests for deterministic logic, database policy/API access and critical workflows where practical; manual browser tests are required for actual microphone and WebGPU execution. Record commands, expected/actual results, failures and test environment. No test is presumed passed on the basis of this plan.

| Test ID | Covers | Pass condition |
|---|---|---|
| V-01 | AUTH-01–04 | Demo admin and user sign in/out; invalid/unauthenticated access fails; direct admin navigation denied for standard account. |
| V-02 | AUTH-02–05, SEC-02 | User A cannot read/list/update/delete user B's data via direct routes or Supabase client with A's token; forged owner/role changes denied; admin sees both accounts' records and cannot mutate others' transcripts under proposed policy. |
| V-03 | CAP-01–08 | Integrated browser captures and transcribes short and sustained speech; silence does not produce standalone captions in basic tests; start/stop/restart and device/permission errors handled; no reported drops/errors in nominal run; microphone released. English and selected non-English sessions produce captions in the spoken language, including the final segment. |
| V-04 | A11Y-01–03 | Keyboard controls usable; size/contrast/scroll options change behavior and persist across sign-in; loading and error states readable. |
| V-05 | TR-01–05 | Create/read/edit/rename/delete and reload a transcript; local `.txt` export matches text; save error preserves draft; invalid input rejected. |
| V-06 | ADM-01–03 | Admin can list users and view their saved records; normal account cannot; disclosure visible before save. |
| V-07 | API-01–05 | Real keyed external request succeeds; invalid/unauthorized requests denied; limits enforced including concurrent requests; simulated outage/quota exhaustion leaves core functions available. |
| V-08 | SEC-01–06 | No raw audio or unsaved transcript in outbound network traffic; only expected saved/explicitly submitted text leaves browser; no secrets in public build/repo; injection and ID tampering do not expose data. |
| V-09 | OPS-01–02, CH-05 | Fresh production visit, both accounts, local model initialization, save/reload/export, admin access and external feature work on deployed HTTPS; reproducible documentation and submission artifacts available. |
| V-10 | Deferred stability | 15–30 minute video-driven session with GPU/system/browser memory logs, background-noise and queue observations; record results when run. Not a prerequisite to start full-stack work. |

## 8. Out of scope and unresolved decisions

Deferred: extended memory/thermal benchmarking, speech with simultaneous background noise, formal WER/caption latency study, CPU fallback and broad hardware/mobile compatibility, provisional captions, overlapping windows, VAD worker optimization, system/tab audio capture, file audio upload, speaker identification, custom vocabulary, advanced exports beyond text (unless chosen as external API), sharing, multi-organization tenancy and account management UI. Application-level transcript encryption remains a potential enhancement, not a claim of current functionality. Revisit these after the assignment's required features are working.

Open decisions before release: exact Passport business domain and topic approval status; external API provider/feature and quotas; final hosting plan, runtime/dependency versions and model packaging; schema field limits; whether cross-user admin writes or public signup are explicitly required. The proposed defaults are intentionally conservative to meet the deadline without unnecessary scope. The assignment's external API and authorization requirements cannot be deferred.
