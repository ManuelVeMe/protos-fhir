import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearCohortCache, readCohortCache, writeCohortCache } from "./cohort-cache";
import { cohortQuery } from "./queries";
import { loadCohort } from "./cohort.functions";

vi.mock("./cohort.functions", () => ({ loadCohort: vi.fn() }));
const complete = {
  patients: [],
  appointments: [],
  tasks: [],
  today: "2026-12-01",
  newly: 0,
  excluded: 0,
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
    JSON.stringify({ ...complete, appointments: null }),
    JSON.stringify({ ...complete, tasks: {} }),
    JSON.stringify({ ...complete, patients: [null] }),
    JSON.stringify({ ...complete, patients: [{ id: "partial", name: "Partial patient" }] }),
    JSON.stringify({ ...complete, today: "invalid" }),
  ])("discards incomplete or malformed data and fetches fresh: %s", async (raw) => {
    sessionStorage.setItem("protos-cohort", raw);
    const result = await new QueryClient().fetchQuery(cohortQuery);
    expect(result).toEqual(complete);
    expect(loadCohort).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem("protos-cohort")).toBeNull();
  });
  it("reuses a complete cached cohort", async () => {
    writeCohortCache(complete);
    expect(await new QueryClient().fetchQuery(cohortQuery)).toEqual(complete);
    expect(loadCohort).not.toHaveBeenCalled();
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
