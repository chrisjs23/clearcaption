# ClearCaption — Local-First Speech Transcription and Accessibility

This overview records the original project direction. Use [REQUIREMENTS.md](REQUIREMENTS.md) for the current requirements, [PLAN.md](PLAN.md) for verification and release status, and the [README](README.md) to run the application.

## 1. Project overview

ClearCaption is a browser-based accessibility application that provides real-time speech-to-text transcription using a speech recognition model running locally on the user's device. The application is designed primarily to help individuals who are deaf or hard of hearing follow spoken conversations, lectures, meetings, and presentations.

Unlike cloud-based transcription services, ClearCaption performs speech recognition directly within the browser, eliminating per-minute inference costs and preventing raw microphone audio from being transmitted to external servers.

Users can customize their captioning experience, securely save and manage transcripts through individual accounts, and export transcripts for later use.

## 2. Business problem

Businesses and educational organizations face accessibility barriers when individuals cannot fully participate in spoken discussions. These barriers can reduce productivity, engagement, information retention, and participation.

Existing cloud-based transcription services may introduce recurring subscription or usage costs, privacy concerns, and dependencies on external infrastructure.

ClearCaption aims to provide an affordable, privacy-conscious alternative that organizations can make available to their employees or students.

## 3. Project objectives

- Provide accurate and responsive speech-to-text transcription directly within a web browser.
- Make spoken information more accessible through a customizable captioning interface.
- Minimize operating costs through client-side model execution.
- Provide secure account-based transcript storage and management.
- Enforce user permissions at the backend and database levels.
- Integrate a useful external API while minimizing recurring usage costs.
- Deliver a functional, publicly deployed full-stack application.

## 4. Core design principles

**Local-first:** Computationally expensive operations, particularly speech recognition, should execute on the user's device wherever practical.

**Privacy-conscious:** Raw audio should never leave the user's device. Transcript content should only be transmitted when the user explicitly saves it or requests an external service.

**Accessibility-focused:** The interface should prioritize readability, usability, and customization.

**Cost-conscious:** Core functionality should not incur per-use inference charges. External services should have sustainable free usage allowances and appropriate usage restrictions.

**Modular:** Components should be sufficiently independent to allow future model replacements, additional integrations, and expanded functionality.

**Minimal scope:** The initial implementation should prioritize a reliable core experience over the number of available features.

## 5. Core functionality

### 5.1 Authentication and user accounts

Users can sign into individual accounts to access their saved transcripts and application preferences.

The application supports two roles:

- **Standard user:** Access and manage only their own data.
- **Administrator:** Access and manage application data across all users.

Role enforcement must occur on the backend and at the database level, rather than relying exclusively on frontend restrictions.

### 5.2 Audio input

Users can select an available audio input device recognized by their browser and operating system.

Initial supported devices include:

- Built-in microphones.
- External USB microphones.
- Bluetooth headset microphones.
- Other compatible audio input devices.

Audio capture requires explicit user permission and activation. The application must clearly indicate when audio capture is active.

Raw audio will not be stored as part of the initial implementation.

### 5.3 Local speech recognition

A browser-compatible Whisper model will serve as the initial speech recognition engine.

Audio is captured, processed, and passed to the model locally. Transcribed text is progressively displayed within the application.

WebGPU will be the preferred hardware acceleration mechanism. CPU-based execution through WebAssembly will be investigated as a potential fallback for devices without compatible GPU acceleration.

The exact Whisper model size, quantization configuration, and audio segmentation strategy remain to be determined through testing.

### 5.4 Live captioning

The live transcription interface will display recognized speech in a readable, continuously updated format.

Proposed functionality includes:

- Start and stop transcription.
- Audio input device selection.
- Visible listening and processing indicators.
- Adjustable text size.
- High-contrast display options.
- Automatic scrolling.
- Clear transcript functionality.
- Model initialization and loading indicators.

The interface should remain responsive while transcription is running.

### 5.5 Transcript management

Users can save completed transcripts to their accounts for later reference.

Saved transcript functionality includes:

- Create and name transcripts.
- View previously saved transcripts.
- Edit transcription contents.
- Rename transcripts.
- Delete transcripts.
- Export transcripts.

Each saved transcript is associated with its owner and relevant metadata, such as creation date and session duration.

### 5.6 Transcript export

The initial application will support locally generated plain-text exports.

Additional formats may include:

- Markdown (.md)
- Portable Document Format (.pdf)
- Microsoft Word (.docx)
- SubRip subtitles (.srt)
- WebVTT captions (.vtt)

Additional export formats are optional and should not delay completion of the core application.

### 5.7 Administrator dashboard

Administrators can oversee application data and usage across user accounts.

Proposed functionality includes:

- View registered users.
- View saved transcripts across users.
- View basic application usage statistics.
- Monitor external API usage, if applicable.

Administrative access to saved transcript content must be explicitly disclosed to users. Although transcription occurs locally, saved transcripts are not private from authorized administrators under the proposed role structure.

## 6. External API integration

The application must integrate at least one live external API requiring an authentication key.

The specific integration has not yet been finalized.

Candidate integrations include:

| Integration | Purpose |
|---|---|
| File conversion | Provide additional transcript export formats. |
| Translation | Translate selected transcript content into other languages. |
| Dictionary lookup | Retrieve definitions of unfamiliar terminology. |
| Email service | Deliver notifications or accessibility feedback. |
| Account protection | Prevent automated registration and application abuse. |
| Key management | Support application-level encryption of saved transcripts. |

The selected API should ideally:

- Offer a sustainable free tier.
- Require relatively infrequent requests.
- Provide meaningful application functionality.
- Avoid requiring transmission of raw audio.
- Remain independent of core transcription functionality.
- Support secure server-side credential management.
- Allow application-wide usage limits to prevent unexpected expenses.

Exhausting the external API allowance should not prevent users from transcribing, editing, or managing their transcripts.

## 7. Proposed technical architecture

| Component | Proposed technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Audio capture | MediaDevices and Web Audio APIs |
| Speech recognition | Whisper |
| Browser inference | Transformers.js |
| Hardware acceleration | WebGPU |
| Potential CPU fallback | WebAssembly |
| Background processing | Web Workers |
| Backend | Next.js server-side API routes |
| Authentication | Supabase Auth |
| Database | Supabase PostgreSQL |
| Authorization | Backend authorization and row-level security |
| External API | To be determined |
| Deployment | Vercel and Supabase |
| Version control | GitHub |

These technologies represent the proposed initial stack and may be adjusted based on implementation requirements.

### 7.1 Processing workflow

1. The user authenticates and opens the transcription interface.
2. The browser initializes the speech recognition model.
3. The user selects an audio input device and starts transcription.
4. Audio is captured and processed locally.
5. The speech recognition model generates transcribed text.
6. Captions are progressively displayed.
7. The user stops transcription and reviews the resulting text.
8. The user optionally saves or exports the transcript.
9. If saving, the backend authenticates and authorizes the request before storing the transcript in the database.

External API functionality operates separately from this core workflow.

## 8. Proposed data model

The initial database should remain relatively small.

### Profiles

- User identifier.
- Account role.
- Accessibility preferences.
- Account creation timestamp.

### Transcripts

- Transcript identifier.
- Owner identifier.
- Title.
- Transcript contents.
- Creation timestamp.
- Last modified timestamp.
- Session duration.

### API usage (if applicable)

- Usage record identifier.
- User identifier.
- API operation type.
- Request timestamp.
- Usage quantity.
- Request status.

Additional tables will only be introduced when required by finalized functionality.

## 9. Security and privacy

The application will incorporate the following security measures:

- Authentication for access to saved user data.
- Server-side ownership and role verification.
- Database row-level security policies.
- Protection against unauthorized role escalation.
- Secure server-side storage of API credentials.
- HTTPS communication.
- Input validation.
- External API rate limiting and usage restrictions.
- No persistent storage of raw microphone audio.
- Explicit user activation of audio capture.
- Clear disclosure of administrative access and external data processing.
- Secure deletion functionality for saved transcripts.
- Synthetic or non-sensitive data for project demonstrations.

Application-level transcript encryption is a potential enhancement but has not yet been finalized.

Local transcription does not constitute end-to-end encryption of saved transcripts. Users must also obtain any necessary consent before transcribing other individuals.

## 10. Preliminary technical investigation

An initial feasibility investigation has been conducted using an existing browser-based Whisper demonstration.

**Reference implementation:**  
https://huggingface.co/spaces/Xenova/realtime-whisper-webgpu

### Test hardware

- CPU: Intel Core i7-12700H.
- GPU: NVIDIA GeForce RTX 3060 Laptop GPU.
- GPU memory: 6 GB.
- System memory: 16 GB.

### Preliminary results

- The browser-based demonstration successfully performed local speech recognition.
- Observed GPU memory consumption was approximately 2,500 MB.
- Recognition performance appeared strong during informal testing.
- The model successfully recognized specialized terminology across computer science, machine learning, mathematics, and biology.
- The model correctly recognized and formatted the term "WebGPU."
- The primary observed terminology error was the uncommon proper noun "Kuramoto," which was transcribed as "Kerremodo."

These results provide preliminary evidence that browser-based speech recognition is viable for the proposed application.

However, testing has been informal and limited to a single hardware configuration. No formal word error rate, latency measurement, or sustained-session benchmark has yet been established.

### Remaining feasibility tests

- Caption latency.
- Continuous transcription over extended periods.
- GPU and system memory stability.
- Recognition under background noise.
- Recognition across multiple speakers.
- Rapid speech recognition.
- Hallucinations during silence.
- CPU-only execution.
- Model download and initialization times.

ClearCaption should be positioned as an assistive transcription tool rather than a guaranteed substitute for professional captioning services or formal accessibility accommodations.

## 11. Minimum viable product

The following features constitute the initial project scope:

- User authentication.
- Standard and administrator account roles.
- Backend-enforced data access restrictions.
- Browser-based local Whisper inference.
- Microphone selection and audio capture.
- Live or near-real-time captioning.
- Basic caption customization.
- Transcript creation, viewing, editing, and deletion.
- Plain-text transcript export.
- Persistent database storage.
- One authenticated external API integration.
- Live frontend and backend deployment.
- Project documentation and demonstration accounts.

## 12. Potential future extensions

The following features are outside the initial scope but represent opportunities for continued development:

- Multiple speech recognition model options.
- Automatic hardware capability detection.
- Low-resource transcription modes.
- Custom vocabulary profiles.
- Persistent user-defined transcription corrections.
- Speaker identification.
- Multilingual transcription.
- Live translation.
- System and browser-tab audio capture.
- Audio file transcription.
- Subtitle generation.
- Advanced document exports.
- Search across saved transcripts.
- Transcript encryption and external key management.
- Offline operation after model initialization.
- Progressive Web App support.
- Comparative speech recognition model benchmarking.

These extensions could also support further experimentation with local machine learning, model optimization, and accessibility-focused application design.

## 13. Assignment requirements alignment

| Assignment requirement | ClearCaption implementation |
|---|---|
| Database | Persistent user profiles and saved transcripts. |
| Sign-in | Authenticated individual accounts. |
| Roles | Standard users access their own records; administrators access all records. |
| Live API | Authenticated external service supporting secondary functionality. |
| Deployed | Publicly accessible frontend and backend. |
| Safe data | Backend authorization, secure credentials, local audio processing, and privacy-conscious storage. |

## 14. Project deliverables

- Publicly accessible application URL.
- GitHub repository containing the application source code.
- One administrator demonstration account.
- One standard-user demonstration account.
- README describing project functionality, architecture, setup, and deployment.
- Documentation of security controls and verification tests.
- Working demonstration for the December 8, 2026 presentation.

## 15. Outstanding decisions

Before implementation, the following decisions should be finalized:

| Decision | Current status |
|---|---|
| Project name | ClearCaption — working name |
| Business domain | Accessibility within workplace productivity or education; Passport designation pending |
| Speech recognition architecture | Whisper selected as initial approach |
| Model size and quantization | Pending |
| CPU fallback | Pending feasibility testing |
| External API | Not selected |
| Application-level encryption | Under consideration |
| Administrator capabilities | Core data access requirement established; additional functionality pending |
| Additional export formats | Optional |
| Hosting and database providers | Proposed but not finalized |

## 16. Project success criteria

ClearCaption will be considered successful if it delivers a secure, functional, publicly deployed application capable of performing useful speech transcription entirely within the browser, while allowing authenticated users to manage their own transcripts and administrators to oversee application data.

The application should demonstrate meaningful accessibility functionality without introducing significant recurring inference costs or unnecessary external dependencies.
