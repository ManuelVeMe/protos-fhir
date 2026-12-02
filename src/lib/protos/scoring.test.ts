import { describe, it, expect } from "vitest";
import {
  pdcOf,
  groupOf,
  patientValid,
  rankCohort,
  monthsBefore,
  isSocialCondition,
  interventionType,
  overrideValid,
  clearlyHighValue,
  worklistRow,
  type CohortResources,
} from "./scoring";
import type * as fhir4 from "fhir/r4";
const fill = (start: string, days: number): fhir4.MedicationDispense => ({
  resourceType: "MedicationDispense",
  status: "completed",
  medicationCodeableConcept: { coding: [{ code: "312961" }] },
  subject: { reference: "Patient/1" },
  whenHandedOver: start,
  daysSupply: { value: days },
});
const resources = (): CohortResources => ({
  patients: [{ resourceType: "Patient", id: "1", name: [{ family: "Smith" }] }],
  observations: [],
  requests: [],
  medications: [],
  dispenses: [],
  appointments: [],
  tasks: [],
  conditions: [],
});
describe("Clinical rules", () => {
  it("never double counts overlapping fill coverage", () =>
    expect(pdcOf([fill("2026-01-01", 60), fill("2026-01-31", 60)], "2026-05-01").pdc).toBe(75));
  it("no fill data is not adherent proof", () => expect(pdcOf([], "2026-05-01").pdc).toBeNull());
  it("uses four clinical priority groups", () => {
    expect(groupOf(true, true, true)).toBe(1);
    expect(groupOf(false, false, true)).toBe(2);
    expect(groupOf(true, false, false)).toBe(3);
    expect(groupOf(false, false, false)).toBe(4);
  });
  it("rejects future birth dates", () =>
    expect(
      patientValid(
        {
          resourceType: "Patient",
          name: [{ family: "Smith" }],
          gender: "female",
          birthDate: "2026-12-01",
        },
        "2026-11-29",
      ),
    ).toBe(false));
  it("rejects invalid genders", () =>
    expect(
      patientValid(
        {
          resourceType: "Patient",
          name: [{ family: "Smith" }],
          gender: "invalid" as fhir4.Patient["gender"],
        },
        "2026-11-29",
      ),
    ).toBe(false));
  it("LDL goal is 55 for ischemic heart disease", () => {
    const r = resources();
    r.conditions = [
      {
        resourceType: "Condition",
        subject: { reference: "Patient/1" },
        code: { coding: [{ code: "414545008" }] },
      },
    ];
    expect(rankCohort(r, "2026-11-29")[0]?.markers.find((m) => m.label === "LDL")?.goal).toBe(55);
  });
  it("LDL goal otherwise is 100", () =>
    expect(
      rankCohort(resources(), "2026-11-29")[0]?.markers.find((m) => m.label === "LDL")?.goal,
    ).toBe(100));
  it("off-target untreated BP puts patient in group 2", () => {
    const r = resources();
    r.observations = [
      {
        resourceType: "Observation",
        status: "final",
        code: { coding: [{ code: "85354-9" }] },
        subject: { reference: "Patient/1" },
        effectiveDateTime: "2026-11-01",
        component: [
          { code: { coding: [{ code: "8480-6" }] }, valueQuantity: { value: 144 } },
          { code: { coding: [{ code: "8462-4" }] }, valueQuantity: { value: 92 } },
        ],
      },
    ];
    expect(rankCohort(r, "2026-11-29")[0]?.group).toBe(2);
  });
  it("80 percent PDC is not non-adherent", () => {
    const r = resources();
    r.requests = [
      {
        resourceType: "MedicationRequest",
        status: "active",
        intent: "order",
        subject: { reference: "Patient/1" },
        medicationCodeableConcept: { coding: [{ code: "312961" }] },
      },
    ];
    r.dispenses = [fill("2026-08-21", 80)];
    expect(rankCohort(r, "2026-11-29")[0]?.group).toBe(4);
  });
});
describe("Worklist status", () => {
  it("a proposed appointment today is planned", () => {
    const r = resources();
    r.appointments = [
      {
        resourceType: "Appointment",
        status: "proposed",
        requestedPeriod: [{ start: "2026-11-29T00:00:00Z" }],
        participant: [{ actor: { reference: "Patient/1" }, status: "needs-action" }],
      },
    ];
    expect(rankCohort(r, "2026-11-29")[0]?.status).toBe("Planned");
  });
  it("deferred patients return on review date", () => {
    const r = resources();
    r.tasks = [
      {
        resourceType: "Task",
        status: "on-hold",
        intent: "plan",
        code: { coding: [{ code: "set-aside" }] },
        businessStatus: { coding: [{ code: "deferred" }] },
        for: { reference: "Patient/1" },
        restriction: { period: { end: "2026-11-29" } },
      },
    ];
    expect(rankCohort(r, "2026-11-29")[0]?.status).toBe("Unplanned");
  });
  it("excluded patients leave the cohort", () => {
    const r = resources();
    r.tasks = [
      {
        resourceType: "Task",
        status: "on-hold",
        intent: "plan",
        code: { coding: [{ code: "set-aside" }] },
        businessStatus: { coding: [{ code: "excluded" }] },
        for: { reference: "Patient/1" },
      },
    ];
    expect(rankCohort(r, "2026-11-29")).toHaveLength(0);
  });
  it("deferred patients remain set aside before review date", () => {
    const r = resources();
    r.tasks = [
      {
        resourceType: "Task",
        status: "on-hold",
        intent: "plan",
        code: { coding: [{ code: "set-aside" }] },
        businessStatus: { coding: [{ code: "deferred" }] },
        for: { reference: "Patient/1" },
        restriction: { period: { end: "2026-12-15" } },
      },
    ];
    expect(rankCohort(r, "2026-11-29")[0]?.status).toBe("Set aside");
  });
});
describe("Marker thresholds", () => {
  it("untreated prediabetes rise of 0.2 points is context only", () => {
    const r = resources();
    r.observations = [
      {
        resourceType: "Observation",
        status: "final",
        code: { coding: [{ code: "4548-4" }] },
        subject: { reference: "Patient/1" },
        effectiveDateTime: "2026-11-01",
        valueQuantity: { value: 6.2 },
      },
      {
        resourceType: "Observation",
        status: "final",
        code: { coding: [{ code: "4548-4" }] },
        subject: { reference: "Patient/1" },
        effectiveDateTime: "2026-08-01",
        valueQuantity: { value: 6 },
      },
    ];
    expect(
      rankCohort(r, "2026-11-29")[0]?.markers.find((m) => m.label === "HbA1c")?.worsening,
    ).toBe(false);
  });
  it("treated off-target LDL without a previous value is not proof of worsening", () => {
    const r = resources();
    r.requests = [
      {
        resourceType: "MedicationRequest",
        status: "active",
        intent: "order",
        subject: { reference: "Patient/1" },
        medicationCodeableConcept: { coding: [{ code: "312961" }] },
      },
    ];
    r.observations = [
      {
        resourceType: "Observation",
        status: "final",
        code: { coding: [{ code: "18262-6" }] },
        subject: { reference: "Patient/1" },
        effectiveDateTime: "2026-11-01",
        valueQuantity: { value: 150 },
      },
    ];
    expect(rankCohort(r, "2026-11-29")[0]?.markers.find((m) => m.label === "LDL")?.worsening).toBe(
      false,
    );
  });
  it("diabetes-range HbA1c is worsening even if improving", () => {
    const r = resources();
    r.observations = [
      {
        resourceType: "Observation",
        status: "final",
        code: { coding: [{ code: "4548-4" }] },
        subject: { reference: "Patient/1" },
        effectiveDateTime: "2026-11-01",
        valueQuantity: { value: 6.5 },
      },
      {
        resourceType: "Observation",
        status: "final",
        code: { coding: [{ code: "4548-4" }] },
        subject: { reference: "Patient/1" },
        effectiveDateTime: "2026-08-01",
        valueQuantity: { value: 7.5 },
      },
    ];
    expect(
      rankCohort(r, "2026-11-29")[0]?.markers.find((m) => m.label === "HbA1c")?.worsening,
    ).toBe(true);
  });
});

const observation = (
  code: string,
  value: number,
  date = "2026-11-01",
  secondary?: number,
): fhir4.Observation => ({
  resourceType: "Observation",
  status: "final",
  subject: { reference: "Patient/1" },
  code: { coding: [{ code }] },
  effectiveDateTime: date,
  ...(code === "85354-9"
    ? {
        component: [
          { code: { coding: [{ code: "8480-6" }] }, valueQuantity: { value } },
          { code: { coding: [{ code: "8462-4" }] }, valueQuantity: { value: secondary ?? 70 } },
        ],
      }
    : { valueQuantity: { value } }),
});
describe("Requested clinical safety rules", () => {
  it("uses the last 15 calendar months including the boundary", () => {
    expect(monthsBefore("2026-12-01", 15)).toBe("2025-09-01");
    const r = resources();
    r.observations = [observation("18262-6", 190, "2025-09-01")];
    expect(rankCohort(r, "2026-12-01")[0]?.markers.find((m) => m.label === "LDL")?.current).toBe(
      true,
    );
    r.observations = [observation("18262-6", 190, "2025-08-31")];
    const marker = rankCohort(r, "2026-12-01")[0]?.markers.find((m) => m.label === "LDL");
    expect(marker?.current).toBe(false);
    expect(marker?.offTarget).toBe(false);
    expect(marker?.worsening).toBe(false);
    expect(marker?.untreated).toBe(false);
  });
  it.each([5.7, 6.2, 6.4])("untreated HbA1c %s cannot cause group 2", (value) => {
    const r = resources();
    r.observations = [observation("4548-4", value)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(4);
  });
  it.each([
    [130, 80],
    [139, 89],
    [120, 89],
  ])("untreated BP %s/%s cannot cause group 2", (value, secondary) => {
    const r = resources();
    r.observations = [observation("85354-9", value, "2026-11-01", secondary)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(4);
  });
  it.each([
    [140, 70],
    [120, 90],
  ])("untreated BP %s/%s is clearly high", (value, secondary) => {
    const r = resources();
    r.observations = [observation("85354-9", value, "2026-11-01", secondary)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(2);
  });
  it("untreated HbA1c 6.5 causes group 2", () => {
    const r = resources();
    r.observations = [observation("4548-4", 6.5)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(2);
  });
  it("LDL without ischemia uses 160, not the goal, for untreated worsening", () => {
    const r = resources();
    r.observations = [observation("18262-6", 159)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(4);
    r.observations = [observation("18262-6", 160)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(2);
  });
  it("ischemic heart disease uses LDL 100 for untreated worsening", () => {
    const r = resources();
    r.conditions = [
      {
        resourceType: "Condition",
        subject: { reference: "Patient/1" },
        code: { coding: [{ code: "414545008" }] },
      },
    ];
    r.observations = [observation("18262-6", 99)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(4);
    r.observations = [observation("18262-6", 100)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(2);
  });
  it.each(["clopidogrel", "prasugrel"])("active %s uses LDL 100", (text) => {
    const r = resources();
    r.requests = [
      {
        resourceType: "MedicationRequest",
        status: "active",
        intent: "order",
        subject: { reference: "Patient/1" },
        medicationCodeableConcept: { text },
      },
    ];
    r.observations = [observation("18262-6", 100)];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(2);
    const request = r.requests[0];
    if (request) request.status = "stopped";
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(4);
  });
  it("overdue LDL linked to non-adherence is group 3, not group 1", () => {
    const r = resources();
    r.requests = [
      {
        resourceType: "MedicationRequest",
        status: "active",
        intent: "order",
        subject: { reference: "Patient/1" },
        medicationCodeableConcept: { coding: [{ code: "312961" }] },
      },
    ];
    r.dispenses = [fill("2026-08-01", 10)];
    r.observations = [observation("18262-6", 193.56, "2023-09-01")];
    const p = rankCohort(r, "2026-12-01")[0];
    expect(p?.group).toBe(3);
    expect(p?.markers.find((m) => m.label === "LDL")?.worsening).toBe(false);
  });
  it("a current worsening LDL linked to non-adherence is group 1", () => {
    const r = resources();
    r.requests = [
      {
        resourceType: "MedicationRequest",
        status: "active",
        intent: "order",
        subject: { reference: "Patient/1" },
        medicationCodeableConcept: { coding: [{ code: "312961" }] },
      },
    ];
    r.dispenses = [fill("2026-08-01", 10)];
    r.observations = [observation("18262-6", 190), observation("18262-6", 180, "2026-08-01")];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(1);
  });
  it("missing values are overdue only", () => {
    const p = rankCohort(resources(), "2026-12-01")[0];
    expect(
      p?.markers.every(
        (m) => !m.current && m.overdue > 0 && !m.offTarget && !m.worsening && !m.untreated,
      ),
    ).toBe(true);
  });
  it.each([
    "Has a criminal record",
    "Received higher education",
    "Unemployed",
    "Housing instability",
    "Limited social contact",
  ])("classifies %s as social context", (text) => {
    expect(
      isSocialCondition({
        resourceType: "Condition",
        subject: { reference: "Patient/1" },
        code: { text },
      }),
    ).toBe(true);
  });
  it("diagnoses remain diagnoses", () =>
    expect(
      isSocialCondition({
        resourceType: "Condition",
        subject: { reference: "Patient/1" },
        code: { text: "Type 2 diabetes" },
      }),
    ).toBe(false));
  it("social barriers never change clinical group", () => {
    const r = resources();
    const group = rankCohort(r, "2026-12-01")[0]?.group;
    r.conditions = [
      {
        resourceType: "Condition",
        subject: { reference: "Patient/1" },
        code: { text: "Social isolation" },
      },
    ];
    expect(rankCohort(r, "2026-12-01")[0]?.group).toBe(group);
  });
  it("requires an override reason when bypassing patients", () =>
    expect(overrideValid(9, "", "")).toBe(false));
  it("Other requires nonblank free text", () => {
    expect(overrideValid(9, "other", " ")).toBe(false);
    expect(overrideValid(9, "other", "Clinical need")).toBe(true);
  });
  it("does not require an override for the highest-ranked patient", () =>
    expect(overrideValid(0, "", "")).toBe(true));
  it("defaults only-overdue patients to lab check", () => {
    const p = rankCohort(resources(), "2026-12-01")[0];
    if (!p) throw new Error("missing");
    expect(interventionType(worklistRow(p))).toBe("lab-check");
  });
  it("defaults untreated high markers to clinical review", () => {
    const r = resources();
    r.observations = [observation("4548-4", 7)];
    const p = rankCohort(r, "2026-12-01")[0];
    if (!p) throw new Error("missing");
    expect(interventionType(worklistRow(p))).toBe("clinical-review");
  });
  it("defaults non-adherence to adherence call", () => {
    const r = resources();
    r.requests = [
      {
        resourceType: "MedicationRequest",
        status: "active",
        intent: "order",
        subject: { reference: "Patient/1" },
        medicationCodeableConcept: { coding: [{ code: "312961" }] },
      },
    ];
    r.dispenses = [fill("2026-08-01", 10)];
    const p = rankCohort(r, "2026-12-01")[0];
    if (!p) throw new Error("missing");
    expect(interventionType(worklistRow(p))).toBe("adherence-call");
  });
});
describe("Overdue windows and group 4 rechecks", () => {
  it("does not mark a value exactly 12 calendar months old as overdue", () => {
    const r = resources();
    r.observations = [observation("85354-9", 105, "2025-12-01", 70)];
    const marker = rankCohort(r, "2026-12-01")[0]?.markers.find((m) => m.code === "85354-9");
    expect(marker?.current).toBe(true);
    expect(marker?.overdue).toBe(0);
    expect(rankCohort(r, "2026-12-01")[0]?.reasons).not.toContain("BP 105/70 on target");
  });
  it("keeps a 13-month value current while showing on-target and overdue chips", () => {
    const r = resources();
    r.observations = [observation("85354-9", 105, "2025-11-01", 70)];
    const patient = rankCohort(r, "2026-12-01")[0];
    const marker = patient?.markers.find((m) => m.code === "85354-9");
    expect(marker?.current).toBe(true);
    expect(marker?.overdue).toBe(13);
    expect(patient?.reasons).toContain("BP 105/70 on target");
    expect(patient?.reasons).toContain("BP overdue (13 months)");
  });
  it("merges an overdue last value and lab order into one chip", () => {
    const r = resources();
    r.requests = [
      {
        resourceType: "MedicationRequest",
        status: "active",
        intent: "order",
        subject: { reference: "Patient/1" },
        medicationCodeableConcept: { coding: [{ code: "312961" }] },
      },
    ];
    r.dispenses = [fill("2026-08-01", 10)];
    r.observations = [observation("18262-6", 193.56, "2023-09-01")];
    const reasons = rankCohort(r, "2026-12-01")[0]?.reasons ?? [];
    expect(reasons).toContain("LDL overdue · last 193.6 (Sep 2023) — order lab");
    expect(reasons).not.toContain("LDL overdue — order lab");
    expect(reasons.filter((reason) => reason.startsWith("LDL overdue"))).toHaveLength(1);
  });
  it("uses HbA1c 6.5 percent as clearly high", () => {
    expect(clearlyHighValue("4548-4", 6.49, undefined, false)).toBe(false);
    expect(clearlyHighValue("4548-4", 6.5, undefined, false)).toBe(true);
  });
  it("uses systolic BP 140 as clearly high", () => {
    expect(clearlyHighValue("85354-9", 139, 70, false)).toBe(false);
    expect(clearlyHighValue("85354-9", 140, 70, false)).toBe(true);
  });
  it("uses diastolic BP 90 as clearly high", () => {
    expect(clearlyHighValue("85354-9", 120, 89, false)).toBe(false);
    expect(clearlyHighValue("85354-9", 120, 90, false)).toBe(true);
  });
  it("uses LDL 160 without ASCVD as clearly high", () => {
    expect(clearlyHighValue("18262-6", 159, undefined, false)).toBe(false);
    expect(clearlyHighValue("18262-6", 160, undefined, false)).toBe(true);
  });
  it("uses LDL 100 with ASCVD as clearly high", () => {
    expect(clearlyHighValue("18262-6", 99, undefined, true)).toBe(false);
    expect(clearlyHighValue("18262-6", 100, undefined, true)).toBe(true);
  });
  it("uses the ASCVD flag for an overdue LDL recheck", () => {
    const r = resources();
    r.conditions = [
      {
        resourceType: "Condition",
        subject: { reference: "Patient/1" },
        code: { coding: [{ code: "414545008" }] },
      },
    ];
    r.observations = [observation("18262-6", 100, "2025-01-01")];
    const patient = rankCohort(r, "2026-12-01")[0];
    expect(patient?.group).toBe(4);
    expect(patient?.reasons).toContain("Last value high — recheck");
  });
  it("ranks a clearly high last overdue value first in group 4 with a recheck chip", () => {
    const r = resources();
    r.patients.push({ resourceType: "Patient", id: "2", name: [{ family: "Adams" }] });
    r.observations = [
      observation("18262-6", 170, "2025-01-01"),
      { ...observation("18262-6", 90, "2020-01-01"), subject: { reference: "Patient/2" } },
    ];
    const ranked = rankCohort(r, "2026-12-01");
    expect(ranked.map((patient) => patient.id)).toEqual(["1", "2"]);
    expect(ranked.every((patient) => patient.group === 4)).toBe(true);
    expect(ranked[0]?.reasons).toContain("Last value high — recheck");
    expect(ranked[1]?.reasons).not.toContain("Last value high — recheck");
  });
});
