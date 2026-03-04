import { useEffect, useMemo } from "react";
import { useLiveVitals, useAnomalyDetection } from "@/hooks/use-vitals";
import { useOllamaAssistant } from "@/hooks/use-assistant";
import { HealthOrbit } from "@/components/HealthOrbit";
import { VitalCard } from "@/components/VitalCard";
import { TimelineGraph } from "@/components/TimelineGraph";
import { AssistantBubble } from "@/components/AssistantBubble";
import { Activity, Heart, Thermometer, Wind } from "lucide-react";

export default function Dashboard() {
  const { data: vitalsData, latestVital, isDemoMode } = useLiveVitals();
  const { anomaly, clearAnomaly } = useAnomalyDetection(latestVital);
  const { isInferring, response, requestInference, clearResponse } = useOllamaAssistant();

  // Trigger assistant when anomaly occurs
  useEffect(() => {
    if (anomaly && anomaly.type && !isInferring && !response) {
      const context = `HR: ${anomaly.vital.hr}, BP: ${anomaly.vital.bpSys}/${anomaly.vital.bpDia}, Temp: ${anomaly.vital.temp}C, SpO2: ${anomaly.vital.spo2}%`;
      requestInference(anomaly.type, context);
    }
  }, [anomaly, isInferring, response, requestInference]);

  const handleDismissAssistant = () => {
    clearResponse();
    clearAnomaly(); // Temporarily clear to dismiss bubble
  };

  // Calculate trends
  const trends = useMemo(() => {
    if (vitalsData.length < 2) return { hr: 0, bp: 0, temp: 0, spo2: 0 };
    const curr = vitalsData[vitalsData.length - 1];
    const prev = vitalsData[0]; // Compares to start of window for more pronounced trend
    return {
      hr: ((curr.hr - prev.hr) / prev.hr) * 100,
      bp: ((curr.bpSys - prev.bpSys) / prev.bpSys) * 100,
      temp: ((curr.temp - prev.temp) / prev.temp) * 100,
      spo2: ((curr.spo2 - prev.spo2) / prev.spo2) * 100,
    };
  }, [vitalsData]);

  // Inference logic for card backs
  const getInferenceText = (vitalType: string, val: number) => {
    switch(vitalType) {
      case 'hr': return val > 100 ? "Elevated heart rate detected. Analyzing correlation with temperature and activity levels." : "Heart rate within normal sinusoidal respiratory variance.";
      case 'bp': return val > 140 ? "Systolic pressure above baseline. Checking for recent physical exertion or stress markers." : "Blood pressure stable. Hemodynamic status nominal.";
      case 'temp': return val > 37.5 ? "Core temperature rising. Potential inflammatory response or environmental factor." : "Thermoregulation stable. No circadian rhythm disruption detected.";
      case 'spo2': return val < 95 ? "Peripheral oxygen saturation dropping below optimal curve. Shallow breathing pattern likely." : "Oxygen saturation optimal. Alveolar gas exchange efficient.";
      default: return "Analyzing neural pathways...";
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
          {isDemoMode && (
            <div className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-500 text-xs font-display animate-pulse">
              SIMULATION MODE
            </div>
          )}
          <div className="text-right">
            <div className="text-sm font-display text-foreground">{latestVital ? new Date(latestVital.timestamp).toLocaleTimeString() : '--:--:--'}</div>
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
            value={latestVital?.hr || '--'} 
            unit="BPM" 
            trend={trends.hr}
            inferenceText={getInferenceText('hr', latestVital?.hr || 0)}
            colorHex="#00ffff"
            icon={<Heart className="w-6 h-6" />}
            isAlert={anomaly?.type === 'Tachycardia_Fever'}
          />
          <VitalCard 
            title="BLOOD PRESSURE" 
            value={latestVital ? `${Math.round(latestVital.bpSys)}/${Math.round(latestVital.bpDia)}` : '--/--'} 
            unit="mmHg" 
            trend={trends.bp}
            inferenceText={getInferenceText('bp', latestVital?.bpSys || 0)}
            colorHex="#a855f7" // Purple
            icon={<Activity className="w-6 h-6" />}
            isAlert={anomaly?.type === 'Hypertension'}
          />
        </div>

        {/* Center Orbit */}
        <div className="col-span-1 lg:col-span-6 flex items-center justify-center min-h-[400px]">
          <HealthOrbit latestVital={latestVital} />
        </div>

        {/* Right Vitals */}
        <div className="col-span-1 lg:col-span-3 flex flex-col gap-6 justify-center">
          <VitalCard 
            title="TEMPERATURE" 
            value={latestVital?.temp ? latestVital.temp.toFixed(1) : '--'} 
            unit="°C" 
            trend={trends.temp}
            inferenceText={getInferenceText('temp', latestVital?.temp || 0)}
            colorHex="#f59e0b" // Amber
            icon={<Thermometer className="w-6 h-6" />}
            isAlert={anomaly?.type === 'Tachycardia_Fever'}
          />
          <VitalCard 
            title="OXYGEN (SpO2)" 
            value={latestVital?.spo2 || '--'} 
            unit="%" 
            trend={trends.spo2}
            inferenceText={getInferenceText('spo2', latestVital?.spo2 || 0)}
            colorHex="#22c55e" // Green
            icon={<Wind className="w-6 h-6" />}
            isAlert={anomaly?.type === 'SpO2_Drop'}
          />
        </div>

      </main>

      {/* Bottom Timeline */}
      <footer className="w-full z-10">
        <TimelineGraph data={vitalsData} anomaly={anomaly} />
      </footer>

      {/* Assistant Overlay */}
      <AssistantBubble 
        isVisible={!!anomaly}
        isInferring={isInferring}
        response={response}
        anomalyType={anomaly?.type || null}
        onDismiss={handleDismissAssistant}
      />
      
    </div>
  );
}
