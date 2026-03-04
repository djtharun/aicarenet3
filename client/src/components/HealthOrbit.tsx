import { useMemo } from "react";
import { Activity } from "lucide-react";
import type { Vital } from "@shared/schema";

interface HealthOrbitProps {
  latestVital?: Vital;
}

export function HealthOrbit({ latestVital }: HealthOrbitProps) {
  const statusColor = useMemo(() => {
    if (!latestVital) return "180 100% 50%"; // Default Primary/Cyan
    switch (latestVital.status) {
      case "Optimal": return "140 100% 50%"; // Green
      case "Observation": return "40 100% 50%"; // Amber
      case "Action Required": return "0 100% 50%"; // Red
      default: return "180 100% 50%";
    }
  }, [latestVital?.status]);

  // Calculate pulse duration based on HR (e.g., 60 BPM = 1s, 120 BPM = 0.5s)
  const pulseDuration = useMemo(() => {
    if (!latestVital || latestVital.hr <= 0) return "1s";
    return `${60 / latestVital.hr}s`;
  }, [latestVital?.hr]);

  const style = {
    "--current-glow": statusColor,
    "--pulse-duration": pulseDuration,
  } as React.CSSProperties;

  return (
    <div className="relative flex items-center justify-center w-64 h-64 mx-auto" style={style}>
      {/* Outer Glow Ring */}
      <div 
        className="absolute inset-0 rounded-full animate-bio-pulse border-2 border-transparent"
        style={{ borderColor: `hsl(${statusColor} / 0.3)` }}
      />
      
      {/* Inner Interface Ring */}
      <div 
        className="relative z-10 w-48 h-48 rounded-full flex flex-col items-center justify-center bg-background/80 backdrop-blur-md border border-white/10"
        style={{ boxShadow: `inset 0 0 30px hsl(${statusColor} / 0.2), 0 0 20px hsl(${statusColor} / 0.4)` }}
      >
        <Activity 
          className="w-12 h-12 mb-2 transition-colors duration-500" 
          style={{ color: `hsl(${statusColor})` }}
        />
        <div className="font-display text-sm tracking-widest text-muted-foreground uppercase">
          System Status
        </div>
        <div 
          className="font-display text-2xl font-bold transition-colors duration-500"
          style={{ 
            color: `hsl(${statusColor})`,
            textShadow: `0 0 10px hsl(${statusColor} / 0.5)` 
          }}
        >
          {latestVital?.status || "INITIALIZING"}
        </div>
      </div>

      {/* Orbiting particles for visual flair */}
      <div className="absolute inset-0 rounded-full animate-[spin_10s_linear_infinite]">
        <div className="absolute -top-1 left-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_white]" />
      </div>
      <div className="absolute inset-0 rounded-full animate-[spin_15s_linear_infinite_reverse]">
        <div className="absolute top-1/2 -right-1 w-1.5 h-1.5 rounded-full" style={{ backgroundColor: `hsl(${statusColor})` }} />
      </div>
    </div>
  );
}
