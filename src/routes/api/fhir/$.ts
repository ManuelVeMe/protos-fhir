import { createFileRoute } from "@tanstack/react-router";
import type * as fhir4 from "fhir/r4";
import { allowedFhir, forbiddenOutcome, FhirForbidden } from "@/lib/protos/fhir-policy";
async function handle(request: Request) {
  try {
    const { fhirRequest } = await import("@/lib/protos/fhir.server");
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/fhir\//, "") + url.search;
    if (!allowedFhir(path, request.method))
      return Response.json(forbiddenOutcome(), { status: 403 });
    if (request.method !== "GET") {
      const origin = request.headers.get("origin");
      if (!origin || origin !== url.origin)
        return Response.json(forbiddenOutcome(), { status: 403 });
    }
    const body = request.method === "GET" ? undefined : ((await request.json()) as fhir4.Resource);
    const data = await fhirRequest(path, request.method, body);
    return Response.json(data, {
      status: request.method === "POST" ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof FhirForbidden) return Response.json(forbiddenOutcome(), { status: 403 });
    return Response.json(
      { error: error instanceof Error ? error.message : "FHIR request failed." },
      { status: 502 },
    );
  }
}
export const Route = createFileRoute("/api/fhir/$")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
      PUT: ({ request }) => handle(request),
      DELETE: ({ request }) => handle(request),
      PATCH: ({ request }) => handle(request),
      OPTIONS: ({ request }) => handle(request),
      HEAD: ({ request }) => handle(request),
    },
  },
});
