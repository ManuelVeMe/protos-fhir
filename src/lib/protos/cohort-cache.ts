import { z } from "zod";
import type { loadCohort } from "./cohort.functions";

export type Cohort = Awaited<ReturnType<typeof loadCohort>>;
const cacheKey = "protos-cohort";

const schema = z.object({
  today: z.iso.date(),
  newly: z.number().int().nonnegative(),
  excluded: z.number().int().nonnegative(),
  planned: z.number().int().nonnegative(),
  deferred: z.number().int().nonnegative(),
  returned: z.number().int().nonnegative(),
  weekly: z.array(z.number().int().nonnegative()).length(6),
  patients: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      mr: z.string(),
      language: z.string(),
      gender: z.enum(["male", "female", "other", "unknown"]).nullable(),
      birthDate: z.iso.date().nullable(),
      group: z.number().int().min(1).max(4),
      rank: z.number().int().positive(),
      status: z.enum(["Unplanned", "Planned", "Set aside", "Excluded"]),
      reasons: z.array(z.string()),
      markers: z.array(
        z.object({
          code: z.string(),
          label: z.string(),
          goal: z.number(),
          secondaryGoal: z.number().optional(),
          worsening: z.boolean(),
          overdue: z.number(),
          offTarget: z.boolean(),
          untreated: z.boolean(),
          current: z.boolean(),
          monthsSince: z.number().nonnegative(),
          context: z.string(),
          values: z.array(
            z.object({ date: z.string(), value: z.number(), secondary: z.number().optional() }),
          ),
        }),
      ),
      coverage: z.array(
        z.object({
          label: z.string(),
          codes: z.array(z.string()),
          pdc: z.number().nullable(),
          worsening: z.boolean(),
          intervals: z.array(z.object({ start: z.string(), end: z.string() })),
        }),
      ),
    }),
  ),
});

export function isCohort(value: unknown): value is Cohort {
  return schema.safeParse(value).success;
}

export function clearCohortCache() {
  try {
    sessionStorage.removeItem(cacheKey);
  } catch {
    // Storage may be unavailable; a fresh server read must still work.
  }
}

export function readCohortCache(): Cohort | undefined {
  try {
    const raw = sessionStorage.getItem(cacheKey);
    if (!raw) return undefined;
    const value: unknown = JSON.parse(raw);
    const parsed = schema.safeParse(value);
    if (parsed.success && isCohort(parsed.data)) {
      sessionStorage.setItem(cacheKey, JSON.stringify(parsed.data));
      return parsed.data;
    }
  } catch {
    // Discard malformed or inaccessible browser state.
  }
  clearCohortCache();
  return undefined;
}

export function writeCohortCache(data: Cohort) {
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(schema.parse(data)));
  } catch {
    // Browser caching is optional, never a prerequisite for displaying data.
  }
}
