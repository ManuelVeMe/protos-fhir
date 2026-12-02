import { afterEach, describe, expect, it, vi } from "vitest";
import type * as fhir4 from "fhir/r4";
import { allResources } from "./fhir.server";

const patient = (id: string): fhir4.Patient => ({
  resourceType: "Patient",
  id,
  name: [{ family: id }],
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("allResources", () => {
  it("follows every next link and de-duplicates pages by resource type and id", async () => {
    vi.stubEnv("FHIR_BASE_URL", "https://example.test/fhir");
    vi.stubEnv("FHIR_TOKEN", "test-token");
    const first: fhir4.Bundle = {
      resourceType: "Bundle",
      type: "searchset",
      entry: [
        { resource: patient("p1") },
        { resource: patient("p2") },
        { resource: { resourceType: "Medication", id: "p2" } },
      ],
      link: [
        {
          relation: "next",
          url: "https://example.test/fhir/Patient?_count=200&_offset=200&_sort=_id",
        },
      ],
    };
    const second: fhir4.Bundle = {
      resourceType: "Bundle",
      type: "searchset",
      entry: [{ resource: patient("p2") }, { resource: patient("p3") }],
    };
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(first), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(second), { status: 200 }));

    const resources = await allResources("Patient?_count=200&_sort=_id");

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(resources.map((resource) => `${resource.resourceType}/${resource.id}`)).toEqual([
      "Patient/p1",
      "Patient/p2",
      "Medication/p2",
      "Patient/p3",
    ]);
  });
});
