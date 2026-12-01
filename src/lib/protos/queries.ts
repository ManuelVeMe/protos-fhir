import { queryOptions } from "@tanstack/react-query";
import { loadCohort } from "./cohort.functions";
import { readCohortCache, writeCohortCache } from "./cohort-cache";
export const cohortQuery = queryOptions({
  queryKey: ["cohort"],
  queryFn: async () => {
    if (typeof window !== "undefined") {
      const cached = readCohortCache();
      if (cached) return cached;
    }
    const data = await loadCohort();
    if (typeof window !== "undefined") writeCohortCache(data);
    return data;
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
