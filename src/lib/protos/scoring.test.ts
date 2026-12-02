import { describe, it, expect } from "vitest";
import type * as fhir4 from "fhir/r4";
import {
  alertReason,
  classifyCohort,
  groupFor,
  interventionType,
  isSocialCondition,
  medClassesOf,
  monthsBefore,
  overrideValid,
  patientValid,
  pdcOf,
  rankCohort,
  representativeBp,
  type CohortResources,
} from "./scoring";
const TODAY = "2026-12-01";
const empty = (): CohortResources => ({
  patients: [],
  observations: [],
  requests: [],
  medications: [],
  dispenses: [],
  appointments: [],
  tasks: [],
  conditions: [],
});
const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const patient = (id: string, family = id): fhir4.Patient => ({
  resourceType: "Patient",
  id,
  name: [{ family }],
});
const condition = (id: string, code: string, text: string): fhir4.Condition => ({
  resourceType: "Condition",
  subject: { reference: `Patient/${id}` },
  clinicalStatus: { coding: [{ code: "active" }] },
  code: { coding: [{ code }], text },
});
const htn = (id: string) => condition(id, "59621000", "Essential hypertension (disorder)");
const request = (id: string, text: string): fhir4.MedicationRequest => ({
  resourceType: "MedicationRequest",
  status: "active",
  intent: "order",
  subject: { reference: `Patient/${id}` },
  medicationCodeableConcept: { text },
});
const fill = (id: string, text: string, date: string, days = 30): fhir4.MedicationDispense => ({
  resourceType: "MedicationDispense",
  status: "completed",
  subject: { reference: `Patient/${id}` },
  medicationCodeableConcept: { text },
  whenHandedOver: date,
  daysSupply: { value: days },
});
const fills = (id: string, text: string, first: string, count: number, every = 30) =>
  Array.from({ length: count }, (_, i) => fill(id, text, addDays(first, i * every)));
const bp = (id: string, date: string, sys: number, dia: number): fhir4.Observation => ({
  resourceType: "Observation",
  status: "final",
  subject: { reference: `Patient/${id}` },
  code: { coding: [{ code: "85354-9" }] },
  effectiveDateTime: date,
  component: [
    { code: { coding: [{ code: "8480-6" }] }, valueQuantity: { value: sys } },
    { code: { coding: [{ code: "8462-4" }] }, valueQuantity: { value: dia } },
  ],
});
/** One hypertensive patient; `extra` adds resources for that patient. */
function one(extra: Partial<CohortResources>, id = "p") {
  const r = empty();
  r.patients = [patient(id)];
  r.conditions = [htn(id)];
  for (const [k, v] of Object.entries(extra)) (r as Record<string, unknown[]>)[k]!.push(...v);
  const row = rankCohort(r, TODAY)[0];
  if (!row) throw new Error("patient not ranked");
  return row;
}
describe("Hypertension cohort", () => {
  it("includes SNOMED 59621000 and 38341003 diagnoses", () => {
    const r = empty();
    r.patients = [patient("a"), patient("b")];
    r.conditions = [condition("a", "59621000", "x"), condition("b", "38341003", "y")];
    expect(classifyCohort(r, TODAY).members.sort()).toEqual(["a", "b"]);
  });
  it("includes 'hypertension' text but not pulmonary hypertension", () => {
    const r = empty();
    r.patients = [patient("a"), patient("b")];
    r.conditions = [
      condition("a", "1", "Hypertension, benign"),
      condition("b", "2", "Pulmonary hypertension"),
    ];
    expect(classifyCohort(r, TODAY).members).toEqual(["a"]);
  });
  it.each(["lisinopril 10 MG", "Hydrochlorothiazide 25 MG", "amlodipine 5 MG"])(
    "includes an active %s prescription without a diagnosis",
    (text) => {
      const r = empty();
      r.patients = [patient("a")];
      r.requests = [request("a", text)];
      expect(classifyCohort(r, TODAY).members).toEqual(["a"]);
    },
  );
  it("does not include patients on other antihypertensives only, and does not classify them", () => {
    const r = empty();
    r.patients = [patient("a"), patient("b")];
    r.conditions = [htn("b")];
    r.requests = [request("a", "24 HR metoprolol succinate 100 MG")];
    const result = classifyCohort(r, TODAY);
    expect(result.members).toEqual(["b"]);
    expect(result.ranked.map((p) => p.id)).toEqual(["b"]);
    expect(result.measures.cohortSize).toBe(1);
    expect(result.measures.totalPatients).toBe(2);
  });
  it("counts a combination pill in each of its classes", () =>
    expect(
      medClassesOf("amlodipine 5 MG / benazepril 10 MG")
        .map((c) => c.key)
        .sort(),
    ).toEqual(["dhp", "ras"]));
  it("treats ACE inhibitors and ARBs as one RAS class", () =>
    expect(medClassesOf("losartan")[0]?.key).toBe(medClassesOf("lisinopril")[0]?.key));
});
describe("Blood pressure", () => {
  it("uses the lowest systolic and lowest diastolic of the same day", () => {
    const days = representativeBp([
      bp("p", "2026-11-10T08:00:00Z", 150, 80),
      bp("p", "2026-11-10T09:00:00Z", 138, 92),
    ]);
    expect(days).toEqual([{ date: "2026-11-10", systolic: 138, diastolic: 80, readings: 2 }]);
  });
  it("is uncontrolled at systolic 140", () => expect(groupFor(false, b(140, 70))).toBe(2));
  it("is uncontrolled at diastolic 90", () => expect(groupFor(false, b(120, 90))).toBe(2));
  it("is controlled at 139/89", () => expect(groupFor(false, b(139, 89))).toBe(5));
  it("treats a BP older than 12 months as no current BP (group 3)", () => {
    const row = one({ observations: [bp("p", "2025-07-15", 148, 92)] });
    expect(row.group).toBe(3);
    expect(row.reasons[0]).toBe("BP not measured for 16 months · last 148/92 (Jul 2025)");
  });
  it("shows No BP recorded when there is none", () =>
    expect(one({}).reasons[0]).toBe("No BP recorded"));
  it("shows the current BP chip with date and goal", () =>
    expect(one({ observations: [bp("p", "2026-10-14", 152, 94)] }).reasons[0]).toBe(
      "BP 152/94 · 14 Oct 2026 (goal < 140/90)",
    ));
});
function b(systolic: number, diastolic: number) {
  return { date: TODAY, systolic, diastolic, readings: 1 };
}
describe("Adherence (PDC)", () => {
  it("shifts overlapping fills forward instead of double counting", () => {
    const r = pdcOf(
      [
        { date: "2026-01-01", days: 30 },
        { date: "2026-01-15", days: 30 },
      ],
      "2026-03-02",
    );
    expect(r.pdc).toBeCloseTo((60 / 61) * 100, 5);
  });
  it("includes both the first fill date and today in the denominator", () => {
    const r = pdcOf(
      [
        { date: "2026-01-01", days: 30 },
        { date: "2026-03-01", days: 30 },
      ],
      "2026-04-01",
    );
    expect(r.pdc).toBeCloseTo((60 / 91) * 100, 5);
  });
  it("matches the seven-fill Rosemary fixture over the inclusive window", () => {
    const r = pdcOf(
      [
        { date: "2025-12-02", days: 30 },
        { date: "2026-01-24", days: 30 },
        { date: "2026-03-15", days: 30 },
        { date: "2026-05-05", days: 30 },
        { date: "2026-07-01", days: 30 },
        { date: "2026-08-25", days: 30 },
        { date: "2026-10-14", days: 30 },
      ],
      "2026-12-02",
    );
    expect(r.fills).toBe(7);
    expect(r.firstFill).toBe("2025-12-02");
    expect(r.pdc).toBeCloseTo((210 / 366) * 100, 5);
  });
  it("ignores fills older than 365 days", () =>
    expect(pdcOf([{ date: "2025-11-01", days: 30 }], TODAY).fills).toBe(0));
  it("does not create a gap when switching lisinopril to losartan", () => {
    const row = one({
      requests: [request("p", "losartan 50 MG")],
      dispenses: [
        ...fills("p", "lisinopril 10 MG", "2026-01-05", 6),
        ...fills("p", "losartan 50 MG", "2026-07-04", 5),
      ],
      observations: [bp("p", "2026-11-01", 128, 78)],
    });
    expect(row.adherenceGap).toBe(false);
    expect(row.group).toBe(5);
    expect(row.coverage.filter((c) => c.key === "ras")).toHaveLength(1);
  });
  it("marks a single fill as a new start with no gap and no ADH-RAS chip", () => {
    const row = one({
      requests: [request("p", "lisinopril 10 MG")],
      dispenses: [fill("p", "lisinopril 10 MG", "2026-06-01")],
      observations: [bp("p", "2026-11-01", 128, 78)],
    });
    expect(row.reasons).toContain("New start, 1 fill");
    expect(row.reasons.some((r) => r.startsWith("ADH-RAS"))).toBe(false);
    expect(row.adherenceGap).toBe(false);
  });
  it("shows No fill data for an active antihypertensive without dispenses", () => {
    const row = one({
      requests: [request("p", "amlodipine 5 MG")],
      observations: [bp("p", "2026-11-01", 150, 95)],
    });
    expect(row.group).toBe(2);
    expect(row.reasons).toContain("No fill data");
    expect(row.reasons).toContain("Check adherence first");
  });
  it("PDC exactly 80 % is not a gap", () => {
    const r = pdcOf(
      [
        { date: "2026-01-01", days: 40 },
        { date: "2026-02-10", days: 40 },
      ],
      addDays("2026-01-01", 99),
    );
    expect(r.pdc).toBe(80);
  });
});
const gapRas = (id = "p") => ({
  requests: [request(id, "lisinopril 10 MG")],
  dispenses: fills(id, "lisinopril 10 MG", "2026-03-01", 4, 60),
});
describe("Care-gap groups and chips", () => {
  it("group 1: adherence gap and uncontrolled, red ADH-RAS chip, adherence call", () => {
    const row = one({ ...gapRas(), observations: [bp("p", "2026-11-01", 152, 94)] });
    expect(row.group).toBe(1);
    const chip = row.reasons.find((r) => r.startsWith("ADH-RAS"));
    expect(chip).toMatch(/^ADH-RAS: PDC \d+ %$/);
    expect(alertReason(chip ?? "")).toBe(true);
    expect(interventionType(row)).toBe("adherence-call");
  });
  it("group 2: untreated and uncontrolled", () => {
    const row = one({ observations: [bp("p", "2026-11-01", 150, 95)] });
    expect(row.group).toBe(2);
    expect(row.reasons).toContain("Untreated");
    expect(interventionType(row)).toBe("clinical-review");
  });
  it("group 3: no current BP defaults to a BP check", () =>
    expect(interventionType(one({}))).toBe("bp-check"));
  it("group 4: adherence gap with controlled BP", () => {
    const row = one({ ...gapRas(), observations: [bp("p", "2026-11-01", 128, 78)] });
    expect(row.group).toBe(4);
    expect(interventionType(row)).toBe("adherence-call");
  });
  it("group 5: on track, no type preselected, grey chip above 130/80", () => {
    const row = one({ observations: [bp("p", "2026-11-01", 134, 78)] });
    expect(row.group).toBe(5);
    expect(interventionType(row)).toBe("");
    expect(row.reasons).toContain("Above guideline goal (< 130/80)");
    expect(one({ observations: [bp("p", "2026-11-01", 128, 78)] }).reasons).not.toContain(
      "Above guideline goal (< 130/80)",
    );
  });
  it("hides ADH-RAS when the first RAS fill is under 91 days ago", () => {
    const row = one({
      requests: [request("p", "lisinopril 10 MG")],
      dispenses: [fill("p", "lisinopril", "2026-09-10"), fill("p", "lisinopril", "2026-11-01")],
      observations: [bp("p", "2026-11-01", 128, 78)],
    });
    expect(row.reasons.some((r) => r.startsWith("ADH-RAS"))).toBe(false);
  });
  it("leaves sacubitril/valsartan out of the RAS rate", () => {
    const r = empty();
    r.patients = [patient("p")];
    r.requests = [request("p", "sacubitril 49 MG / valsartan 51 MG")];
    r.dispenses = fills("p", "sacubitril / valsartan", "2026-03-01", 9);
    r.observations = [bp("p", "2026-11-01", 128, 78)];
    const result = classifyCohort(r, TODAY);
    expect(result.measures.rasEligible).toBe(0);
    expect(result.ranked[0]?.reasons).toContain("Sacubitril/valsartan — excluded from RAS rate");
  });
});
describe("Ranking and measures", () => {
  it("ranks by systolic above 130, then ASCVD, then lowest PDC, then name", () => {
    const r = empty();
    r.patients = ["A", "B", "C"].map((n) => patient(n));
    r.conditions = [
      htn("A"),
      htn("B"),
      htn("C"),
      condition("C", "414545008", "Ischemic heart disease"),
    ];
    r.observations = [
      bp("A", "2026-11-01", 150, 80),
      bp("B", "2026-11-01", 160, 80),
      bp("C", "2026-11-01", 150, 80),
    ];
    expect(rankCohort(r, TODAY).map((p) => p.id)).toEqual(["B", "C", "A"]);
  });
  it("ranks monitoring-gap patients with an adherence gap first", () => {
    const r = empty();
    r.patients = [patient("A"), patient("B")];
    r.conditions = [htn("A"), htn("B")];
    r.observations = [bp("A", "2025-01-01", 170, 100)];
    const g = gapRas("B");
    r.requests = g.requests;
    r.dispenses = g.dispenses;
    expect(rankCohort(r, TODAY).map((p) => [p.id, p.group])).toEqual([
      ["B", 3],
      ["A", 3],
    ]);
  });
  it("computes RAS adherence, BP control (no BP = not controlled) and group 1 count", () => {
    const r = empty();
    r.patients = ["A", "B", "C"].map((n) => patient(n));
    r.conditions = [htn("A"), htn("B"), htn("C")];
    const g = gapRas("A");
    r.requests = [...g.requests, request("B", "lisinopril")];
    r.dispenses = [...g.dispenses, ...fills("B", "lisinopril", "2026-03-01", 10)];
    r.observations = [bp("A", "2026-11-01", 150, 95), bp("B", "2026-11-01", 125, 75)];
    const m = classifyCohort(r, TODAY).measures;
    expect([m.rasAdherent, m.rasEligible]).toEqual([1, 2]);
    expect([m.bpControlled, m.cohortSize]).toEqual([1, 3]);
    expect(m.both).toBe(1);
  });
  it("labs and social context never change the group", () => {
    const base = one({ observations: [bp("p", "2026-11-01", 128, 78)] });
    const withContext = one({
      observations: [
        bp("p", "2026-11-01", 128, 78),
        {
          resourceType: "Observation",
          status: "final",
          subject: { reference: "Patient/p" },
          code: { coding: [{ code: "18262-6" }] },
          effectiveDateTime: "2026-10-01",
          valueQuantity: { value: 190 },
        },
      ],
      conditions: [condition("p", "1", "Social isolation (finding)")],
    });
    expect(withContext.group).toBe(base.group);
    expect(withContext.reasons).toContain("Barrier: social isolation");
  });
});
describe("Worklist status", () => {
  const aside = (code: string, end?: string): fhir4.Task => ({
    resourceType: "Task",
    status: "on-hold",
    intent: "plan",
    code: { coding: [{ code: "set-aside" }] },
    businessStatus: { coding: [{ code }] },
    for: { reference: "Patient/p" },
    ...(end ? { restriction: { period: { end } } } : {}),
  });
  it("a proposed appointment from today is planned", () =>
    expect(
      one({
        appointments: [
          {
            resourceType: "Appointment",
            status: "proposed",
            requestedPeriod: [{ start: `${TODAY}T00:00:00Z` }],
            participant: [{ actor: { reference: "Patient/p" }, status: "needs-action" }],
          },
        ],
      }).status,
    ).toBe("Planned"));
  it("deferred patients return on the review date", () =>
    expect(one({ tasks: [aside("deferred", TODAY)] }).status).toBe("Unplanned"));
  it("deferred patients stay set aside before the review date", () =>
    expect(one({ tasks: [aside("deferred", "2026-12-15")] }).status).toBe("Set aside"));
  it("excluded patients leave the worklist", () => {
    const r = empty();
    r.patients = [patient("p")];
    r.conditions = [htn("p")];
    r.tasks = [aside("excluded")];
    expect(rankCohort(r, TODAY)).toHaveLength(0);
  });
});
describe("Forms and helpers", () => {
  it("rejects future birth dates", () =>
    expect(
      patientValid(
        {
          resourceType: "Patient",
          name: [{ family: "X" }],
          gender: "male",
          birthDate: "2027-01-01",
        },
        TODAY,
      ),
    ).toBe(false));
  it("rejects invalid genders", () =>
    expect(
      patientValid(
        { resourceType: "Patient", name: [{ family: "X" }], gender: "x" as "male" },
        TODAY,
      ),
    ).toBe(false));
  it("requires an override reason when bypassing patients", () =>
    expect(overrideValid(3, "", "")).toBe(false));
  it("Other requires nonblank free text", () => expect(overrideValid(1, "other", " ")).toBe(false));
  it("does not require an override for the highest-ranked patient", () =>
    expect(overrideValid(0, "", "")).toBe(true));
  it("counts calendar months", () => expect(monthsBefore(TODAY, 12)).toBe("2025-12-01"));
  it("recognises social conditions", () =>
    expect(isSocialCondition(condition("p", "1", "Housing unsatisfactory (finding)"))).toBe(true));
});
