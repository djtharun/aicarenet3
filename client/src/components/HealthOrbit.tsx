import { useMemo } from "react";
import { motion } from "framer-motion";
import { Activity } from "lucide-react";
import type { Vital } from "@shared/schema";
import type { Persona } from "@/hooks/use-vitals";
import { PERSONA_META } from "@/hooks/use-vitals";

interface HealthOrbitProps {
  latestVital?: Vital;
  activePersona?: Persona;
}

function statusToColor(status?: string) {
  switch (status) {
    case "Optimal":         return { h: 140, label: "hsl(140 100% 50%)" };
    case "Observation":     return { h: 40,  label: "hsl(40 100% 50%)"  };
    case "Action Required": return { h: 0,   label: "hsl(0 100% 50%)"   };
    default:                return { h: 180, label: "hsl(180 100% 50%)" };
  }
}

export function HealthOrbit({ latestVital, activePersona }: HealthOrbitProps) {
  const { label: color } = statusToColor(latestVital?.status);
  const colorFaint = color.replace("hsl(", "hsl(").replace(")", " / 0.22)");
  const colorMid   = color.replace("hsl(", "hsl(").replace(")", " / 0.45)");
  const personaColor = activePersona ? PERSONA_META[activePersona].color : "#00ffff";

  // ── Beat duration: spring-smoothed so duration changes don't restart animations
  // We don't change animationDuration on a CSS node (causes restart).
  // Instead we pass `duration` into Framer Motion's transition — FM interpolates it.
  const beatSec = useMemo(() => {
    if (!latestVital?.hr || latestVital.hr <= 0) return 1;
    return Math.max(0.35, Math.min(60 / latestVital.hr, 1.8));
  }, [latestVital?.hr]);

  return (
    <div className="relative flex items-center justify-center w-72 h-72 mx-auto">

      {/* ── 3 concentric pulse rings ────────────────────────────────────────── */}
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          className="absolute rounded-full border"
          style={{ inset: `${i * 12}px`, borderColor: colorFaint }}
          animate={{
            scale:   [1, 1.07 - i * 0.015, 1],
            opacity: [0.55 - i * 0.1, 0.1, 0.55 - i * 0.1],
          }}
          transition={{
            duration: beatSec,
            delay:    (i * beatSec) / 3,
            repeat:   Infinity,
            ease:     "easeInOut",
          }}
        />
      ))}

      {/* ── Inner glowing ring ───────────────────────────────────────────────── */}
      <motion.div
        className="relative z-10 w-52 h-52 rounded-full flex flex-col items-center justify-center
                   bg-background/80 backdrop-blur-md border border-white/10"
        animate={{
          boxShadow: [
            `inset 0 0 18px ${colorFaint}, 0 0 18px ${colorFaint}`,
            `inset 0 0 32px ${colorMid},   0 0 38px ${colorMid}`,
            `inset 0 0 18px ${colorFaint}, 0 0 18px ${colorFaint}`,
          ],
        }}
        transition={{ duration: beatSec, repeat: Infinity, ease: "easeInOut" }}
      >
        {/* Icon */}
        <motion.div animate={{ color }} transition={{ duration: 0.7 }}>
          <Activity className="w-10 h-10 mb-1" />
        </motion.div>

        {/* Label */}
        <div className="font-display text-[10px] tracking-widest text-muted-foreground uppercase mb-0.5">
          System Status
        </div>

        {/* Status text */}
        <motion.div
          className="font-display text-xl font-bold"
          animate={{ color }}
          transition={{ duration: 0.7 }}
          style={{ textShadow: `0 0 12px ${colorMid}` }}
        >
          {latestVital?.status ?? "INITIALIZING"}
        </motion.div>

        {/* HR readout */}
        <motion.div
          className="font-mono text-xs mt-1"
          animate={{ color: colorMid }}
          transition={{ duration: 0.7 }}
        >
          {latestVital?.hr ?? "--"} BPM
        </motion.div>
      </motion.div>

      {/* ── Orbiting particle 1 — white, 10× beat period ────────────────────── */}
      {/* 
        Key insight: Framer Motion keeps rotate: 360 continuous across duration changes.
        CSS animation-duration changes restart the animation from 0 — that was the jank.
      */}
      <motion.div
        className="absolute inset-0 rounded-full pointer-events-none"
        animate={{ rotate: 360 }}
        transition={{ duration: beatSec * 10, repeat: Infinity, ease: "linear" }}
      >
        <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full
                        bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
      </motion.div>

      {/* ── Orbiting particle 2 — persona color, counter-rotate, 15× beat ───── */}
      <motion.div
        className="absolute inset-0 rounded-full pointer-events-none"
        animate={{ rotate: -360 }}
        transition={{ duration: beatSec * 15, repeat: Infinity, ease: "linear" }}
      >
        <div
          className="absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-2 rounded-full"
          style={{
            backgroundColor: personaColor,
            boxShadow: `0 0 8px ${personaColor}88`,
            transition: "background-color 0.5s ease, box-shadow 0.5s ease",
          }}
        />
      </motion.div>

    </div>
  );
}