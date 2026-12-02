import { z } from "zod";
import type { loadCohort } from "./cohort.functions";

export type Cohort = Awaited<ReturnType<typeof loadCohort>>;
const cacheKey = "protos-cohort";
const bpReading = z.object({
  date: z.string(),
  systolic: z.number(),
  diastolic: z.number(),
  readings: z.number().int().positive(),
});

const schema = z.object({
  today: z.iso.date(),
  newly: z.number().int().nonnegative(),
  excluded: z.number().int().nonnegative(),
  planned: z.number().int().nonnegative(),
  deferred: z.number().int().nonnegative(),
  returned: z.number().int().nonnegative(),
  weekly: z.array(z.number().int().nonnegative()).length(6),
  members: z.array(z.string().min(1)),
  measures: z.object({
    cohortSize: z.number().int().nonnegative(),
    totalPatients: z.number().int().nonnegative(),
    rasEligible: z.number().int().nonnegative(),
    rasAdherent: z.number().int().nonnegative(),
    bpControlled: z.number().int().nonnegative(),
    both: z.number().int().nonnegative(),
  }),
  patients: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      mr: z.string(),
      language: z.string(),
      gender: z.enum(["male", "female", "other", "unknown"]).nullable(),
      birthDate: z.iso.date().nullable(),
      group: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
      rank: z.number().int().positive(),
      status: z.enum(["Unplanned", "Planned", "Set aside", "Excluded"]),
      reasons: z.array(z.string()),
      why: z.array(z.string()),
      bp: z.object({
        values: z.array(bpReading),
        current: bpReading.nullable(),
        last: bpReading.nullable(),
        monthsSince: z.number().nonnegative(),
      }),
      context: z.array(
        z.object({
          code: z.string(),
          label: z.string(),
          unit: z.string(),
          goal: z.number(),
          values: z.array(z.object({ date: z.string(), value: z.number() })),
        }),
      ),
      coverage: z.array(
        z.object({
          key: z.string(),
          label: z.string(),
          ingredients: z.array(z.string()),
          prescribed: z.boolean(),
          fills: z.number().int().nonnegative(),
          firstFill: z.string().nullable(),
          pdc: z.number().nullable(),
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
