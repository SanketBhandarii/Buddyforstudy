# Unfold - Interactive Engineering Textbook & AI Tutor Platform

**Unfold** turns static engineering textbooks into interactive visual lessons with animated diagrams, a calm voice tutor, interactive 3D lab models, AR textbook tracking, voice Q&A, and instant chapter quizzes — built on a zero-cost, local-first AI architecture.

---

## Why Unfold Exists

Undergraduate engineering students read complex subjects — Computer Networks, Operating Systems, Microarchitecture, Circuits, Thermodynamics, Data Structures — through static, 500+ page PDFs where dynamic systems (packet handshakes, fetch-decode-execute cycles, current loops) sit frozen on flat pages.

Students either memorize abstract steps without seeing them work, or juggle unrelated videos and generic AI chatbots that do not reference the exact diagram on their page. **Unfold** brings the explanation directly onto the textbook page inside one workspace.

---

## Key Features

- **7 Engineering Branches, 12 Open-License Textbooks (9,563 Pages):** Computer Science & Engineering (`CSE`), Information Technology (`IT`), Mechanical (`ME`), Electrical (`EE`), Electronics & Communication (`ECE`), Civil (`CE`), and Chemical Engineering (`ChE`) using legitimate `CC BY` / `CC BY-SA` editions.
- **Two-Page Textbook Reader:** Smooth left/right spread navigation starting from Chapter 1, thumbnail rail, figure highlights, and one-click lesson generation from either page in a spread.
- **Live Animated Diagrams (`PixiJS`):** Extracts page concepts and animates labels, arrows, particles, and step-by-step highlights directly over the scanned or digital textbook page.
- **Calm Human Voice Tutor & Interactive Q&A:** Syncs spoken explanations with highlighted captions (`Gemini 3.1 Flash TTS` → `Groq Orpheus` fallback → offline fallback) plus push-to-talk **Ask** voice questions and typed questions.
- **Interactive 3D Lab Models & AR (`Three.js` + `MindAR`):** **29 curated engineering 3D lab models** (54 total 3D models across circuits, motors, AC generators, optics, fluid lift, distillation, molecules) and **8,488 indexed figures** (`8,366` diagrams + `122` circuits), plus physical book camera scanning on `/scan`.
- **Automatic Concept Quizzes:** Instant multiple-choice checks generated from the active page with immediate answer feedback.
- **Accessibility First:** Built-in dyslexia-friendly fonts (`Lexend`, `Atkinson`), color-blindness palette remapping, pattern overlays, reading ruler, high-contrast mode, and slower tutor pacing.

---

## Visual Preview

| Landing & Interactive Simulation | Department Bookshelf |
| :---: | :---: |
| ![Unfold Homepage](unfold/docs/screenshots/01-homepage.png) | ![Engineering Bookshelf](unfold/docs/screenshots/02-bookshelf.png) |

| Two-Page Textbook Reader | Animated Lesson & Diagram Flow |
| :---: | :---: |
| ![Two-Page Reader](unfold/docs/screenshots/03-reader.png) | ![Animated Lesson](unfold/docs/screenshots/04-animated-lesson.png) |

| Interactive Tutor Q&A | 3D Engineering Lab Model |
| :---: | :---: |
| ![Voice & Text Tutor](unfold/docs/screenshots/05-voice-tutor.png) | ![3D Circuit Model](unfold/docs/screenshots/06-3d-model.png) |

| Concept Quiz with Answer Feedback |
| :---: |
| ![Generated Quiz](unfold/docs/screenshots/07-quiz.png) |

---

## System Architecture

```mermaid
flowchart LR
  User["Student Browser<br/>React 19 · PixiJS 8 · Three.js · MindAR"]
  Vite["Frontend Dev / Static Bundle<br/>Vite 8 · Zustand · TypeScript"]
  API["Node.js + Hono Backend (:8080)<br/>SSE Stream · Validation · Local Cache"]
  Store["Local Storage (.data/)<br/>Lesson JSON · WAV Clips · .mind Targets"]
  LLM["AI Gateway (Multi-Key Round-Robin)"]
  TTS["Voice Gateway (Zero-Cost Cascade)"]

  User <--> Vite
  Vite <-->|/api/* REST & SSE| API
  API <--> Store
  API --> LLM
  LLM -->|Primary| GemLLM["Google Gemini Developer API<br/>(gemini-flash-lite-latest)"]
  LLM -->|429/Failover| GroqLLM["Groq Llama 3.3 70B & Whisper Turbo"]
  API --> TTS
  TTS -->|Primary| GemTTS["Gemini 3.1 Flash TTS (Vindemiatrix)"]
  TTS -->|Fallback| GroqTTS["Groq Orpheus (canopylabs/orpheus-v1-english)"]
```

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Zustand 5, PixiJS 8 (2D diagram animation runtime), Three.js (3D WebGL labs), MindAR + TensorFlow.js (AR target tracking), custom WebAudio warm-EQ mixer (`mixer.ts`).
- **Backend:** Node.js 24, Hono, `@hono/node-server`, TypeScript (`tsx` / `esbuild`), Zod schema validation, Sharp image processing, WebSockets (`ws`).
- **AI & Speech:** Google `@google/genai` Developer API (multi-key round-robin failover) + Groq REST Gateway (`llama-3.3-70b-versatile`, `whisper-large-v3-turbo`, `canopylabs/orpheus-v1-english` TTS).
- **Storage & Deployment:** Zero-cost local filesystem store (`STORE=local`), automatic lesson & TTS disk caching, optional Firebase Auth integration.

---

## Quick Local Setup

### Prerequisites
- **Node.js** `>= 22` (tested on Node `22.13+` / `24`) and **pnpm** (`npm i -g pnpm`)
- Free-tier API keys from Google AI Studio (`GEMINI_API_KEYS`) and optionally Groq (`GROQ_API_KEYS`)

### 1. Install Dependencies
```bash
cd unfold
pnpm install
```

### 2. Configure Environment Variables
Create `unfold/apps/server/.env.local` (never commit keys):
```env
PORT=8080
STORE=local
DATA_DIR=.data
DEV_USERS=1
BQ_DISABLED=1

AI_PROVIDER=aistudio
FREE_TIER=1
USE_DECISIONS_API=0
IMAGE_GEN_ENABLED=0
STORIES_ENABLED=0
TTS_MODE=auto

GEMINI_API_KEYS=your_gemini_key_1,your_gemini_key_2
GROQ_API_KEYS=your_groq_key_1
```

### 3. Build & Start Servers
```bash
# Build shared scene package and web assets
cd unfold
pnpm --filter @living-book/web build

# Terminal 1 — Start Backend API (:8080)
cd unfold/apps/server
npx tsx src/index.ts

# Terminal 2 — Start Frontend Dev Server (:5173)
cd unfold/apps/web
npx vite
```
Open **http://localhost:5173** in your browser. Use `http://localhost:5173/scan?sim=0.3` to test the physical page AR scanner without a webcam.

---

## Verification & Tests

```bash
# Server unit tests & typecheck
cd unfold/apps/server
npx tsc --noEmit
npx vitest run src/decide.test.ts src/library/lessons.test.ts

# Web unit tests, typecheck & production bundle
cd unfold/apps/web
npx tsc --noEmit
npx vitest run
npx vite build
```

---

## Hackathon Presentation Deck
The complete slide-by-slide hackathon pitch deck content (problem statement, architecture diagram, tech stack, prototype walkthrough, and scalability plan) is available in [unfold/docs/PPT_CONTENT.md](unfold/docs/PPT_CONTENT.md).
