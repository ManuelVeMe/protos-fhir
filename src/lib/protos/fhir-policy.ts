const reads = new Set([
  "Patient",
  "Observation",
  "Condition",
  "MedicationRequest",
  "Medication",
  "MedicationDispense",
  "Appointment",
  "Task",
]);
export function allowedFhir(path: string, method: string) {
  try {
    const decoded = decodeURIComponent(path);
    if (decoded.includes("..") || decoded.startsWith("/") || decoded.includes("\\")) return false;
    const [pathname] = decoded.split("?");
    if (pathname?.includes(":")) return false;
    const query = new URLSearchParams(path.split("?").slice(1).join("?"));
    if (query.getAll("_format").some((format) => format !== "json")) return false;
    if (method === "GET" && pathname === "metadata") return true;
    const match = /^(\w+)(?:\/([A-Za-z0-9.-]+))?$/.exec(pathname ?? "");
    const type = match?.[1];
    const id = match?.[2];
    if (!type) return false;
    if (method === "GET") return reads.has(type);
    if (method === "POST") return !id && ["Patient", "Appointment", "Task"].includes(type);
    if (method === "PUT") return type === "Patient" && !!id;
    return false;
  } catch {
    return false;
  }
}
export class FhirForbidden extends Error {
  readonly status = 403;
  constructor() {
    super("Unsupported FHIR request.");
  }
}
export const forbiddenOutcome = () => ({
  resourceType: "OperationOutcome" as const,
  issue: [
    {
      severity: "error" as const,
      code: "forbidden" as const,
      diagnostics: "Unsupported FHIR request.",
    },
  ],
});
