import { expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (fn: () => unknown) => fn }),
}));
vi.mock("./fhir.server", () => ({
  allResources: vi.fn(async (path: string) =>
    path.startsWith("Patient?")
      ? [
          {
            resourceType: "Patient",
            id: "privacy",
            name: [{ family: "Privacy" }],
            gender: "female",
            birthDate: "1980-04-12",
            meta: { versionId: "private-version" },
            identifier: ["SS", "DL", "PPN", "MR"].map((code) => ({
              type: { coding: [{ code }] },
              value: `${code}-value`,
            })),
          },
        ]
      : path.startsWith("Condition?")
        ? [
            {
              resourceType: "Condition",
              subject: { reference: "Patient/privacy" },
              code: { coding: [{ code: "59621000" }] },
            },
          ]
        : [],
  ),
}));
import { loadCohort } from "./cohort.functions";
import { allResources } from "./fhir.server";
it("server response exposes only computed worklist fields and MR values", async () => {
  const data = await loadCohort();
  const dispensePath = vi
    .mocked(allResources)
    .mock.calls.map(([path]) => path)
    .find((path) => path.startsWith("MedicationDispense?"));
  expect(dispensePath).toContain("_sort=whenhandedover");
  expect(Object.keys(data.patients[0] ?? {}).sort()).toEqual(
    [
      "id",
      "name",
      "mr",
      "language",
      "gender",
      "birthDate",
      "group",
      "rank",
      "status",
      "reasons",
      "why",
      "bp",
      "context",
      "coverage",
    ].sort(),
  );
  expect(data.patients[0]?.mr).toBe("MR-value");
  expect(data.patients[0]?.gender).toBe("female");
  expect(data.patients[0]?.birthDate).toBe("1980-04-12");
  const raw = JSON.stringify(data);
  for (const value of ["SS-value", "DL-value", "PPN-value", "private-version"])
    expect(raw).not.toContain(value);
});
