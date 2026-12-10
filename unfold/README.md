# Unfold — Interactive Engineering Textbooks, Living Diagrams & AI Voice Tutor

**Unfold** transforms static engineering textbooks into live, interactive learning experiences. Students open real open-license textbooks by department, click any diagram to see it animate right on the page, listen to calm step-by-step explanations, ask questions by voice or text, explore 3D lab models, and practice instant page-grounded quizzes.

---

## Screenshots

| Landing Page | Department Bookshelf |
| :---: | :---: |
| ![Homepage](docs/screenshots/01-homepage.png) | ![Engineering Bookshelf](docs/screenshots/02-bookshelf.png) |

| Two-Page Textbook Reader | Animated Lesson & Highlights |
| :---: | :---: |
| ![Two-Page Reader](docs/screenshots/03-reader.png) | ![Animated Diagram Lesson](docs/screenshots/04-animated-lesson.png) |

| AI Tutor Q&A Response | 3D Engineering Lab Model |
| :---: | :---: |
| ![Tutor Response](docs/screenshots/05-voice-tutor.png) | ![3D Circuit Lab](docs/screenshots/06-3d-model.png) |

| Quiz with Answer Feedback |
| :---: |
| ![Generated Quiz](docs/screenshots/07-quiz.png) |

---

## What Unfold Solves

Engineering students spend hours staring at static schematics inside thick PDFs and textbooks—protocols, CPU instruction cycles, circuit loops, scheduling timelines, and thermodynamic cycles—trying to picture movement and cause-and-effect mentally.

- **Problem with static PDFs:** Nothing moves, nothing responds when you change inputs, and searching across chapters breaks focus.
- **Problem with generic AI tools:** Standard chatbots hallucinate outside the textbook, ignore the actual figure on the student's page, and lack synchronized visual highlights.
- **Problem with existing 3D labs:** Expensive paywalls exclude most students.

**Unfold** keeps everything on one light, distraction-free study canvas and runs completely on free-tier infrastructure and local storage.

---

## Core Capabilities

1. **Department-Wise Engineering Library:**
   - **7 Departments:** Computer Science & Engineering (`CSE`), Information Technology (`IT`), Mechanical (`ME`), Electrical (`EE`), Electronics & Communication (`ECE`), Civil (`CE`), and Chemical Engineering (`ChE`).
   - **12 Open-License Textbooks (9,563 Pages):** Standard undergraduate editions (`CC BY 4.0`, `CC BY 3.0`, `CC BY-SA 3.0`) organized by chapter from page 1.
   - **8,488 Indexed Figures:** `8,366` engineering diagrams and `122` circuit schematics searchable by keyword.
2. **AI Page-to-Animation Pipeline (`PixiJS 8`):**
   - Click either the **left** or **right** page in the two-page reader to trigger page extraction, scene script synthesis, coordinate validation, and synchronized PixiJS overlays rendered directly over the textbook page.
3. **Calm Voice Tutor & Interruptible Q&A:**
   - Generates clear, plain-English audio narration (`Gemini 3.1 Flash TTS` primary, automatic failover to `Groq Orpheus` `canopylabs/orpheus-v1-english`, offline fallback if keys exhaust) routed through a warm WebAudio filter (`highshelf` soften + `lowpass`).
   - One-click **Ask** (`Stop & Send` red listening indicator + 16 kHz WAV recording) or typed input answers questions specifically from the visible textbook page.
4. **Interactive 3D Labs & Camera AR (`Three.js` + `MindAR`):**
   - **29 interactive 3D engineering models** showcased in the gallery (`54` procedural Three.js scenes total) with parameter sliders, step-by-step explanations, and USDZ export.
   - Point a camera at a physical book on `/scan` to track and overlay animations directly on paper (`MindAR` + compiled `.mind` descriptors).
5. **Instant Quizzes & Accessibility Profiles:**
   - Auto-generated 4-question multiple-choice quizzes derived strictly from the active textbook page.
   - Full accessibility suite (`Lexend` dyslexia font, `Atkinson` legible font, CVD color-vision remapping, stripes/patterns mode, high contrast, reading ruler, slower voice pacing).

---

## Technical Architecture

```mermaid
flowchart TB
  subgraph Client["Frontend SPA (React 19 + TypeScript + Vite 8)"]
    Reader["Two-Page PDF Reader & Library"]
    Pixi["PixiJS 8 Diagram Animator"]
    Three["Three.js 3D Lab Engine"]
    AR["MindAR + TensorFlow.js Scanner"]
    Audio["WebAudio Mixer & WAV Recorder"]
  end

  subgraph Server["Node.js Backend (:8080 · Hono)"]
    Routes["REST & SSE Stream API<br/>(/api/experiences, /explain, /ask, /quiz, /tts)"]
    Pipe["Lesson Pipeline<br/>Extract → Scene Build → Verify → Track"]
    Failover["Multi-Key Gateway & Cooldown Router"]
    Disk[("Local Disk Cache (.data/)<br/>Lessons · Audio WAV · .mind")]
  end

  subgraph AI["Zero-Cost AI & Speech Providers"]
    Gem["Google Gemini Developer API<br/>(gemini-flash-lite-latest & 3.1 TTS)"]
    Groq["Groq API Fallback<br/>(Llama 3.3 70B · Whisper v3 Turbo · Orpheus TTS)"]
  end

  Reader --> Routes
  AR --> Routes
  Audio --> Routes
  Routes <--> Pipe
  Pipe <--> Disk
  Pipe --> Failover
  Failover --> Gem
  Failover -->|429 / Quota Failover| Groq
  Pipe --> Pixi
  Three --- Client
```

---

## Repository Structure

```text
├── apps/
│   ├── web/              # React 19 frontend, PixiJS runtime, Three.js 3D models, MindAR camera
│   └── server/           # Hono REST/SSE server, AI/TTS gateway, lesson pipeline, local disk store
├── packages/
│   ├── scene/            # Shared LivingScene schema, Zod validation & Pixi execution tools
│   └── sdk/              # Embeddable scanner and lesson SDK
├── data/                 # Open-license engineering catalog, search index & textbook assets
└── docs/                 # Screenshots and hackathon presentation content (PPT_CONTENT.md)
```

---

## Local Setup & Running

### 1. Requirements
- **Node.js** `>= 22` (`24` recommended)
- **pnpm** (`npm install -g pnpm`)
- Free Google AI Studio key(s) (`GEMINI_API_KEYS`) and optional Groq backup key(s) (`GROQ_API_KEYS`)

### 2. Install Dependencies
```bash
pnpm install
```

### 3. Configure `.env.local`
Create `apps/server/.env.local` (this file is git-ignored; never commit API keys):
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

GEMINI_API_KEYS=your_google_ai_studio_key_1,your_google_ai_studio_key_2
GROQ_API_KEYS=your_groq_api_key_1
```

### 4. Build & Launch
```bash
# Build the web production bundle (served by backend or Vite dev)
pnpm --filter @living-book/web build

# Terminal 1: Start the backend API server on port 8080
cd apps/server
npx tsx src/index.ts

# Terminal 2: Start the frontend Vite dev server on port 5173
cd apps/web
npx vite
```

Open **http://localhost:5173** in your browser.
- Browse textbooks at `/books`
- Explore 3D models & diagrams at `/diagrams`
- Test AR scanning at `/scan` (or `/scan?sim=0.3` without a physical camera)

---

## Running Tests & Typechecks

```bash
# Web unit tests (109 tests across 7 suites), typecheck, and bundle build
cd apps/web
npx tsc --noEmit
npx vitest run
npx vite build

# Backend typecheck and targeted tests
cd apps/server
npx tsc --noEmit
npx vitest run src/decide.test.ts src/library/lessons.test.ts
```

---

## Presentation Guide
See [docs/PPT_CONTENT.md](docs/PPT_CONTENT.md) for ready-to-use hackathon slide copy covering Slides 01–07.
