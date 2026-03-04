import { useEffect, useMemo, useState } from "react";
import { useLiveVitals, useAnomalyDetection, usePersonaControl, PERSONA_META } from "@/hooks/use-vitals";
import { useOllamaAssistant } from "@/hooks/use-assistant";
import { HealthOrbit } from "@/components/HealthOrbit";
import { VitalCard } from "@/components/VitalCard";
import { TimelineGraph } from "@/components/TimelineGraph";
import { AssistantBubble } from "@/components/AssistantBubble";
import { Activity, Heart, Thermometer, Wind } from "lucide-react";
import type { Persona } from "@/hooks/use-vitals";

export default function Dashboard() {
  const { data: vitalsData, latestVital, isDemoMode, activePersona, setActivePersona } = useLiveVitals();
  const { anomaly, clearAnomaly } = useAnomalyDetection(latestVital);
  const { currentPersona } = usePersonaControl(isDemoMode, setActivePersona);
  const { isInferring, response, requestInference, clearResponse } = useOllamaAssistant();

  // Use a live clock for the header timestamp — DB timestamps are UTC and cause offset display
  const [clockTime, setClockTime] = useState(() => new Date().toLocaleTimeString());
  useEffect(() => {
    const tick = setInterval(() => setClockTime(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(tick);
  }, []);

  // ── Fix #4: Separate bubble dismissed state from anomaly state ──────────────
  const [bubbleDismissed, setBubbleDismissed] = useState(false);

  // Reset dismiss flag when a new anomaly type comes in
  useEffect(() => {
    setBubbleDismissed(false);
  }, [anomaly?.type]);

  // Trigger assistant when anomaly occurs
  useEffect(() => {
    if (anomaly && anomaly.type && !isInferring && !response) {
      const context = `HR: ${anomaly.vital.hr}, BP: ${anomaly.vital.bpSys}/${anomaly.vital.bpDia}, Temp: ${anomaly.vital.temp}C, SpO2: ${anomaly.vital.spo2}%`;
      requestInference(anomaly.type, context);
    }
  }, [anomaly, isInferring, response, requestInference]);

  // ── Fix #4: Don't clearAnomaly on dismiss — let it resolve naturally ────────
  const handleDismissAssistant = () => {
    clearResponse();
    setBubbleDismissed(true);
  };

  // Resolve the active persona: prefer server value, fall back to SSE-tracked value
  const resolvedPersona: Persona = currentPersona ?? activePersona;
  const personaMeta = PERSONA_META[resolvedPersona];

  // ── Fix #5: Flush stale history on persona switch ───────────────────────────
  // useLiveVitals already tracks persona changes via SSE; we slice a clean window
  // by finding the index where the current persona starts in the buffer.
  const personaWindow = useMemo(() => {
    if (vitalsData.length === 0) return vitalsData;
    // Walk backwards to find the earliest contiguous block for the current persona.
    // The loop condition was previously inverted — fixed here.
    let start = vitalsData.length - 1;
    while (start > 0 && vitalsData[start - 1].persona === resolvedPersona) {
      start--;
    }
    const window = vitalsData.slice(start);
    // Need at least 2 points for trends; fall back to full buffer if window is too small
    return window.length >= 2 ? window : vitalsData;
  }, [vitalsData, resolvedPersona]);

  // ── Fix #5: Trends calculated only within current persona window ────────────
  const trends = useMemo(() => {
    if (personaWindow.length < 2) return { hr: 0, bp: 0, temp: 0, spo2: 0 };
    const curr = personaWindow[personaWindow.length - 1];
    const prev = personaWindow[0];
    return {
      hr:   ((curr.hr    - prev.hr)    / prev.hr)    * 100,
      bp:   ((curr.bpSys - prev.bpSys) / prev.bpSys) * 100,
      temp: ((curr.temp  - prev.temp)  / prev.temp)  * 100,
      spo2: ((curr.spo2  - prev.spo2)  / prev.spo2)  * 100,
    };
  }, [personaWindow]);

  // ── Fix #3: Persona-aware inference text ────────────────────────────────────
  const getInferenceText = (vitalType: string, val: number, persona: Persona): string => {
    // Persona-specific overrides first
    if (persona === "afib") {
      if (vitalType === "hr")   return "Irregular RR intervals consistent with atrial fibrillation. Rhythm irregularity is expected — monitor for concurrent SpO₂ dips.";
      if (vitalType === "spo2") return val < 93 ? "SpO₂ dip in progress. Consistent with AFib-related intermittent hypoxia episode." : "SpO₂ within AFib baseline. No active dip event detected.";
    }
    if (persona === "heart_attack") {
      if (vitalType === "hr")   return val > 100 ? "Tachycardia consistent with myocardial ischemia. Phase progression underway." : "Heart rate stabilising post-event. Monitor for secondary arrhythmia.";
      if (vitalType === "bp")   return val < 90  ? "Systolic collapse detected — crash phase in progress. Immediate intervention required." : "BP in rising phase. Hemodynamic stress building.";
      if (vitalType === "spo2") return val < 92  ? "Critical SpO₂ drop. Cardiac output severely compromised." : "Oxygenation declining — trajectory indicates imminent desaturation.";
    }
    if (persona === "dehydration") {
      if (vitalType === "bp")   return "Systolic trending downward over time. Consistent with progressive volume depletion.";
      if (vitalType === "temp") return "Core temperature rising. Thermoregulatory strain from fluid deficit.";
      if (vitalType === "hr")   return "Compensatory tachycardia. Heart rate increasing to maintain output as preload drops.";
    }
    if (persona === "burnout") {
      if (vitalType === "hr")   return "Resting HR elevated during night window. Autonomic dysregulation — sympathetic overdrive preventing recovery.";
      if (vitalType === "bp")   return "Nocturnal BP non-dipping pattern. Consistent with chronic stress-related hypertension.";
    }
    if (persona === "hypertension") {
      if (vitalType === "bp")   return val > 160 ? "Severe hypertensive range. Risk of end-organ damage if sustained." : "Chronically elevated baseline. Circadian fluctuation within expected range.";
    }

    // Generic fallbacks
    switch (vitalType) {
      case "hr":   return val > 100 ? "Elevated heart rate detected. Analyzing correlation with temperature and activity levels." : "Heart rate within normal sinusoidal respiratory variance.";
      case "bp":   return val > 140 ? "Systolic pressure above baseline. Checking for recent physical exertion or stress markers." : "Blood pressure stable. Hemodynamic status nominal.";
      case "temp": return val > 37.5 ? "Core temperature rising. Potential inflammatory response or environmental factor." : "Thermoregulation stable. No circadian rhythm disruption detected.";
      case "spo2": return val < 95  ? "Peripheral oxygen saturation dropping below optimal curve. Shallow breathing pattern likely." : "Oxygen saturation optimal. Alveolar gas exchange efficient.";
      default:     return "Analyzing neural pathways...";
    }
  };

  return (
    <div className="min-h-screen w-full relative pt-6 pb-12 px-4 sm:px-8 max-w-[1600px] mx-auto flex flex-col gap-8">

      {/* Top Header */}
      <header className="flex items-center justify-between glass-panel px-6 py-4 rounded-2xl z-10">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center border border-primary/50">
            <Activity className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-display font-bold text-foreground tracking-widest text-glow-primary">AURA.SYS // V2</h1>
            <p className="text-xs text-muted-foreground font-mono uppercase">Patient Telemetry Uplink Active</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          {/* ── Fix #1: Show active persona from control panel ─────────────── */}
          <div
            className="flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-display transition-all duration-300"
            style={{
              borderColor: personaMeta.color + "60",
              background:  personaMeta.color + "15",
              color:        personaMeta.color,
            }}
          >
            <span>{personaMeta.icon}</span>
            <span className="uppercase tracking-widest">{personaMeta.label}</span>
          </div>

          {isDemoMode && (
            <div className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-500 text-xs font-display animate-pulse">
              SIMULATION MODE
            </div>
          )}

          <div className="text-right">
            <div className="text-sm font-display text-foreground">{clockTime}</div>
            <div className="text-xs text-primary font-mono flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse shadow-[0_0_8px_cyan]"></div>
              LIVE STREAM
            </div>
          </div>
        </div>
      </header>

      {/* Main Dashboard Area */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 z-10">

        {/* Left Vitals */}
        <div className="col-span-1 lg:col-span-3 flex flex-col gap-6 justify-center">
          <VitalCard
            title="HEART RATE"
            value={latestVital?.hr || "--"}
            unit="BPM"
            trend={trends.hr}
            trendDirection="higher-is-bad"
            inferenceText={getInferenceText("hr", latestVital?.hr || 0, resolvedPersona)}
            colorHex="#00ffff"
            icon={<Heart className="w-6 h-6" />}
            isAlert={anomaly?.type === "Tachycardia_Fever" || anomaly?.type === "AFib"}
            activePersona={resolvedPersona}
          />
          <VitalCard
            title="BLOOD PRESSURE"
            value={latestVital ? `${Math.round(latestVital.bpSys)}/${Math.round(latestVital.bpDia)}` : "--/--"}
            unit="mmHg"
            trend={trends.bp}
            trendDirection="higher-is-bad"
            inferenceText={getInferenceText("bp", latestVital?.bpSys || 0, resolvedPersona)}
            colorHex="#a855f7"
            icon={<Activity className="w-6 h-6" />}
            isAlert={anomaly?.type === "Hypertension" || anomaly?.type === "Hypotension"}
            activePersona={resolvedPersona}
          />
        </div>

        {/* Center Orbit */}
        <div className="col-span-1 lg:col-span-6 flex items-center justify-center min-h-[400px]">
          <HealthOrbit latestVital={latestVital} activePersona={resolvedPersona} />
        </div>

        {/* Right Vitals */}
        <div className="col-span-1 lg:col-span-3 flex flex-col gap-6 justify-center">
          <VitalCard
            title="TEMPERATURE"
            value={latestVital?.temp ? latestVital.temp.toFixed(1) : "--"}
            unit="°C"
            trend={trends.temp}
            trendDirection="higher-is-bad"
            inferenceText={getInferenceText("temp", latestVital?.temp || 0, resolvedPersona)}
            colorHex="#f59e0b"
            icon={<Thermometer className="w-6 h-6" />}
            isAlert={anomaly?.type === "Tachycardia_Fever"}
            activePersona={resolvedPersona}
          />
          <VitalCard
            title="OXYGEN (SpO2)"
            value={latestVital?.spo2 || "--"}
            unit="%"
            trend={trends.spo2}
            trendDirection="lower-is-bad"
            inferenceText={getInferenceText("spo2", latestVital?.spo2 || 0, resolvedPersona)}
            colorHex="#22c55e"
            icon={<Wind className="w-6 h-6" />}
            isAlert={anomaly?.type === "SpO2_Drop"}
            activePersona={resolvedPersona}
          />
        </div>

      </main>

      {/* Bottom Timeline */}
      <footer className="w-full z-10">
        <TimelineGraph data={personaWindow} anomaly={anomaly} />
      </footer>

      {/* Assistant Overlay */}
      {/* ── Fix #4: isVisible uses bubbleDismissed, not clearAnomaly ────────── */}
      <AssistantBubble
        isVisible={!!anomaly && !bubbleDismissed}
        isInferring={isInferring}
        response={response}
        anomalyType={anomaly?.type || null}
        onDismiss={handleDismissAssistant}
      />

    </div>
  );
}