import { useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, streams } from "@shared/routes";
import type { Vital } from "@shared/schema";
import { z } from "zod";

// Generates realistic mock data for fallback
function generateMockInitialData(): Vital[] {
  const data: Vital[] = [];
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
      timestamp: new Date(now - i * 60000),
    });
  }
  return data;
}

export function useLiveVitals() {
  const [liveData, setLiveData] = useState<Vital[]>([]);
  const [isDemoMode, setIsDemoMode] = useState(false);

  // Fetch historical data
  const { data: initialData, isLoading, error } = useQuery({
    queryKey: [api.vitals.list.path],
    queryFn: async () => {
      try {
        const res = await fetch(api.vitals.list.path, { credentials: "include" });
        if (!res.ok) throw new Error("Failed to fetch historical vitals");
        return api.vitals.list.responses[200].parse(await res.json());
      } catch (err) {
        console.warn("Backend unavailable, falling back to Demo Mode");
        setIsDemoMode(true);
        return generateMockInitialData();
      }
    },
    staleTime: Infinity,
  });

  // Initialize state with historical data
  useEffect(() => {
    if (initialData && liveData.length === 0) {
      setLiveData(initialData);
    }
  }, [initialData]);

  // Connect to SSE stream
  useEffect(() => {
    if (isDemoMode) {
      // Simulate live stream in demo mode
      const interval = setInterval(() => {
        setLiveData((prev) => {
          if (prev.length === 0) return prev;
          const last = prev[prev.length - 1];
          // Occasional anomaly injection for demo purposes
          const isAnomalyTime = Math.random() > 0.95;
          const newVital: Vital = {
            id: last.id + 1,
            hr: isAnomalyTime ? 125 : 75 + Math.sin(last.id) * 5,
            bpSys: last.bpSys + (Math.random() - 0.5) * 4,
            bpDia: last.bpDia + (Math.random() - 0.5) * 4,
            temp: isAnomalyTime ? 38.5 : 36.5 + (Math.random() - 0.5) * 0.2,
            spo2: isAnomalyTime ? 91 : 98 + (Math.random() > 0.8 ? -1 : 0),
            status: isAnomalyTime ? "Action Required" : "Optimal",
            timestamp: new Date(),
          };
          // Keep last 60 points
          return [...prev.slice(-59), newVital];
        });
      }, 2000); // New vital every 2 seconds
      return () => clearInterval(interval);
    }

    const es = new EventSource(streams.vitals.path);
    
    es.onmessage = (e) => {
      try {
        const raw = JSON.parse(e.data);
        const newVital = streams.vitals.chunk.parse(raw);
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
    isDemoMode 
  };
}

export type AnomalyType = 'SpO2_Drop' | 'Tachycardia_Fever' | 'Hypertension' | null;

export function useAnomalyDetection(latestVital?: Vital) {
  const [anomaly, setAnomaly] = useState<{ type: AnomalyType; vital: Vital } | null>(null);

  useEffect(() => {
    if (!latestVital) return;

    let detected: AnomalyType = null;

    if (latestVital.spo2 < 92) {
      detected = 'SpO2_Drop';
    } else if (latestVital.hr > 120 && latestVital.temp > 38.0) {
      detected = 'Tachycardia_Fever';
    } else if (latestVital.bpSys > 160 || latestVital.bpDia > 100) {
      detected = 'Hypertension';
    }

    if (detected) {
      setAnomaly({ type: detected, vital: latestVital });
    } else if (latestVital.status === 'Optimal') {
      // Clear anomaly if we return to optimal
      setAnomaly(null);
    }
  }, [latestVital]);

  const clearAnomaly = useCallback(() => setAnomaly(null), []);

  return { anomaly, clearAnomaly };
}
