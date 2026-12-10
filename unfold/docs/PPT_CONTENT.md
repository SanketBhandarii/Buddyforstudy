# Unfold — Hackathon PPT Submission Content (Slides 01–07)

Prepared for the **NovaStark Hacks 2026 / Hack4Hack Project PPT Template**.
All text below is written in plain, direct English so every slide stays crisp, clear, and scannable during jury review.

---

## SLIDE 01 · COVER PAGE — Project Title & Team Details

- **Project Name:** Unfold
- **One-Liner Tagline:** Turn any static engineering textbook page into an animated lesson, calm voice tutor, 3D model, and quick quiz—at zero cloud cost.
- **Selected Innovation Track:** Gen AI / EdTech
- **Team Name:** *(Enter your team name)*
- **Team Lead & Contact Details:** *(Enter Name · Email · Phone)*
- **Team Members (2–4):** *(Member Name · College · Branch · Year)*
- **Hack4Hack Registered Team ID:** *(Enter your Team ID)*
- **Visual to place on slide:** `docs/screenshots/01-homepage.png` on the right half.

---

## SLIDE 02 · PROBLEM STATEMENT & REAL-WORLD NEED

### The Core Problem
Engineering students learn dynamic, step-by-step systems—such as TCP handshakes, CPU instruction cycles, circuit currents, and thermodynamic processes—from **flat, static textbook pages** inside 500–1,700 page PDFs. Students must imagine movement in their heads while staring at frozen boxes and arrows.

### Target Audience / Stakeholders
- Undergraduate B.Tech / B.E. engineering students across all core branches (`CSE`, `IT`, `ME`, `EE`, `ECE`, `CE`, `ChE`).
- Self-learners preparing for university exams, labs, and interviews using open-access textbooks.
- College faculty demonstrating diagrams live in classrooms.

### Why Current Alternatives Fall Short
- **Static PDFs & E-Readers:** Only allow zooming and scrolling; diagrams never move, inputs cannot be adjusted, and questions go unanswered.
- **Generic AI Chatbots:** Explain concepts from general memory rather than anchoring to the **exact figure and equations on the student's current page**, often giving off-topic or overly complicated answers.
- **Video Lectures & Paid 3D Simulators:** Force students to leave their textbook, break reading flow, mismatch book editions, or sit behind expensive paywalls.

### Real-World Significance
Strong conceptual clarity in first- and second-year engineering subjects reduces rote memorization, makes quality visual tutoring free for any student with a browser, and keeps open-license textbooks accessible for everyone.

---

## SLIDE 03 · PROPOSED SOFTWARE SOLUTION & INNOVATION

### Solution Overview
**Unfold** turns any open engineering textbook page or scanned physical page into an interactive learning canvas in seconds—animating diagrams directly over the printed page, narrating step-by-step explanations in a calm human voice, answering voice questions about that exact page, and providing interactive 3D models and quick quizzes.

### Step-by-Step User Journey
1. **Pick Branch & Book:** Choose from 7 engineering departments and open 12 full `CC BY` / `CC BY-SA` textbooks (9,563 pages) starting cleanly at Chapter 1.
2. **Open & Select Any Page:** Read in a smooth two-page spread and click **left or right page** (`Open living lesson`), or scan a physical textbook on `/scan`.
3. **Watch Diagrams Come Alive:** AI extracts the exact labels and steps and animates arrows, particles, and highlights directly on the page while a calm voice tutor explains each step.
4. **Ask, Spin 3D & Test:** Press **Ask** to interrupt and ask doubts by voice/text, rotate 3D engineering lab models (`Three.js`), or take an instant 4-question quiz generated from that page.

### Core Innovation / USP
- **In-Page Coordinate Grounding:** Animations, highlights, quizzes, and voice Q&A attach directly to the real textbook page—never an off-topic generic answer.
- **Zero-Cost Hybrid AI Gateway:** Multi-key Gemini + Groq failover (`Llama 3.3`, `Whisper`, `Orpheus`) + local disk caching delivers human-sounding TTS and fast lessons with **$0 cloud billing**.

### Expected Outcomes
- **~10–15 seconds** from static textbook page click to a complete animated, narrated, verified lesson.
- **$0/month API & hosting overhead** during local/free-tier operation thanks to cached lessons, local storage, and multi-provider key rotation.
- **1 unified study tab** replacing separate PDF readers, YouTube tabs, AI chat tabs, and quiz apps.

- **Visuals to place on slide:** `docs/screenshots/02-bookshelf.png`, `docs/screenshots/03-reader.png`, and `docs/screenshots/04-animated-lesson.png`.

---

## SLIDE 04 · TECHNICAL ARCHITECTURE & DATA FLOW

### High-Level Architecture Diagram
*(You can render this Mermaid diagram or draw these 4 clean connected blocks in Canva/Slides)*

```mermaid
flowchart LR
  UI["1. Student Frontend<br/>React 19 · Vite 8 · Zustand<br/>PixiJS 8 · Three.js · MindAR"]
  API["2. Backend API (:8080)<br/>Node.js · Hono<br/>REST & SSE Stream"]
  PIPE["3. Lesson & Voice Pipeline<br/>Extract → Scene JSON → Verify<br/>→ Audio Synthesis → Track"]
  CACHE[("4. Local Disk Store (.data/)<br/>Lesson JSON · WAV Clips · .mind")]
  AI["5. Multi-Provider AI Gateway<br/>Gemini API (3-key pool)<br/>Groq Fallback (3-key pool)"]

  UI <-->|Page image, audio WAV, SSE| API
  API --> PIPE
  PIPE <--> CACHE
  PIPE --> AI
```

### Data Flow Pipeline (Input → Processing → Output)
1. **Input:** Clicking a textbook page (or capturing on `/scan`) sends the page image/ID to `POST /api/experiences`.
2. **AI Pipeline:** Backend streams real-time SSE stages—`read` (concept extraction) → `build` (PixiJS LivingScene JSON) → `verify` (accuracy check against page) → `voice` (calm WAV narration) → `track` (`MindAR` descriptor compilation).
3. **Interactive Tutor & Quiz:** Follow-up `POST /api/experiences/:id/explain`, `POST .../ask` (voice WAV or text), and `GET .../quiz` read directly from the active page's extracted context.
4. **Output:** Frontend synchronizes animated canvas layers (`PixiJS`), warm-filtered WebAudio playback, captions, and step controls.

### AI/ML & Resilience Design
- **Model Routing:** `gemini-flash-lite-latest` handles fast extraction, scene scripts, Q&A, and quizzes with thinking-budget guards so structured JSON never truncates.
- **Audio & STT Cascade:** `gemini-3.1-flash-tts-preview` (`Vindemiatrix`) → `gemini-2.5-flash-preview-tts` → **Groq Orpheus** (`canopylabs/orpheus-v1-english`) for natural speech; **Groq Whisper v3 Turbo** (`whisper-large-v3-turbo`) + Gemini for voice questions.
- **Per-Model Key Cooldowns:** Automatic round-robin rotation across API keys with 5-minute cooldown isolation on exhausted TTS keys so requests fail over in milliseconds without hanging.

### Security, Privacy & Auth
- **Zero Client Key Exposure:** All `GEMINI_API_KEYS` and `GROQ_API_KEYS` stay strictly server-side in `.env.local` (never bundled to the browser).
- **Local-First Privacy:** Lesson artifacts, audio cache, and progress can run entirely on local storage (`STORE=local`) without mandatory cloud tracking, alongside optional Firebase Authentication and quota controls.

---

## SLIDE 05 · TECH STACK, MODELS & INTEGRATIONS

### Frontend
- **React 19** + **TypeScript** + **Vite 8** + **Zustand** (fast modular UI & reactive store)
- **PixiJS 8** (smooth 60 FPS animated overlays directly on textbook pages)
- **Three.js** (`0.187`) (29 curated / 54 interactive 3D engineering lab models + USDZ support)
- **MindAR** (`1.2.5`) + **TensorFlow.js** (`4.22`) (real-time physical page tracking in `/scan`)
- **Web Audio API** custom bus (16 kHz mono WAV recorder + warm EQ speech playback)

### Backend & Storage
- **Node.js** + **Hono** (`@hono/node-server`) REST + Server-Sent Events (SSE) + WebSockets (`ws`)
- **Zod** (strict schema validation for generated scene steps and animations)
- **Sharp** (server-side textbook page cropping & image resizing)
- **Local Filesystem Store (`STORE=local`)** caching generated JSON lessons, `.wav` audio, and `.mind` AR targets (optional Firestore / Cloud Storage compatible)

### AI/ML Models & APIs
- **Google Gemini Developer API (`@google/genai`):**
  - `gemini-flash-lite-latest` & `gemini-3.1-flash-lite-preview` (vision page extraction, scene generation, quiz generation, contextual Q&A)
  - `gemini-3.1-flash-tts-preview` (calm studio narrator voice)
- **Groq Cloud Fallback Gateway:**
  - `llama-3.3-70b-versatile` (JSON fallback), `whisper-large-v3-turbo` (fast voice-to-text), `canopylabs/orpheus-v1-english` (`autumn` / `troy` human TTS backup)

### DevOps, Testing & Content
- **pnpm Monorepo (`apps/web`, `apps/server`, `packages/scene`, `packages/sdk`)**
- **Vitest + TypeScript (`tsc --noEmit`) + Playwright** (end-to-end headless Brave/Chromium verification)
- **12 Open-License Textbooks (`CC BY` / `CC BY-SA`, 9,563 pages)** & **8,488 indexed diagrams**

---

## SLIDE 06 · WORKING PROTOTYPE, GITHUB REPO & DEMO

- **Public GitHub Repository:** `https://github.com/SanketBhandarii/Buddyforstudy` *(update if moved before final submission; ensure `README.md` is at repo root)*
- **Live / Local Prototype Execution:** Runs seamlessly locally (`http://localhost:5173` frontend + `http://localhost:8080` backend) with zero paid infrastructure.

### Current Implementation Status
- **Completed & Working End-to-End:**
  - Light-mode landing UI with interactive TCP 3-Way Handshake live preview (`01-homepage.png`)
  - 7-department engineering bookshelf with 12 complete open-license textbooks (`02-bookshelf.png`)
  - Two-page reader supporting both left & right page lesson generation (`03-reader.png`)
  - Animated `PixiJS` lesson engine with moving particles, highlights & voice tutor (`04-animated-lesson.png`)
  - Push-to-talk **Ask** voice recorder (`Stop & Send`), typed Q&A with grounded replies (`05-voice-tutor.png`), and 4-question auto-quiz with answer feedback (`07-quiz.png`)
  - Interactive 3D Engineering Models with adjustable live sliders (`06-3d-model.png`, plus 29 curated 3D models & 8,488 indexed diagrams in `/diagrams`)
  - Camera AR page scanner (`/scan` & simulated mode `/scan?sim=0.3`)
  - Full accessibility toolkit (`Lexend`, CVD color mapping, reading ruler)

### 2–3 Minute Demo Video Walkthrough Outline
1. **0:00–0:25 — Problem & Landing:** Show the Unfold homepage (`01-homepage.png`), toggle the live TCP handshake RTT slider, and state the static-textbook problem simply.
2. **0:25–0:55 — Bookshelf & Reader:** Open `/books` (`02-bookshelf.png`), switch between departments (`CSE`, `ME`, `EE`), open *Introduction to Computer Science* from Chapter 1, and flip cleanly to a two-page diagram spread (`03-reader.png`).
3. **0:55–1:35 — Living Lesson & Tutor Q&A:** Watch an animated diagram highlight and flow step-by-step with calm voice narration (`04-animated-lesson.png`), then ask an engineering doubt and show the tutor's page-grounded answer (`05-voice-tutor.png`).
4. **1:35–2:05 — 3D Engineering Model & Quiz:** Open the interactive 3D circuit model (`06-3d-model.png`) and adjust the **Cells** slider live, then answer a generated **Quiz** question showing immediate answer feedback (`07-quiz.png`).
5. **2:05–2:30 — Physical AR Scan & Free-Tier Resilience:** Show `/scan` physical page tracking and conclude with our zero-cost Gemini + Groq failover architecture.

---

## SLIDE 07 · SCALABILITY, MARKET IMPACT & NEXT STEPS

### Scalability Strategy
- **Generate Once, Serve Infinitely:** Every generated lesson JSON, WAV voice clip, quiz, and `.mind` AR descriptor is cached on disk (`library-lessons/` & `experiences/`)—the 2nd through 10,000th student opening a page gets instant playback with **zero AI calls**.
- **Client-Offloaded Rendering:** 2D animations (`PixiJS`), 3D labs (`Three.js`), and camera tracking (`MindAR`) run locally on the student's browser GPU/WebGL, keeping server load lightweight.
- **Stateless Horizontal Scaling:** Switching `STORE=local` to cloud object/document storage requires no architectural rewrite.

### Target Market & Business / Open-Source Feasibility
- **Audience:** 40M+ higher-education STEM students globally, starting with undergraduate engineering colleges in India (`AICTE` / state universities).
- **Sustainable Model:** Open-source core built on `CC BY` textbooks for individual students (**free forever**), with optional institutional/department deployments for colleges wishing to host internal lecture notes, syllabus PDFs, and custom lab manuals via their own API keys.

### Future Milestones (Round 2 & Grand Finale)
- **Custom Faculty PDF Upload:** Let professors upload department lab manuals and previous-year question banks to auto-build private branch shelves.
- **Expanded Branch 3D Labs:** Add interactive 3D models for Computer Architecture (ALU/Cache pipelines), Thermodynamics cycles, and Civil structural trusses.
- **Multi-Language Engineering Narration:** Extend calm studio voice explanations into regional Indian languages (Hindi, Marathi, Tamil, Telugu) using the same zero-cost pipeline.

### Conclusion
**Unfold** makes understanding engineering simple: open any chapter, watch diagrams move on the page, talk to a calm tutor about what you see, explore in 3D, and master concepts faster—with zero paywalls. Thank you!
