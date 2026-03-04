import { useMemo } from "react";
import { 
  ResponsiveContainer, 
  ComposedChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ReferenceArea,
} from "recharts";
import { format } from "date-fns";
import type { LiveVital, AnomalyType } from "@/hooks/use-vitals";

interface TimelineGraphProps {
  data: LiveVital[];
  anomaly: { type: AnomalyType; vital: LiveVital } | null;
}

export function TimelineGraph({ data, anomaly }: TimelineGraphProps) {
  const chartData = useMemo(() => {
    if (!data.length) return [];

    // Calculate a simple trend for the prediction line
    const last10 = data.slice(-10);
    const hrTrend = last10.length > 1 ? (last10[last10.length - 1].hr - last10[0].hr) / 10 : 0;
    const spo2Trend = last10.length > 1 ? (last10[last10.length - 1].spo2 - last10[0].spo2) / 10 : 0;

    const baseData = data.map(d => {
      const ts = d.timestamp instanceof Date ? d.timestamp : new Date(d.timestamp);
      const timeLabel = isNaN(ts.getTime()) ? '--:--:--' : format(ts, 'HH:mm:ss');
      return {
        ...d,
        timeLabel,
        actualHr: d.hr,
        actualSpo2: d.spo2,
        predictedHr: null,
        predictedSpo2: null,
        isPrediction: false
      };
    });

    // Add 15 minutes of predicted future data (simulated 1 data point per min)
    const lastPoint = baseData[baseData.length - 1];
    const predictions = [];
    const lastTs = lastPoint.timestamp instanceof Date ? lastPoint.timestamp : new Date(lastPoint.timestamp);
    const lastTime = isNaN(lastTs.getTime()) ? Date.now() : lastTs.getTime();
    
    for (let i = 1; i <= 15; i++) {
      predictions.push({
        timeLabel: format(new Date(lastTime + i * 60000), 'HH:mm:ss'),
        actualHr: null,
        actualSpo2: null,
        predictedHr: Math.min(200, Math.max(40, lastPoint.hr + (hrTrend * i))),
        predictedSpo2: Math.min(100, Math.max(70, lastPoint.spo2 + (spo2Trend * i))),
        isPrediction: true,
        // Carry over timestamp for ReferenceArea logic
        timestamp: new Date(lastTime + i * 60000).toISOString()
      });
    }

    // Link the last actual point to the prediction start to make lines continuous
    baseData[baseData.length - 1].predictedHr = baseData[baseData.length - 1].actualHr;
    baseData[baseData.length - 1].predictedSpo2 = baseData[baseData.length - 1].actualSpo2;

    return [...baseData, ...predictions];
  }, [data]);

  if (!data.length) {
    return <div className="w-full h-64 flex items-center justify-center text-muted-foreground font-display">Awaiting Telemetry...</div>;
  }

  // Find boundaries for the warning zone
  const warningStart = anomaly ? format(new Date(anomaly.vital.timestamp), 'HH:mm:ss') : null;
  const lastTimeLabel = chartData[chartData.length - 1].timeLabel;

  return (
    <div className="w-full h-72 glass-panel p-4 rounded-2xl relative overflow-hidden">
      <div className="absolute top-4 left-6 flex items-center gap-4 z-10">
        <h3 className="font-display text-sm text-foreground">Timeline of Inference</h3>
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-[hsl(var(--primary))]" /> HR</span>
          <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-[hsl(var(--status-optimal))]" /> SpO2</span>
          <span className="flex items-center gap-1"><div className="w-2 h-0.5 border-t border-dashed border-white/50" /> Prediction</span>
        </div>
      </div>
      
      <div className="w-full h-full mt-4">
        {/* key on persona forces recharts to remount on persona switch, clearing stale data */}
        <ResponsiveContainer width="100%" height="100%" key={data[0]?.persona ?? "none"}>
          <ComposedChart data={chartData} margin={{ top: 20, right: 0, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis 
              dataKey="timeLabel" 
              stroke="rgba(255,255,255,0.2)" 
              fontSize={10} 
              tickMargin={10}
              minTickGap={30}
              fontFamily="Rajdhani"
            />
            <YAxis 
              yAxisId="left" 
              stroke="rgba(255,255,255,0.2)" 
              fontSize={10} 
              domain={['dataMin - 10', 'dataMax + 10']} 
              fontFamily="Rajdhani"
            />
            <YAxis 
              yAxisId="right" 
              orientation="right" 
              stroke="rgba(255,255,255,0.2)" 
              fontSize={10} 
              domain={[80, 100]} 
              fontFamily="Rajdhani"
              hide
            />
            <Tooltip 
              contentStyle={{ backgroundColor: 'rgba(10, 15, 20, 0.9)', backdropFilter: 'blur(8px)', borderColor: 'rgba(0, 255, 255, 0.2)', borderRadius: '8px' }}
              itemStyle={{ fontFamily: 'Rajdhani' }}
              labelStyle={{ fontFamily: 'Orbitron', color: '#fff', marginBottom: '4px' }}
            />

            {/* Warning Zone highlight */}
            {anomaly && warningStart && (
              <ReferenceArea 
                x1={warningStart} 
                x2={lastTimeLabel} 
                yAxisId="left" 
                fill="hsl(var(--destructive))" 
                fillOpacity={0.1} 
              />
            )}

            {/* Actual Data Lines */}
            <Line 
              yAxisId="left" 
              type="monotone" 
              dataKey="actualHr" 
              stroke="hsl(var(--primary))" 
              strokeWidth={2} 
              dot={false}
              animationDuration={500}
            />
            <Line 
              yAxisId="right" 
              type="monotone" 
              dataKey="actualSpo2" 
              stroke="hsl(var(--status-optimal))" 
              strokeWidth={2} 
              dot={false}
              animationDuration={500}
            />

            {/* Ghost Traces (Predictions) */}
            <Line 
              yAxisId="left" 
              type="monotone" 
              dataKey="predictedHr" 
              stroke="hsl(var(--primary))" 
              strokeWidth={2} 
              strokeDasharray="4 4" 
              dot={false} 
              opacity={0.4}
            />
            <Line 
              yAxisId="right" 
              type="monotone" 
              dataKey="predictedSpo2" 
              stroke="hsl(var(--status-optimal))" 
              strokeWidth={2} 
              strokeDasharray="4 4" 
              dot={false} 
              opacity={0.4}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}