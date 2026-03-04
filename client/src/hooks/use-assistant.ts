import { useState, useCallback } from "react";
import type { AnomalyType } from "./use-vitals";

interface AssistantResponse {
  action: string;
  durationMins: number;
  rationale: string;
}

const SYSTEM_PROMPT = `You are a clinical decision-support AI for a real-time vitals monitoring dashboard.
Given an anomaly type and current vitals context, respond ONLY with a valid JSON object — no markdown, no preamble.
The JSON must have exactly these fields:
- action: A concise, direct clinical instruction (max 12 words).
- durationMins: Integer. Estimated minutes for the intervention to show measurable effect.
- rationale: One sentence explaining the physiological mechanism behind the action.

Be specific to the anomaly type. Do not give generic responses.`;

const MOCK_RESPONSES: Record<string, AssistantResponse> = {
  SpO2_Drop: {
    action: "Initiate guided deep breathing — 4s inhale, 6s exhale.",
    durationMins: 5,
    rationale: "Slow diaphragmatic breathing recruits collapsed alveoli and rapidly improves peripheral oxygen saturation."
  },
  Tachycardia_Fever: {
    action: "Administer antipyretic, initiate cooling measures, and hydrate.",
    durationMins: 30,
    rationale: "Reducing core temperature removes the febrile drive for compensatory tachycardia, normalising heart rate."
  },
  Hypertension: {
    action: "Rest in semi-Fowler's position, avoid exertion, monitor every 5 min.",
    durationMins: 15,
    rationale: "Postural offloading reduces venous return and cardiac preload, lowering systemic vascular resistance."
  },
  Hypotension: {
    action: "Elevate legs 15–30°, initiate IV or oral fluid bolus immediately.",
    durationMins: 10,
    rationale: "Passive leg raise increases venous return and cardiac output, reversing hypoperfusion within minutes."
  },
  AFib: {
    action: "Initiate vagal manoeuvre — Valsalva or carotid sinus massage.",
    durationMins: 3,
    rationale: "Vagal stimulation increases parasympathetic tone, slowing AV node conduction and potentially restoring sinus rhythm."
  },
};

export function useOllamaAssistant() {
  const [isInferring, setIsInferring] = useState(false);
  const [response, setResponse] = useState<AssistantResponse | null>(null);

  const requestInference = useCallback(async (anomalyType: AnomalyType, contextStr: string) => {
    if (!anomalyType) return;

    setIsInferring(true);
    setResponse(null);

    try {
      const res = await fetch("http://localhost:11434/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "qwen3:1.7b",
          prompt: `ANOMALY: ${anomalyType}\nVITALS: ${contextStr}\nRespond with JSON only.`,
          system: SYSTEM_PROMPT,
          stream: false,
          format: "json",
          options: {
            temperature: 0.2,      // Lower = more deterministic, clinically accurate
            num_predict: 200,       // Enough for the JSON, not more — keeps it fast
          }
        }),
      });

      if (!res.ok) throw new Error("Ollama unavailable");

      const data = await res.json();
      // Strip any accidental markdown fences before parsing
      const clean = data.response.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean) as AssistantResponse;
      setResponse(parsed);

    } catch (err) {
      console.warn("Local AI unavailable, using fallback response.", err);
      setTimeout(() => {
        setResponse(
          MOCK_RESPONSES[anomalyType as keyof typeof MOCK_RESPONSES] ?? MOCK_RESPONSES.SpO2_Drop
        );
        setIsInferring(false);
      }, 800);
      return;
    }

    setIsInferring(false);
  }, []);

  const clearResponse = useCallback(() => setResponse(null), []);

  return { isInferring, response, requestInference, clearResponse };
}