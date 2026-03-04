import { useState, useEffect, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, streams } from "@shared/routes";
import type { Vital } from "@shared/schema";

// ─── Types ────────────────────────────────────────────────────────────────────
export const PERSONAS = [
  "healthy",
  "hypertension",
  "afib",
  "heart_attack",
  "burnout",
  "dehydration",
] as const;
export type Persona = (typeof PERSONAS)[number];

export const PERSONA_META: Record<
  Persona,
  { label: string; description: string; color: string; icon: string }
> = {
  healthy: {
    label: "Healthy",
    description: "Normal baseline vitals with gentle circadian rhythm",
    color: "#22c55e",
    icon: "💚",
  },
  hypertension: {
    label: "Hypertension",
    description: "Chronic high BP (140/90+) with minor HR fluctuations",
    color: "#f97316",
    icon: "🩺",
  },
  afib: {
    label: "AFib",
    description: "Irregular heart rhythm with intermittent SpO₂ dips",
    color: "#eab308",
    icon: "⚡",
  },
  heart_attack: {
    label: "Heart Attack",
    description: "Rising HR & BP then sharp crash over 5 min",
    color: "#ef4444",
    icon: "🚨",
  },
  burnout: {
    label: "Burnout",
    description: "Elevated resting HR and BP during night hours",
    color: "#8b5cf6",
    icon: "🌙",
  },
  dehydration: {
    label: "Dehydration",
    description: "Rising temp & HR, falling systolic BP over time",
    color: "#06b6d4",
    icon: "💧",
  },
};

// Vital extended with persona field from simulator
export type LiveVital = Vital & { persona?: Persona };

// ─── Mock data ─────────────────────────────────────────────────────────────────
function generateMockInitialData(): LiveVital[] {
  const data: LiveVital[] = [];
  const now = Date.now();
  for (let i = 30; i >= 0; i--) {
    data.push({
      id: 100 - i,
      hr: 75 + Math.sin(i) * 5,
      bpSys: 120 + Math.cos(i) * 3,
      bpDia: 80 + Math.sin(i) * 2,
      temp: 36.5 + Math.cos(i) * 0.2,
      spo2: 98 + (Math.random() > 0.8 ? -1 : 0),
      status: "Optimal",
      persona: "healthy",
      timestamp: new Date(now - i * 60000),
    });
  }
  return data;
}

// ─── useLiveVitals ─────────────────────────────────────────────────────────────
export function useLiveVitals() {
  const [liveData, setLiveData] = useState<LiveVital[]>([]);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [activePersona, setActivePersona] = useState<Persona>("healthy");

  // Fetch historical data
  const { data: initialData, isLoading } = useQuery({
    queryKey: [api.vitals.list.path],
    queryFn: async () => {
      try {
        const res = await fetch(api.vitals.list.path, {
          credentials: "include",
        });
        if (!res.ok) throw new Error("Failed to fetch historical vitals");
        return api.vitals.list.responses[200].parse(await res.json());
      } catch {
        console.warn("Backend unavailable, falling back to Demo Mode");
        setIsDemoMode(true);
        return generateMockInitialData();
      }
    },
    staleTime: Infinity,
  });

  useEffect(() => {
    if (initialData && liveData.length === 0) {
      setLiveData(initialData as LiveVital[]);
    }
  }, [initialData]);

  // ── Demo mode: generate mock data locally ──────────────────────────────────
  useEffect(() => {
    if (!isDemoMode) return;

    const interval = setInterval(() => {
      setLiveData((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        const isAnomalyTime = Math.random() > 0.95;
        const newVital: LiveVital = {
          id: last.id + 1,
          hr: isAnomalyTime ? 125 : 75 + Math.sin(last.id) * 5,
          bpSys: last.bpSys + (Math.random() - 0.5) * 4,
          bpDia: last.bpDia + (Math.random() - 0.5) * 4,
          temp: isAnomalyTime ? 38.5 : 36.5 + (Math.random() - 0.5) * 0.2,
          spo2: isAnomalyTime ? 91 : 98 + (Math.random() > 0.8 ? -1 : 0),
          status: isAnomalyTime ? "Action Required" : "Optimal",
          persona: activePersona,
          timestamp: new Date(),
        };
        return [...prev.slice(-59), newVital];
      });
    }, 2000);

    return () => clearInterval(interval);
  }, [isDemoMode, activePersona]);

  // ── SSE stream (live backend) ──────────────────────────────────────────────
  useEffect(() => {
    if (isDemoMode) return;

    const es = new EventSource(streams.vitals.path);

    es.onmessage = (e) => {
      try {
        const raw = JSON.parse(e.data) as LiveVital;
        const newVital = streams.vitals.chunk.parse(raw) as LiveVital;
        if (raw.persona) newVital.persona = raw.persona;
        // Track active persona from stream
        if (raw.persona) setActivePersona(raw.persona as Persona);
        setLiveData((prev) => [...prev.slice(-59), newVital]);
      } catch (err) {
        console.error("Failed to parse vital stream chunk", err);
      }
    };

    es.onerror = () => {
      console.warn("SSE connection lost, attempting to reconnect...");
      es.close();
    };

    return () => es.close();
  }, [isDemoMode]);

  return {
    data: liveData,
    latestVital: liveData[liveData.length - 1],
    isLoading,
    isDemoMode,
    activePersona,
    setActivePersona, // for demo-mode persona switching
  };
}

// ─── usePersonaControl ─────────────────────────────────────────────────────────
/**
 * Hook to read and update the simulator persona via the REST API.
 * In demo mode it just updates local state (passed in from useLiveVitals).
 */
export function usePersonaControl(
  isDemoMode: boolean,
  onDemoPersonaChange?: (p: Persona) => void
) {
  const queryClient = useQueryClient();

  // Read current persona from server
  const { data: serverPersona } = useQuery({
    queryKey: ["/api/simulator/persona"],
    queryFn: async () => {
      const res = await fetch("/api/simulator/persona");
      const json = await res.json();
      return json.persona as Persona;
    },
    enabled: !isDemoMode,
    refetchInterval: 5000,
  });

  // Switch persona mutation
  const { mutate: switchPersona, isPending: isSwitching } = useMutation({
    mutationFn: async (persona: Persona) => {
      if (isDemoMode) {
        onDemoPersonaChange?.(persona);
        return persona;
      }
      const res = await fetch("/api/simulator/persona", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona }),
      });
      if (!res.ok) throw new Error("Failed to switch persona");
      const json = await res.json();
      return json.persona as Persona;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/simulator/persona"] });
    },
  });

  return {
    currentPersona: isDemoMode ? undefined : serverPersona,
    switchPersona,
    isSwitching,
  };
}

// ─── useAnomalyDetection ───────────────────────────────────────────────────────
export type AnomalyType =
  | "SpO2_Drop"
  | "Tachycardia_Fever"
  | "Hypertension"
  | "Hypotension"   // catches: dehydration BP crash, heart_attack crash phase
  | "AFib"          // catches: extreme HR swings (< 45 or > 150 bpm)
  | null;

export function useAnomalyDetection(latestVital?: LiveVital) {
  const [anomaly, setAnomaly] = useState<{
    type: AnomalyType;
    vital: LiveVital;
  } | null>(null);

  useEffect(() => {
    if (!latestVital) return;

    let detected: AnomalyType = null;
    if (latestVital.spo2 < 92) {
      detected = "SpO2_Drop";
    } else if (latestVital.hr > 120 && latestVital.temp > 38.0) {
      detected = "Tachycardia_Fever";
    } else if (latestVital.bpSys > 160 || latestVital.bpDia > 100) {
      detected = "Hypertension";
    } else if (latestVital.bpSys < 90) {
      // Catches dehydration progressive drop and heart_attack crash phase
      detected = "Hypotension";
    } else if (latestVital.hr < 45 || latestVital.hr > 150) {
      // Catches AFib extreme RR swings; burnout stays in 80–96 range so no false positives
      detected = "AFib";
    }

    if (detected) {
      setAnomaly({ type: detected, vital: latestVital });
    } else if (latestVital.status === "Optimal") {
      setAnomaly(null);
    }
  }, [latestVital]);

  const clearAnomaly = useCallback(() => setAnomaly(null), []);
  return { anomaly, clearAnomaly };
}