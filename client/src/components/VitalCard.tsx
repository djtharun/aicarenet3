import { useState } from "react";
import { motion } from "framer-motion";
import { TrendingUp, TrendingDown, Minus, Info } from "lucide-react";
import type { Vital } from "@shared/schema";

interface VitalCardProps {
  title: string;
  value: string | number;
  unit: string;
  trend: number; // percentage change
  inferenceText: string;
  colorHex: string;
  icon: React.ReactNode;
  isAlert?: boolean;
}

export function VitalCard({ title, value, unit, trend, inferenceText, colorHex, icon, isAlert }: VitalCardProps) {
  const [isFlipped, setIsFlipped] = useState(false);

  return (
    <div className="relative w-full h-36 perspective-1000">
      <motion.div
        className="w-full h-full relative transform-style-3d cursor-pointer"
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{ duration: 0.6, type: "spring", stiffness: 260, damping: 20 }}
        onClick={() => setIsFlipped(!isFlipped)}
      >
        {/* FRONT */}
        <div 
          className={`absolute w-full h-full backface-hidden glass-panel rounded-xl p-5 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 ${
            isAlert ? 'border-destructive/50 shadow-[0_0_20px_rgba(255,0,0,0.2)]' : 'hover:shadow-[0_0_20px_rgba(0,255,255,0.1)]'
          }`}
        >
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-black/40" style={{ color: colorHex }}>
                {icon}
              </div>
              <h3 className="font-display text-sm text-muted-foreground">{title}</h3>
            </div>
            
            <div className="flex items-center gap-1 text-xs">
              {trend > 0 ? <TrendingUp className="w-3 h-3 text-red-400" /> : 
               trend < 0 ? <TrendingDown className="w-3 h-3 text-green-400" /> : 
               <Minus className="w-3 h-3 text-gray-400" />}
              <span className={trend > 0 ? "text-red-400" : trend < 0 ? "text-green-400" : "text-gray-400"}>
                {Math.abs(trend).toFixed(1)}%
              </span>
            </div>
          </div>
          
          <div className="flex items-baseline gap-1 mt-2">
            <span className="font-display text-4xl font-bold tracking-tight text-foreground" style={{ textShadow: `0 0 15px ${colorHex}40` }}>
              {value}
            </span>
            <span className="text-sm font-medium text-muted-foreground">{unit}</span>
          </div>
          
          {isAlert && (
            <div className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-destructive animate-ping" />
          )}
        </div>

        {/* BACK */}
        <div 
          className="absolute w-full h-full backface-hidden glass-panel rounded-xl p-5 rotate-y-180 flex flex-col"
          style={{ borderColor: colorHex }}
        >
          <div className="flex items-center gap-2 mb-3 border-b border-white/10 pb-2">
            <Info className="w-4 h-4" style={{ color: colorHex }} />
            <h3 className="font-display text-sm text-foreground">AI Inference</h3>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed flex-1 overflow-y-auto pr-1 custom-scrollbar">
            {inferenceText}
          </p>
        </div>
      </motion.div>
    </div>
  );
}
