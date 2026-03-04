import { pgTable, text, serial, integer, doublePrecision, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const vitals = pgTable("vitals", {
  id: serial("id").primaryKey(),
  hr: integer("hr").notNull(),
  bpSys: integer("bp_sys").notNull(),
  bpDia: integer("bp_dia").notNull(),
  temp: doublePrecision("temp").notNull(), // in Celsius or Fahrenheit
  spo2: integer("spo2").notNull(),
  status: text("status").notNull(), // 'Optimal', 'Observation', 'Action Required'
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});

export const insertVitalSchema = createInsertSchema(vitals).omit({ id: true, timestamp: true });

export type Vital = typeof vitals.$inferSelect;
export type InsertVital = z.infer<typeof insertVitalSchema>;

export type VitalsListResponse = Vital[];
