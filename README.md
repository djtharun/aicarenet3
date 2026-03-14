## Health Orbit Dashboard

Health Orbit is a realtime vitals monitoring demo that combines:

- **Simulated patient telemetry** streaming from a Python simulator into a Postgres + Drizzle backend.
- **Rich React dashboard UI** (Vite + Tailwind + Radix UI + Recharts) for trends, status, and personas.
- **Local AI copilot** powered by an Ollama‑hosted small LLM (CPU‑friendly) for anomaly guidance and chat.

The stack is designed to run comfortably on a laptop (e.g. i5, 8 GB RAM) without a GPU.

---

## Features

- **Live vitals stream**
  - Heart rate, BP, temperature, SpO₂ and derived status via SSE.
  - Persona‑driven simulator (healthy, hypertension, AFib, heart attack, burnout, dehydration).
  - Per‑persona windowing so charts show a clean segment when personas change.

- **Dashboard UI**
  - Central `HealthOrbit` visual for overall status and heart‑rate‑paced animation.
  - Four `VitalCard`s with persona‑aware inference text and trend percentages.
  - `TimelineGraph` with projected short‑term HR/SpO₂ “ghost” predictions.

- **AI assistant (local LLM)**
  - **Anomaly protocol assistant**: when rules detect an anomaly, it asks the LLM for a short JSON protocol (action, duration, rationale) and shows it in an alert bubble.
  - **Chat copilot**: a multi‑turn, vitals‑aware assistant panel you can open anytime to ask free‑form questions about the current trajectory and risk.
  - Uses a **small Ollama model** (default `qwen3:1.7b`) with short prompts and capped outputs for low CPU/RAM usage.

---

## Requirements

- **Node.js** 20+
- **npm** (or compatible package manager)
- **Postgres** (for Drizzle‑managed storage)
- **Python 3** (for the `patient_simulator.py` process)
- **Ollama** installed and running locally for the AI assistant
  - Default model: `qwen3:1.7b`

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Database & simulator

1. Configure your Postgres connection via environment variables (e.g. `DATABASE_URL`) according to the Drizzle setup in `server/db.ts`.
2. Push the schema:

```bash
npm run db:push
```

The Node server will spawn the Python simulator (`server/patient_simulator.py`) automatically via `SimulatorBridge` when it starts.

### 3. Start the local LLM (Ollama)

Install [Ollama](https://ollama.com) and pull the default model:

```bash
ollama pull qwen3:1.7b
ollama serve
```

You can switch to another small model by changing the `model` string in `client/src/hooks/use-assistant.ts` (both the anomaly assistant and chat copilot).

### 4. Run the app in development

```bash
npm run dev
```

This starts the Express server on `http://localhost:5000` and Vite dev server for the React client.

Open the dashboard in your browser (usually `http://localhost:5173` in dev via Vite, or proxied by the Express+Vite integration depending on your environment).

---

## AI Assistant Usage

### Anomaly bubble (protocol guidance)

- The dashboard continuously runs `useAnomalyDetection` over the latest vital.
- When an anomaly (e.g. SpO₂ drop, tachycardia + fever, hypertension) is detected:
  - The frontend calls `useOllamaAssistant` with the anomaly type and a compact vitals string.
  - The local LLM (via `http://localhost:11434/api/generate`) returns a small JSON object:
    - `action`, `durationMins`, `rationale`.
  - The **AssistantBubble** component displays this as a red, protocol‑style guidance card.
- If Ollama is not available, a mock fallback table is used so the UI keeps working.

### Chat copilot (contextual Q&A)

- The top‑right header has an **“AI Chat”** button.
- Clicking it opens the **AssistantChatPanel**:
  - Behind the scenes, it uses `useOllamaChat`, which calls `http://localhost:11434/api/chat`.
  - Each user message is sent with a short **context summary**:
    - Current persona and status
    - Latest HR/BP/Temp/SpO₂
    - Percent trends vs the start of the current persona window
  - The assistant is instructed to stay concise (2–4 sentences) and to behave as **decision support**, not a replacement for a clinician.

To change the behaviour or model of the chat assistant, edit `CHAT_SYSTEM_PROMPT`, `model`, or the `options` in `client/src/hooks/use-assistant.ts`.

---

## Production Build

To build a production bundle:

```bash
npm run build
```

Then start in production mode:

```bash
npm start
```

In production, `server/index.ts` serves the built client assets and the API from the same Express instance on the configured `PORT` (default `5000`).

---

## Performance Notes

- The vitals stream is **windowed** to ~60 points to keep Recharts and layout light.
- Persona changes flush history within the current persona window, avoiding cross‑persona drift in graphs and trends.
- The AI copilot:
  - Uses a **small** model.
  - Clips chat history and token counts.
  - Disables streaming to simplify the request and reduce CPU time.

This combination should keep the dashboard responsive even on a CPU‑only machine.

