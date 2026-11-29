import type * as fhir4 from "fhir/r4";
export async function fhir<T extends fhir4.Resource>(
  path: string,
  method = "GET",
  body?: T,
): Promise<T> {
  const response = await fetch(path.startsWith("/api/fhir/") ? path : `/api/fhir/${path}`, {
    method,
    headers: { "Content-Type": "application/fhir+json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Unable to connect to FHIR.");
  return data as T;
}
export async function pages<T extends fhir4.Resource>(path: string): Promise<T[]> {
  const out: T[] = [];
  let next: string | undefined = path;
  while (next) {
    const bundle: fhir4.Bundle = await fhir<fhir4.Bundle>(next);
    out.push(...(bundle.entry ?? []).flatMap((e) => (e.resource ? [e.resource as T] : [])));
    next = bundle.link?.find((l) => l.relation === "next")?.url;
  }
  return out;
}
export const today = () => new Date().toISOString().slice(0, 10);
export function saveListState(kind: string) {
  sessionStorage.setItem(`protos-${kind}-url`, location.pathname + location.search);
}
