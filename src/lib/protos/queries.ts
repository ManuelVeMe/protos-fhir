import { queryOptions } from "@tanstack/react-query";
import { loadCohort } from "./cohort.functions";
export const cohortQuery = queryOptions({
  queryKey: ["cohort"],
  queryFn: async () => {
    if (typeof window !== "undefined") {
      try {
        const cached = sessionStorage.getItem("protos-cohort");
        if (cached) return JSON.parse(cached) as Awaited<ReturnType<typeof loadCohort>>;
      } catch {
        sessionStorage.removeItem("protos-cohort");
      }
    }
    return loadCohort();
  },
  staleTime: Infinity,
  retry: false,
});
export const pageHead = (title: string, description: string) => ({
  meta: [
    { title: `${title} | Protos` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} | Protos` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ],
});
