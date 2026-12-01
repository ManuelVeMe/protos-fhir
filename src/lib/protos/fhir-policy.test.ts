import { describe, expect, it, vi } from "vitest";
import { allowedFhir, FhirForbidden } from "./fhir-policy";
import { fhirRequest } from "./fhir.server";
describe("FHIR method and path allowlist", () => {
  it.each([
    "metadata",
    "Patient",
    "Observation",
    "Condition",
    "MedicationRequest",
    "Medication",
    "MedicationDispense",
    "Appointment",
    "Task",
  ])("allows GET %s", (path) => expect(allowedFhir(path, "GET")).toBe(true));
  it.each([
    "Patient",
    "Observation",
    "Condition",
    "MedicationRequest",
    "Medication",
    "MedicationDispense",
    "Appointment",
    "Task",
  ])("allows resource read %s/id", (path) => expect(allowedFhir(`${path}/id`, "GET")).toBe(true));
  it.each(["Patient", "Appointment", "Task"])("allows POST %s", (path) =>
    expect(allowedFhir(path, "POST")).toBe(true),
  );
  it("allows PUT only for Patient/id", () => {
    expect(allowedFhir("Patient/id", "PUT")).toBe(true);
    expect(allowedFhir("Patient", "PUT")).toBe(false);
    expect(allowedFhir("Appointment/id", "PUT")).toBe(false);
    expect(allowedFhir("Task/id", "PUT")).toBe(false);
  });
  it.each(["DELETE", "PATCH", "OPTIONS", "HEAD", "TRACE"])("rejects %s", (method) =>
    expect(allowedFhir("Patient/id", method)).toBe(false),
  );
  it.each([
    "Organization",
    "Patient/../Organization",
    "Patient/%2e%2e/Organization",
    "https://example.org/Patient",
    "//example.org/Patient",
    "Patient?_format=xml",
    "Patient?_format=json&_format=xml",
    "Patient/id/history",
    "Patient/$everything",
  ])("rejects GET %s", (path) => expect(allowedFhir(path, "GET")).toBe(false));
  it("preserves JSON searches and medication includes", () =>
    expect(
      allowedFhir("MedicationRequest?_include=MedicationRequest:medication&_format=json", "GET"),
    ).toBe(true));
  it("rejects forbidden server-reader requests before contacting FHIR", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch");
    await expect(fhirRequest("Organization")).rejects.toBeInstanceOf(FhirForbidden);
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockRestore();
  });
});
