import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  app.get(api.vitals.list.path, async (req, res) => {
    const data = await storage.getVitals();
    res.json(data);
  });

  app.get(api.vitals.latest.path, async (req, res) => {
    const data = await storage.getLatestVital();
    if (!data) {
      return res.status(404).json({ message: "No vitals found" });
    }
    res.json(data);
  });

  // SSE Stream
  app.get('/api/vitals/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    // Send initial connection message
    res.write(`: connected\n\n`);

    // Simulate vitals generation every 2 seconds
    let hr = 75;
    let bpSys = 120;
    let bpDia = 80;
    let temp = 36.5;
    let spo2 = 98;
    
    const intervalId = setInterval(async () => {
      // add some random walk
      hr += Math.floor(Math.random() * 5) - 2;
      bpSys += Math.floor(Math.random() * 5) - 2;
      bpDia += Math.floor(Math.random() * 3) - 1;
      temp += (Math.random() * 0.4) - 0.2;
      spo2 += Math.floor(Math.random() * 3) - 1;
      
      // clamp values
      hr = Math.max(50, Math.min(180, hr));
      bpSys = Math.max(90, Math.min(180, bpSys));
      bpDia = Math.max(60, Math.min(110, bpDia));
      temp = Math.max(35, Math.min(41, temp));
      spo2 = Math.max(80, Math.min(100, spo2));
      
      let status = "Optimal";
      if (spo2 < 92 || hr > 120 || temp > 38) {
        status = "Action Required";
      } else if (spo2 < 95 || hr > 100 || temp > 37.5 || bpSys > 140) {
        status = "Observation";
      }

      const newVital = await storage.insertVital({
        hr,
        bpSys,
        bpDia,
        temp: Number(temp.toFixed(1)),
        spo2,
        status,
      });

      res.write(`data: ${JSON.stringify(newVital)}\n\n`);
    }, 2000);

    req.on('close', () => {
      clearInterval(intervalId);
    });
  });

  return httpServer;
}
