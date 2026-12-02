import { describe, expect, it } from "vitest";
import { newMrIdentifier, MR_SYSTEM } from "./client";
import { mrOf } from "./scoring";
describe("newMrIdentifier", () => {
  it("creates an MR-typed identifier with MR- plus 8 digits in the Protos system", () => {
    const id = newMrIdentifier();
    expect(id.system).toBe(MR_SYSTEM);
    expect(id.type?.coding?.[0]?.code).toBe("MR");
    expect(id.value).toMatch(/^MR-\d{8}$/);
    expect(mrOf({ resourceType: "Patient", identifier: [id] })).toBe(id.value);
  });
  it("uses the random source for the digits", () => {
    expect(newMrIdentifier(() => 0.99).value).toBe("MR-99999999");
  });
});
