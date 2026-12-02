import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearCohortCache, readCohortCache, writeCohortCache } from "./cohort-cache";
import { cohortQuery } from "./queries";
import { rankCohort, worklistRow, type CohortResources } from "./scoring";
import { loadCohort } from "./cohort.functions";

vi.mock("./cohort.functions", () => ({ loadCohort: vi.fn() }));
const complete = {
  patients: [],
  planned: 0,
  deferred: 0,
  returned: 0,
  weekly: [0, 0, 0, 0, 0, 0],
  today: "2026-12-01",
  newly: 0,
  excluded: 0,
  members: [],
  measures: {
    cohortSize: 0,
    totalPatients: 0,
    rasEligible: 0,
    rasAdherent: 0,
    bpControlled: 0,
    both: 0,
  },
};
beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.mocked(loadCohort).mockReset();
  vi.mocked(loadCohort).mockResolvedValue(complete);
});
describe("Cohort cache recovery", () => {
  it.each([
    '{"patients":[]}',
    "{bad json",
    "null",
    JSON.stringify({ ...complete, weekly: null }),
    JSON.stringify({ ...complete, planned: {} }),
    JSON.stringify({ ...complete, patients: [null] }),
    JSON.stringify({ ...complete, patients: [{ id: "partial", name: "Partial patient" }] }),
    JSON.stringify({ ...complete, today: "invalid" }),
  ])("discards incomplete or malformed data and fetches fresh: %s", async (raw) => {
    sessionStorage.setItem("protos-cohort", raw);
    const result = await new QueryClient().fetchQuery(cohortQuery);
    expect(result).toEqual(complete);
    expect(loadCohort).toHaveBeenCalledOnce();
    expect(readCohortCache()).toEqual(complete);
  });
  it("reuses a complete cached cohort", async () => {
    writeCohortCache(complete);
    expect(await new QueryClient().fetchQuery(cohortQuery)).toEqual(complete);
    expect(loadCohort).not.toHaveBeenCalled();
  });
  it("repopulates the cache after refreshing an unchanged cohort", async () => {
    const client = new QueryClient();
    await client.fetchQuery(cohortQuery);
    clearCohortCache();
    await client.invalidateQueries({ queryKey: cohortQuery.queryKey });
    await client.fetchQuery(cohortQuery);
    expect(readCohortCache()).toEqual(complete);
    expect(loadCohort).toHaveBeenCalledTimes(2);
  });
  it("fetches fresh when browser storage is unavailable", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(await new QueryClient().fetchQuery(cohortQuery)).toEqual(complete);
    expect(loadCohort).toHaveBeenCalledOnce();
  });
  it("can clear a valid but outdated cache before retrying", async () => {
    writeCohortCache({ ...complete, newly: 3 });
    clearCohortCache();
    expect(readCohortCache()).toBeUndefined();
    expect(await new QueryClient().fetchQuery(cohortQuery)).toEqual(complete);
  });
  it("does not fail when writing optional browser cache is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => writeCohortCache(complete)).not.toThrow();
  });
});

it("cache strips raw Patient data, workflow resources, and non-MR identifiers", () => {
  const r: CohortResources = {
    patients: [
      {
        resourceType: "Patient",
        id: "1",
        name: [{ family: "Privacy" }],
        gender: "female",
        birthDate: "1980-04-12",
        meta: { versionId: "secret" },
        identifier: ["SS", "DL", "PPN", "MR"].map((code) => ({
          type: { coding: [{ code }] },
          value: `${code}-value`,
        })),
      },
    ],
    observations: [],
    requests: [],
    medications: [],
    dispenses: [],
    appointments: [],
    tasks: [],
    conditions: [
      {
        resourceType: "Condition",
        subject: { reference: "Patient/1" },
        code: { coding: [{ code: "59621000" }] },
      },
    ],
  };
  const ranked = rankCohort(r, "2026-12-01");
  const row = ranked[0];
  if (!row) throw new Error("Missing test patient");
  writeCohortCache({
    ...complete,
    patients: [{ ...worklistRow(row), patient: row.patient } as ReturnType<typeof worklistRow>],
  });
  const raw = sessionStorage.getItem("protos-cohort") ?? "";
  expect(raw).not.toContain("SS-value");
  expect(raw).not.toContain("DL-value");
  expect(raw).not.toContain("PPN-value");
  expect(raw).not.toContain("versionId");
  expect(readCohortCache()?.patients[0]?.mr).toBe("MR-value");
  expect(readCohortCache()?.patients[0]?.gender).toBe("female");
  expect(readCohortCache()?.patients[0]?.birthDate).toBe("1980-04-12");
  expect(Object.keys(readCohortCache()?.patients[0] ?? {}).sort()).toEqual(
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
});
