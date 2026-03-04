import { z } from 'zod';
import { insertVitalSchema, vitals } from './schema';

export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  notFound: z.object({
    message: z.string(),
  }),
  internal: z.object({
    message: z.string(),
  }),
};

export const api = {
  vitals: {
    list: {
      method: 'GET' as const,
      path: '/api/vitals' as const,
      responses: {
        200: z.array(z.custom<typeof vitals.$inferSelect>()),
      },
    },
    latest: {
      method: 'GET' as const,
      path: '/api/vitals/latest' as const,
      responses: {
        200: z.custom<typeof vitals.$inferSelect>(),
      },
    }
  },
};

// SSE STREAMS
export const streams = {
  vitals: {
    path: '/api/vitals/stream' as const,
    chunk: z.custom<typeof vitals.$inferSelect>(),
  },
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}
