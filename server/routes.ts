import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import { z } from "zod";
import path from "path";

// ─── Persona types ────────────────────────────────────────────────────────────
export const PERSONAS = [
  "healthy",
  "hypertension",
  "afib",
  "heart_attack",
  "burnout",
  "dehydration",
] as const;
export type Persona = (typeof PERSONAS)[number];

const PYTHON_SIMULATOR_PATH = path.resolve(
  process.cwd(),
  "server/patient_simulator.py"
);

// ─── Simulator Bridge ─────────────────────────────────────────────────────────
/**
 * SimulatorBridge spawns the Python PatientSimulator as a child process and
 * pipes its JSONL stdout into a shared in-memory buffer that the SSE handler
 * reads from. Swapping persona kills the old process and spawns a fresh one.
 */
class SimulatorBridge {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private _currentPersona: Persona = "healthy";
  private _latestVitals: SimVitals | null = null;
  private _listeners: Set<(v: SimVitals) => void> = new Set();
  private _lineBuffer = "";

  get currentPersona() {
    return this._currentPersona;
  }
  get latestVitals() {
    return this._latestVitals;
  }

  subscribe(fn: (v: SimVitals) => void) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  start(persona: Persona = "healthy") {
    this.stop();
    this._currentPersona = persona;

    // Map "healthy" to the Python persona name
    const pyPersona = persona === "healthy" ? "healthy" : persona;

    this.proc = spawn("/home/djth/miniconda3/envs/aicarenet-env/bin/python3", [
      PYTHON_SIMULATOR_PATH,
      "--persona",
      pyPersona,
      "--duration",
      "86400",
      "--realtime",
      "--seed",
      String(Math.floor(Math.random() * 100000)),
    ]);

    this.proc.stdout.on("data", (chunk: Buffer) => {
      this._lineBuffer += chunk.toString();
      const lines = this._lineBuffer.split("\n");
      this._lineBuffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim() || line.startsWith('{"stream_meta"')) continue;
        try {
          const parsed = JSON.parse(line);
          if (!parsed.vitals) continue;
          const v = this._mapToSimVitals(parsed);
          this._latestVitals = v;
          this._listeners.forEach((fn) => fn(v));
        } catch {
          /* ignore parse errors */
        }
      }
    });

    this.proc.stderr.on("data", (d: Buffer) =>
      console.error("[simulator]", d.toString().trim())
    );
    this.proc.on("exit", (code) =>
      console.log(`[simulator] exited with code ${code}`)
    );

    console.log(`[simulator] started persona=${persona}`);
  }

  setPersona(persona: Persona) {
    if (persona === this._currentPersona) return;
    this.start(persona);
  }

  stop() {
    if (this.proc) {
      this.proc.kill("SIGTERM");
      this.proc = null;
    }
  }

  private _mapToSimVitals(parsed: any): SimVitals {
    const v = parsed.vitals;
    return {
      hr: v.heart_rate_bpm,
      bpSys: v.sys_bp_mmhg,
      bpDia: v.dia_bp_mmhg,
      temp: v.wrist_temp_celsius,
      spo2: v.spo2_pct,
      persona: parsed.persona as Persona,
      t_elapsed_s: parsed.t_elapsed_s,
    };
  }
}

interface SimVitals {
  hr: number;
  bpSys: number;
  bpDia: number;
  temp: number;
  spo2: number;
  persona: Persona;
  t_elapsed_s: number;
}

function deriveStatus(v: SimVitals): string {
  if (v.spo2 < 92 || v.hr > 120 || v.temp > 38) return "Action Required";
  if (v.spo2 < 95 || v.hr > 100 || v.temp > 37.5 || v.bpSys > 140)
    return "Observation";
  return "Optimal";
}

// ─── Singleton bridge ─────────────────────────────────────────────────────────
export const simulatorBridge = new SimulatorBridge();

// ─── Routes ───────────────────────────────────────────────────────────────────
export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Boot the simulator immediately on startup (healthy persona)
  simulatorBridge.start("healthy");

  // ── REST: historical vitals ────────────────────────────────────────────────
  app.get(api.vitals.list.path, async (_req, res) => {
    const data = await storage.getVitals();
    res.json(data);
  });

  app.get(api.vitals.latest.path, async (_req, res) => {
    const data = await storage.getLatestVital();
    if (!data) return res.status(404).json({ message: "No vitals found" });
    res.json(data);
  });

  // ── REST: persona control ─────────────────────────────────────────────────
  const PersonaBody = z.object({ persona: z.enum(PERSONAS) });

  /** GET /api/simulator/persona  → { persona: "hypertension" } */
  app.get("/api/simulator/persona", (_req, res) => {
    res.json({ persona: simulatorBridge.currentPersona });
  });

  /** POST /api/simulator/persona  body: { persona: "afib" } */
  app.post("/api/simulator/persona", (req, res) => {
    const result = PersonaBody.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error.flatten() });
    }
    simulatorBridge.setPersona(result.data.persona);
    res.json({ persona: result.data.persona, switched: true });
  });

  /** GET /api/simulator/personas → list of all available personas */
  app.get("/api/simulator/personas", (_req, res) => {
    res.json({ personas: PERSONAS });
  });

  // ── SSE: live vitals stream ────────────────────────────────────────────────
  app.get("/api/vitals/stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.write(": connected\n\n");

    // Flush any buffered latest vital immediately so client sees data fast
    if (simulatorBridge.latestVitals) {
      sendVital(simulatorBridge.latestVitals, res);
    }

    const unsubscribe = simulatorBridge.subscribe(async (simVitals) => {
      const status = deriveStatus(simVitals);
      try {
        const newVital = await storage.insertVital({
          hr:    Math.round(simVitals.hr),     // schema: integer
          bpSys: Math.round(simVitals.bpSys),  // schema: integer
          bpDia: Math.round(simVitals.bpDia),  // schema: integer
          temp:  Math.round(simVitals.temp * 100) / 100,  // schema: doublePrecision — keep 2dp
          spo2:  Math.round(simVitals.spo2),   // schema: integer
          status,
        });
        // Attach current persona so the frontend can reflect it
        res.write(
          `data: ${JSON.stringify({ ...newVital, persona: simVitals.persona })}\n\n`
        );
      } catch (err) {
        console.error("[stream] db insert failed:", err);
      }
    });

    req.on("close", () => {
      unsubscribe();
    });
  });

  return httpServer;
}

function sendVital(
  v: SimVitals,
  res: Parameters<Parameters<Express["get"]>[1]>[1]
) {
  const status = deriveStatus(v);
  const payload = {
    id: -1, // ephemeral — no DB id yet
    hr: v.hr,
    bpSys: v.bpSys,
    bpDia: v.bpDia,
    temp: v.temp,
    spo2: v.spo2,
    status,
    persona: v.persona,
    timestamp: new Date().toISOString(),
  };
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}