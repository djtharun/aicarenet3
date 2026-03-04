import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { TrendingUp, TrendingDown, Minus, Info } from "lucide-react";
import type { Persona } from "@/hooks/use-vitals";
import { PERSONA_META } from "@/hooks/use-vitals";

// ── Which vitals are "good when high" vs "bad when high" ─────────────────────
// spo2: down is bad (red), up is good (green) — opposite of hr/bp/temp
type TrendDirection = "higher-is-bad" | "lower-is-bad";

interface VitalCardProps {
  title: string;
  value: string | number;
  unit: string;
  trend: number;             // percentage change
  trendDirection?: TrendDirection; // default: "higher-is-bad"
  inferenceText: string;
  colorHex: string;          // base color, overridden by persona when alert
  icon: React.ReactNode;
  isAlert?: boolean;
  activePersona?: Persona;   // Fix #2: receive persona so card can react to switches
}

export function VitalCard({
  title,
  value,
  unit,
  trend,
  trendDirection = "higher-is-bad",
  inferenceText,
  colorHex,
  icon,
  isAlert,
  activePersona,
}: VitalCardProps) {
  // Fix #5: Reset flip state when persona changes
  const [isFlipped, setIsFlipped] = useState(false);
  useEffect(() => {
    setIsFlipped(false);
  }, [activePersona]);

  // Fix #2: When alert, tint with persona color so card visually matches control panel
  const personaColor = activePersona ? PERSONA_META[activePersona].color : null;
  const resolvedColor = isAlert && personaColor ? personaColor : colorHex;

  // Fix #1: Trend color logic is now direction-aware
  // higher-is-bad (hr, bp, temp): up = red,   down = green
  // lower-is-bad  (spo2):         up = green, down = red
  const isTrendBad =
    trendDirection === "higher-is-bad" ? trend > 1 : trend < -1;
  const isTrendGood =
    trendDirection === "higher-is-bad" ? trend < -1 : trend > 1;

  const trendColor = isTrendBad
    ? "text-red-400"
    : isTrendGood
    ? "text-green-400"
    : "text-gray-400";

  const TrendIcon = isTrendBad
    ? TrendingUp
    : isTrendGood
    ? TrendingDown
    : Minus;

  // Fix #3: Alert state changes the value glow + adds shake animation
  const alertGlow = isAlert
    ? `0 0 24px ${resolvedColor}90, 0 0 8px ${resolvedColor}60`
    : `0 0 15px ${resolvedColor}40`;

  return (
    <div className="relative w-full h-36 perspective-1000">
      {/* Outer div handles shake only — completely separate from flip animation */}
      <motion.div
        className="w-full h-full"
        animate={{ x: isAlert && !isFlipped ? [0, -4, 4, -3, 3, 0] : 0 }}
        transition={{ duration: 0.4, repeat: isAlert && !isFlipped ? Infinity : 0, repeatDelay: 3 }}
      >
        {/* Inner div handles flip only */}
        <motion.div
          className="w-full h-full relative transform-style-3d cursor-pointer"
          animate={{ rotateY: isFlipped ? 180 : 0 }}
          transition={{ duration: 0.6, type: "spring", stiffness: 260, damping: 20 }}
          onClick={() => setIsFlipped(!isFlipped)}
        >
        {/* FRONT */}
        <div
          className={`absolute w-full h-full backface-hidden glass-panel rounded-xl p-5 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1`}
          style={{
            // Fix #2 + #3: Border and shadow reflect persona color when alerting
            borderColor: isAlert ? resolvedColor + "80" : undefined,
            boxShadow: isAlert
              ? `0 0 24px ${resolvedColor}30, inset 0 0 20px ${resolvedColor}08`
              : undefined,
          }}
        >
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-2">
              <div
                className="p-2 rounded-lg bg-black/40 transition-colors duration-500"
                style={{ color: resolvedColor }}
              >
                {icon}
              </div>
              <h3 className="font-display text-sm text-muted-foreground">{title}</h3>
            </div>

            {/* Fix #1: Direction-aware trend badge */}
            <div className={`flex items-center gap-1 text-xs ${trendColor}`}>
              <TrendIcon className="w-3 h-3" />
              <span>{Math.abs(trend).toFixed(1)}%</span>
            </div>
          </div>

          {/* Fix #3: Value color + glow intensifies on alert */}
          <div className="flex items-baseline gap-1 mt-2">
            <span
              className="font-display text-4xl font-bold tracking-tight transition-all duration-500"
              style={{
                color: isAlert ? resolvedColor : "hsl(var(--foreground))",
                textShadow: alertGlow,
              }}
            >
              {value}
            </span>
            <span className="text-sm font-medium text-muted-foreground">{unit}</span>
          </div>

          {/* Fix #3: Alert ping dot uses persona color */}
          {isAlert && (
            <>
              <div
                className="absolute -top-2 -right-2 w-4 h-4 rounded-full animate-ping"
                style={{ backgroundColor: resolvedColor }}
              />
              <div
                className="absolute -top-2 -right-2 w-4 h-4 rounded-full"
                style={{ backgroundColor: resolvedColor }}
              />
            </>
          )}
        </div>

        {/* BACK — Fix #4: Shows live inferenceText (re-renders as prop updates) */}
        <div
          className="absolute w-full h-full backface-hidden glass-panel rounded-xl p-5 rotate-y-180 flex flex-col transition-colors duration-500"
          style={{ borderColor: resolvedColor + "60" }}
        >
          <div
            className="flex items-center gap-2 mb-3 border-b border-white/10 pb-2"
          >
            <Info className="w-4 h-4 transition-colors duration-500" style={{ color: resolvedColor }} />
            <h3 className="font-display text-sm text-foreground">AI Inference</h3>
            {/* Fix #4: Subtle live indicator so user knows text is current */}
            <div
              className="ml-auto w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ backgroundColor: resolvedColor }}
            />
          </div>

          {/* Fix #5: Persona badge on back so context is clear after a switch */}
          {activePersona && (
            <div
              className="text-[10px] font-mono mb-2 px-2 py-0.5 rounded-full self-start border"
              style={{
                color: resolvedColor,
                borderColor: resolvedColor + "40",
                background: resolvedColor + "12",
              }}
            >
              {PERSONA_META[activePersona].icon} {PERSONA_META[activePersona].label}
            </div>
          )}

          <p className="text-sm text-muted-foreground leading-relaxed flex-1 overflow-y-auto pr-1 custom-scrollbar">
            {inferenceText}
          </p>
        </div>
        </motion.div>
      </motion.div>
    </div>
  );
}