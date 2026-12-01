import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { setResponseStatus } from "@tanstack/react-start/server";
import { allowedFhir, forbiddenOutcome } from "./fhir-policy";
export const readFhir = createServerFn({ method: "GET" })
  .inputValidator(z.object({ path: z.string().min(1).max(2000) }))
  .handler(async ({ data }) => {
    if (!allowedFhir(data.path, "GET")) {
      setResponseStatus(403);
      return forbiddenOutcome();
    }
    const { fhirRequest } = await import("./fhir.server");
    return fhirRequest(data.path);
  });
