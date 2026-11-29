import { describe, it, expect } from "vitest";
import { pdcOf, groupOf, patientValid, rankCohort, type CohortResources } from "./scoring";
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
  it("HbA1c rise of 0.2 points is worsening", () => {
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
    ).toBe(true);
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
