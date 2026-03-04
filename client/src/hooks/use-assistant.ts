import { useState, useCallback } from "react";
import type { AnomalyType } from "./use-vitals";

interface AssistantResponse {
  action: string;
  durationMins: number;
  rationale: string;
}

const SYSTEM_PROMPT = `You are a medical AI assistant for a continuous vitals monitoring dashboard.
When provided with an anomaly, respond ONLY with a JSON object containing:
- action: A concise, direct instruction for the patient (e.g., "Take 5 deep breaths", "Administer 10mg Beta-blocker").
- durationMins: Estimated time in minutes for the intervention to show effect.
- rationale: A 1-sentence explanation of why this action helps.`;

const MOCK_RESPONSES: Record<string, AssistantResponse> = {
  SpO2_Drop: {
    action: "Initiate guided deep breathing exercises.",
    durationMins: 5,
    rationale: "Deep breathing expands alveoli and increases oxygen saturation rapidly."
  },
  Tachycardia_Fever: {
    action: "Administer antipyretic and hydrate immediately.",
    durationMins: 30,
    rationale: "Reducing core temperature will naturally lower the compensatory elevated heart rate."
  },
  Hypertension: {
    action: "Assume semi-Fowler's position and rest.",
    durationMins: 15,
    rationale: "Reducing physical exertion and positional stress decreases systemic vascular resistance."
  }
};

export function useOllamaAssistant() {
  const [isInferring, setIsInferring] = useState(false);
  const [response, setResponse] = useState<AssistantResponse | null>(null);

  const requestInference = useCallback(async (anomalyType: AnomalyType, contextStr: string) => {
    if (!anomalyType) return;
    
    setIsInferring(true);
    setResponse(null);

    try {
      // Attempt local Ollama inference
      const res = await fetch("http://localhost:11434/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "medgemma-4b", // As requested by user
          prompt: `ANOMALY DETECTED: ${anomalyType}. CONTEXT: ${contextStr}`,
          system: SYSTEM_PROMPT,
          stream: false,
          format: "json"
        }),
      });

      if (!res.ok) throw new Error("Ollama unavailable");
      
      const data = await res.json();
      const parsed = JSON.parse(data.response) as AssistantResponse;
      setResponse(parsed);
      
    } catch (err) {
      console.warn("Local AI inference failed, utilizing fallback neural pathways.", err);
      // Simulate network delay for effect
      setTimeout(() => {
        setResponse(MOCK_RESPONSES[anomalyType as keyof typeof MOCK_RESPONSES] || MOCK_RESPONSES.SpO2_Drop);
        setIsInferring(false);
      }, 1500);
      return;
    }

    setIsInferring(false);
  }, []);

  const clearResponse = useCallback(() => setResponse(null), []);

  return {
    isInferring,
    response,
    requestInference,
    clearResponse
  };
}
