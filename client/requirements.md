## Packages
framer-motion | Required for complex card flipping and layout animations
recharts | Required for the Timeline of Inference graph
date-fns | Formatting timestamps for the real-time graph
lucide-react | Icons for vitals and UI elements

## Notes
- Expecting SSE stream at `/api/vitals/stream` emitting JSON chunks of vital data.
- Connecting to local Ollama instance at `http://localhost:11434/api/generate` for Assistant Inference. If unavailable, falls back to mock responses to ensure UI remains functional.
- Using 'Orbitron' and 'Rajdhani' Google Fonts for a cyber-medical aesthetic.
