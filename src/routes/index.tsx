import { createFileRoute, redirect } from "@tanstack/react-router";
import { pageHead } from "@/lib/protos/queries";
export const Route = createFileRoute("/")({
  head: () => pageHead("Clinical prioritization", "Prioritize patient support by clinical need."),
  beforeLoad: () => {
    throw redirect({
      to: "/worklist",
      search: { tab: "Unplanned", groups: "1,2,3,4,5", q: "", page: 1 },
    });
  },
});
