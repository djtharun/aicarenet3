import { db } from "./db";
import { vitals, type Vital, type InsertVital } from "@shared/schema";
import { desc } from "drizzle-orm";

export interface IStorage {
  getVitals(): Promise<Vital[]>;
  getLatestVital(): Promise<Vital | undefined>;
  insertVital(vital: InsertVital): Promise<Vital>;
}

export class DatabaseStorage implements IStorage {
  async getVitals(): Promise<Vital[]> {
    return await db.select().from(vitals).orderBy(desc(vitals.timestamp)).limit(100);
  }
  
  async getLatestVital(): Promise<Vital | undefined> {
    const [latest] = await db.select().from(vitals).orderBy(desc(vitals.timestamp)).limit(1);
    return latest;
  }

  async insertVital(vital: InsertVital): Promise<Vital> {
    const [newVital] = await db.insert(vitals).values(vital).returning();
    return newVital;
  }
}

export const storage = new DatabaseStorage();
