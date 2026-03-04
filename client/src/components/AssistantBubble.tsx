import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, ShieldAlert, CheckCircle2, Loader2, X } from "lucide-react";

interface AssistantBubbleProps {
  isVisible: boolean;
  isInferring: boolean;
  response: { action: string; durationMins: number; rationale: string } | null;
  anomalyType: string | null;
  onDismiss: () => void;
}

export function AssistantBubble({ isVisible, isInferring, response, anomalyType, onDismiss }: AssistantBubbleProps) {
  const [treatmentActive, setTreatmentActive] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);

  useEffect(() => {
    if (treatmentActive && timeLeft > 0) {
      const timer = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
      return () => clearInterval(timer);
    } else if (timeLeft === 0 && treatmentActive) {
      setTreatmentActive(false);
    }
  }, [treatmentActive, timeLeft]);

  const handleStartTreatment = () => {
    if (response) {
      setTreatmentActive(true);
      setTimeLeft(response.durationMins * 60); // Convert mins to seconds for demo
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="fixed bottom-6 right-6 w-[380px] z-50"
        >
          <div className="relative overflow-hidden rounded-2xl bg-card/60 backdrop-blur-2xl border border-destructive/30 shadow-[0_10px_40px_rgba(0,0,0,0.5),0_0_20px_rgba(255,0,0,0.1)]">
            
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-gradient-to-r from-destructive/20 to-transparent">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5 text-destructive" />
                <span className="font-display font-bold text-sm tracking-wide text-foreground">AI HEALTH ASSISTANT</span>
              </div>
              <button onClick={onDismiss} className="text-muted-foreground hover:text-white transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5">
              {isInferring ? (
                <div className="flex flex-col items-center justify-center py-6 gap-3 text-muted-foreground">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                  <p className="font-display text-xs uppercase tracking-widest animate-pulse">Running Neural Inference...</p>
                </div>
              ) : response ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-foreground mb-1">Recommended Action</p>
                      <p className="text-lg font-display text-white leading-tight">{response.action}</p>
                    </div>
                  </div>
                  
                  <div className="bg-black/30 rounded-lg p-3 border border-white/5">
                    <p className="text-xs text-muted-foreground leading-relaxed italic border-l-2 border-primary/50 pl-2">
                      {response.rationale}
                    </p>
                  </div>

                  {!treatmentActive ? (
                    <button
                      onClick={handleStartTreatment}
                      className="w-full py-3 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-primary/80 to-primary text-black shadow-[0_0_15px_rgba(0,255,255,0.4)] hover:shadow-[0_0_25px_rgba(0,255,255,0.6)] hover:scale-[1.02] active:scale-[0.98] transition-all"
                    >
                      INITIATE PROTOCOL
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-xs font-display">
                        <span className="text-primary flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Intervention Active</span>
                        <span className="text-white font-mono">{formatTime(timeLeft)}</span>
                      </div>
                      <div className="w-full h-1.5 bg-black rounded-full overflow-hidden">
                        <motion.div 
                          className="h-full bg-primary"
                          initial={{ width: "100%" }}
                          animate={{ width: `${(timeLeft / (response.durationMins * 60)) * 100}%` }}
                          transition={{ duration: 1, ease: "linear" }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
