# ClearCaption

ClearCaption turns speech in 99 selectable languages into on-screen captions for people following a meeting, lesson or conversation. A signed-in user can adjust the captions, edit the draft, export a text file, save a transcript to their account or look up an unfamiliar word. Speech recognition runs on the listener’s device.

[Open ClearCaption](https://clearcaption.vercel.app) · [Source repository](https://github.com/chrisjs23/clearcaption)

[Presentation backup showing synthetic speech captioned in the live workspace](docs/demo-workspace.png)

## Browser and microphone

The verified presentation configuration is Windows 11 Home x64, Microsoft Edge 158 (production test on 158.0.4370.61) and an NVIDIA GeForce RTX 3060. Use HTTPS or localhost, a WebGPU-capable browser and adapter, an available microphone and a browser that supports AudioWorklet at 16 kHz. Allow microphone access when you choose **Start**. In a fresh browser profile, allow time and internet access for the first model download. Run **Browser compatibility** to check the audio worklet, Silero and Whisper before starting capture.

Choose **Spoken language** before starting. English is selected by default. The ten most widely spoken languages appear first, followed by the other 89 in alphabetical order. To change the language, stop the recording and choose another language for the next session. The workspace reuses the loaded model. A local production build was tested with synthesized English, Spanish and Russian speech in Windows Edge on the presentation GPU. Spanish and Russian samples included recognition errors. [Multilingual test results](PLAN.md#local-production-build-verification-december-8-2026)

Captions appear after a natural pause (about half a second) or about five seconds of continuous speech. **Stop** finalizes pending speech and releases the microphone. The page can retain loaded models for a restart. Recognition can miss quiet speech and repeat or mishear words at boundaries. The app has no CPU fallback. A 15-minute production run with the English-only checkpoint on the presentation GPU finalized 171 segments with zero reported errors or drops and restarted successfully. Sessions longer than 15 minutes, broad mobile support and word-level accuracy remain unverified. [Stability measurements](docs/stability-samples.csv) See the [verification history](PLAN.md) for the hardware, inputs and results of individual runs.

## What leaves the browser

| Action | Data and destination |
| --- | --- |
| Load the workspace and initialize models | Vercel serves the app and runtime files. The browser downloads Whisper model files from Hugging Face and its CDN on initialization. Microphone capture begins only on Start. The compatibility check uses synthetic audio. |
| Speak, edit a draft or export it | Microphone samples and unsaved captions stay in browser memory. Export creates a local UTF-8 `.txt` file directly from the draft, including edits. A refresh can discard an unsaved draft. |
| Sign in or adjust preferences | Supabase handles email/password authentication and session management. Caption size, contrast and auto-scroll preferences are saved to the account. |
| Save a transcript | The application sends the title and text to the backend for storage in Supabase PostgreSQL. Saved records have an owner, timestamps and optional duration. Owners can edit and delete their own records. Administrators can read other users’ saved transcripts. The server and database can read saved text. |
| Choose **Look up** | The application sends the single word entered to its server. The server sends it and its API key to Merriam-Webster for a definition. The app stores daily usage counts. The provider receives the query and has its own data practices. |

Obtain participants’ consent before transcribing. Use synthetic text and dedicated accounts for demonstrations. Deleting a saved transcript removes the active record. Previously downloaded files and operator-created backups have independent lifetimes. Supabase documents daily managed backups on its paid plans and recommends off-site exports for Free projects. The demo uses Free and makes no promise of a fixed backup retention or recovery window. [Supabase backup policy](https://supabase.com/docs/guides/platform/backups)

## Run locally

On Windows, clone into the WSL Linux filesystem (for example, under `~/projects`) and run these commands there. The historical prototype includes a tracked filename containing a colon. Open the app in Windows Edge to use the presentation machine’s GPU and microphone.

1. Use Node **24.18.0** (also in `.nvmrc`) and npm **11.16.0**. From the repository root, run `npm ci` and `cp .env.example .env.local`.
2. Configure a Supabase project with the schema and accounts described below. In the ignored `.env.local`, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the project URL and its publishable key. Set `MERRIAM_WEBSTER_API_KEY` to the server-only Learner’s Dictionary key for a live lookup. The app uses the signed-in user’s database permissions.
3. Run `npm run dev`. Visit [the local workspace](http://localhost:3000/transcribe), sign in and run the browser compatibility check. To reproduce the production build locally, stop the development server, then run `npm run build` followed by `npm start` and revisit the same address.

The app uses Next.js 16.5.0, React 19.3.1, TypeScript 5.9.3, Tailwind CSS 4.3.5 and Supabase JS 2.120.0 with SSR 0.12.7. The lockfile and asset preparation script select matching runtime binaries for each model. Starting development and building production both regenerate the public assets. [Dependency manifest](package.json) · [Asset preparation](scripts/prepare-assets.mjs)

### Provision a database and accounts

Create a Supabase project you own for development and testing. Replace `YOUR_PROJECT_REF` below with its reference from the dashboard. Use that same project's URL and publishable key in `.env.local`. Review the configuration diff and migration dry run before applying changes to the linked project.

```sh
npx --yes supabase@3.5.0 login
npx --yes supabase@3.5.0 link --project-ref YOUR_PROJECT_REF
npx --yes supabase@3.5.0 config diff --remote
npx --yes supabase@3.5.0 config push --remote
npx --yes supabase@3.5.0 db push --remote --skip-vault --dry-run
npx --yes supabase@3.5.0 db push --remote --skip-vault
```

The configuration disables public signup. The [migrations](supabase/migrations) create profiles, preferences, transcripts, row-level access policies and quota counters. In the dashboard under **Authentication → Users**, create confirmed email/password accounts for two synthetic standard users and an administrator. Each account receives a standard profile automatically. As the database operator, promote only the intended administrator using their verified Auth user UUID. Confirm that the update returns exactly that ID and role.

```sql
update public.profiles set role = 'admin'
where id = 'REPLACE_WITH_VERIFIED_ADMIN_UUID' returning id, role;
```

### Deploy the application

Use the repository root in a Vercel Hobby project with the Next.js preset, Node 24.x, install command `npx --yes npm@11.16.0 ci` and build command `npm run build`. Configure the three environment variables above in the intended environment before building. Mark the dictionary key sensitive and server-only. This demo uses one hosted backend, `clearcaption-dev`, shared by Preview and Production. Set the Supabase Auth Site URL to the production HTTPS origin and review its allowed redirect URLs. Changes to that shared database affect both environments.

Link the intended project with `npx --yes vercel@68.6.0 link`. Deploy Preview with `npx --yes vercel@68.6.0 deploy`. For an approved release, run `npx --yes vercel@68.6.0 deploy --prod`. Open the production domain in a fresh browser and confirm a signed-out visitor reaches the app’s sign-in page. Check usage in the Vercel and Supabase dashboards before the demo. [Vercel Hobby limits](https://vercel.com/docs/plans/hobby) · [Supabase usage](https://supabase.com/docs/guides/platform/manage-your-usage)

### Models and runtime

| Component | Version, source and license |
| --- | --- |
| Whisper Tiny multilingual | The worker loads the ONNX Community conversion of OpenAI Whisper from Hugging Face, pinned to `ff4177021cc41f7db950912b73ea4fdf7d01d8e7`. The upstream OpenAI model card lists Apache-2.0. WebGPU inference uses the library’s default precision. [Pinned ONNX model](https://huggingface.co/onnx-community/whisper-tiny/tree/ff4177021cc41f7db950912b73ea4fdf7d01d8e7) · [Upstream model card](https://huggingface.co/openai/whisper-tiny) · [Worker](public/workers/whisper-worker.js) |
| Transformers.js | The app serves the Apache-2.0 browser build of 4.3.2 and its matching ONNX Runtime Web 1.31.0-dev.20260914-8d85527a0 glue and WASM. The build publishes its license at `/vendor/whisper/LICENSE.txt`. |
| Silero VAD and ONNX Runtime Web | Silero VAD v5.1.2 (MIT) runs locally through ONNX Runtime Web 1.22.0 (MIT), using one WASM thread. The build verifies the checked-in model’s SHA-256 before publishing it. [Silero source](https://github.com/snakers4/silero-vad/tree/v5.1.2) · [License and third-party notices](public/licenses) |

The [transcription engine](src/lib/transcription) handles capture, voice activity detection, segmentation, separate bounded queues and worker communication. The [workspace](src/app/transcribe) handles the interface. The original [prototype](prototype) remains available for behavioral comparisons. To serve it separately, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory prototype` and open [the local reference](http://localhost:8000).

### Dictionary operations

Merriam-Webster’s Learner’s Dictionary provides definitions on an explicit lookup. The dedicated key is for the noncommercial educational demo. The free provider allowance is 1,000 queries per reference/key per day. ClearCaption reserves an attempt atomically before contacting the provider, up to **10 per user and 100 across the application per UTC day**. A timeout or failed provider call can consume the reservation. If the quota service is unavailable the lookup fails closed. Other features remain available. Use a human-initiated live lookup for the demonstration and mocked responses for automated tests. The provider restricts automated or recorded queries. [Product](https://dictionaryapi.com/products/api-learners-dictionary) · [License and data practices](https://dictionaryapi.com/info/terms-of-service)

In the Supabase SQL Editor, the operator can inspect today's counts with the following read-only queries. No row means zero attempts for that day. Keep user IDs and dashboard output private.

```sql
select attempts as used, 100 - attempts as remaining
from clearcaption_private.dictionary_daily_totals
where usage_day = (now() at time zone 'UTC')::date;

select user_id, attempts as used, 10 - attempts as remaining
from clearcaption_private.dictionary_user_totals
where usage_day = (now() at time zone 'UTC')::date;
```

## Verify and present

The December 6 release passed all 39 unit tests, lint, type checking and the production build. The production browser and database checks covered captioning, privacy, transcript management and role isolation. On the presentation laptop, the owner independently confirmed that the production browser compatibility checks passed and that transcription and live dictionary lookup worked. For a new build, repeat the checks below from the repository root, then verify the deployed site in a browser.

```sh
npm test
npm run lint
npm run typecheck
npm run build
```

For the hosted Auth and database integration check, use a dedicated test project with three confirmed synthetic accounts. Store the six private values in an ignored `.env.stage3-test` file using the prefixes `CLEARCAPTION_TEST_USER_A`, `CLEARCAPTION_TEST_USER_B` and `CLEARCAPTION_TEST_ADMIN`, each with an `_EMAIL` and `_PASSWORD` suffix. Start the app locally using that test project’s settings. In a second terminal, run the first command below. The app requests go to localhost, and the script also signs in to the Supabase project named in `.env.local`, where it creates and removes temporary records and exercises account permissions. Run the two SQL suites only against the linked test database. They roll back their changes. [Integration script](scripts/verify-access.mjs) · [SQL and concurrency checks](supabase/tests)

```sh
CLEARCAPTION_TEST_APP_URL=http://127.0.0.1:3000 node --env-file=.env.local --env-file=.env.stage3-test scripts/verify-access.mjs
npx --yes supabase@3.5.0 db query --remote --file supabase/tests/authorization.sql --yes
npx --yes supabase@3.5.0 db query --remote --file supabase/tests/dictionary_quota.sql --yes
```

Use a fresh browser profile and the synthetic accounts from your test project for the following checks. The [release plan](PLAN.md) distinguishes completed checks from those still open.

1. Explain the accessibility problem. Sign in as a standard user. Run **Browser compatibility** and verify all three checks pass without turning on the microphone.
2. Start capture, speak a synthetic phrase, pause, then speak for more than five seconds. Watch captions finalize and remain stable during silence. Stop and check microphone release and the diagnostic counters. Restart, accept the prompt to discard the first draft, speak a new synthetic phrase and stop. Use this second draft for the export and save checks. With models loaded, inspect DevTools Network while speaking. A worklet script GET on restart is expected. Check that no request or outgoing socket message carries audio or draft text.
3. Adjust a caption preference. Edit the draft and export a text file before saving. Confirm the file contains the edited text and that the transcript library has no new record. Give it a title, save, reload, reopen, edit and verify the saved change.
4. Sign in separately as the administrator and view that user’s saved synthetic transcript. Confirm it is read-only. Sign in as the second standard user and open the same record URL. Expect it to be inaccessible. Confirm this user also cannot open the admin page.
5. Open **Dictionary lookup**, type a non-sensitive word such as “caption” and choose **Look up** once. Verify the definition and the change in the UTC usage counter. Sign back in as the record owner, delete the synthetic record and confirm it disappears after reload. Sign out before handing over the browser.

Authoritative acceptance criteria are in [REQUIREMENTS.md](REQUIREMENTS.md). Dated evidence for speech comparisons, privacy, role isolation, quotas and deployment is in [PLAN.md](PLAN.md).

## Licensing

ClearCaption is a portfolio project. The original application code is available for review and currently has no open-source license. Third-party libraries and models retain their respective licenses. The Merriam-Webster service and logo are subject to the provider’s terms and branding guidelines. [Third-party notices](public/licenses) · [API terms](https://dictionaryapi.com/info/terms-of-service) · [Brand guidelines](https://dictionaryapi.com/info/branding-guidelines)
