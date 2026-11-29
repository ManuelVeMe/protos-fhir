import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
export const readFhir = createServerFn({ method: "GET" })
  .inputValidator(z.object({ path: z.string().min(1).max(2000) }))
  .handler(async ({ data }) => {
    const { fhirRequest } = await import("./fhir.server");
    return fhirRequest(data.path);
  });
