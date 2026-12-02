import type * as fhir4 from "fhir/r4";
import { patientValid } from "./scoring";
import { allowedFhir, FhirForbidden } from "./fhir-policy";
export async function fhirRequest(
  path: string,
  method = "GET",
  resource?: fhir4.Resource,
): Promise<fhir4.Resource> {
  if (!allowedFhir(path, method)) throw new FhirForbidden();
  const base = process.env["FHIR_BASE_URL"];
  const token = process.env["FHIR_TOKEN"];
  if (!base || !token) throw new Error("FHIR connection is not configured.");
  const secure = new URL(base);
  secure.protocol = "https:";
  if (
    method !== "GET" &&
    (!resource ||
      !["Patient", "Appointment", "Task"].includes(resource.resourceType) ||
      !["POST", "PUT"].includes(method) ||
      path.split("?")[0]?.split("/")[0] !== resource.resourceType)
  )
    throw new Error("Only single-resource writes are supported.");
  if (
    resource?.resourceType === "Patient" &&
    !patientValid(resource as fhir4.Patient, new Date().toISOString().slice(0, 10))
  )
    throw new Error(
      "Enter a family name, a valid gender, and a birth date that is not in the future.",
    );
  if (
    method === "PUT" &&
    resource &&
    path.split("?")[0] !== `${resource.resourceType}/${resource.id}`
  )
    throw new Error("Resource ID must match the URL.");
  const url = `${secure.toString().replace(/\/$/, "")}/${path}`;
  const run = (contentType: string) =>
    fetch(url, {
      method,
      redirect: "manual",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/fhir+json",
        "Content-Type": contentType,
      },
      ...(resource ? { body: JSON.stringify(resource) } : {}),
      signal: AbortSignal.timeout(20000),
    });
  let response = await run("application/fhir+json");
  if (resource && [400, 415].includes(response.status)) response = await run("application/json");
  if (!response.ok)
    throw new Error(`FHIR server could not complete this request (${response.status}).`);
  const data = (await response.json()) as fhir4.Resource;
  if (data.resourceType === "Bundle") {
    const bundle = data as fhir4.Bundle;
    bundle.entry = bundle.entry?.map((e) => ({
      ...e,
      ...(e.resource ? { fullUrl: `/api/fhir/${e.resource.resourceType}/${e.resource.id}` } : {}),
    }));
    bundle.link = bundle.link?.map((l) => {
      const next = new URL(l.url, url);
      const basePath = secure.pathname.replace(/\/$/, "");
      const suffix = next.pathname.startsWith(basePath)
        ? next.pathname.slice(basePath.length).replace(/^\//, "")
        : next.pathname.split("/fhir/")[1];
      if (!suffix) throw new Error("Invalid pagination URL.");
      return { ...l, url: `/api/fhir/${suffix}${next.search}` };
    });
  }
  return data;
}
export async function allResources<T extends fhir4.Resource>(path: string): Promise<T[]> {
  const result: T[] = [];
  let next: string | undefined = path;
  const visited = new Set<string>();
  while (next) {
    if (visited.has(next)) throw new Error("FHIR pagination cycle detected.");
    visited.add(next);
    const bundle = (await fhirRequest(next)) as fhir4.Bundle;
    result.push(...(bundle.entry ?? []).flatMap((e) => (e.resource ? [e.resource as T] : [])));
    next = bundle.link?.find((l) => l.relation === "next")?.url.replace("/api/fhir/", "");
  }
  const seen = new Set<string>();
  return result.filter((resource) => {
    if (!resource.id) return true;
    const key = `${resource.resourceType}/${resource.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
