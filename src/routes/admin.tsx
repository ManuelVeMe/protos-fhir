import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type * as fhir4 from "fhir/r4";
import {
  Plus,
  Search,
  ArrowDownWideNarrow,
  Pencil,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RecordNumber } from "@/components/protos/record-number";
import { Shell } from "@/components/protos/shell";
import { PatientForm } from "@/components/protos/patient-form";
import { readFhir } from "@/lib/protos/read.functions";
import { cohortQuery, pageHead } from "@/lib/protos/queries";
import { fhir, saveListState } from "@/lib/protos/client";
import { nameOf, mrOf, NOT_IN_COHORT } from "@/lib/protos/scoring";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
type AdminSearch = { name: string; _offset: number };
const adminOptions = (s: AdminSearch) =>
  queryOptions({
    queryKey: ["admin", s.name, s._offset],
    queryFn: async () =>
      (await readFhir({
        data: {
          path: `Patient?_count=20&_sort=-_lastUpdated&_total=accurate&_elements=name,gender,birthDate,identifier&_offset=${s._offset}${s.name.length >= 2 ? `&name=${encodeURIComponent(s.name)}` : ""}`,
        },
      })) as fhir4.Bundle,
    staleTime: 60000,
  });
export const Route = createFileRoute("/admin")({
  head: () =>
    pageHead(
      "Patient directory",
      "Manage official patient demographics and open clinical records.",
    ),
  validateSearch: (s: Record<string, unknown>): AdminSearch => ({
    name: typeof s["name"] === "string" ? s["name"] : "",
    _offset: Math.max(0, Number(s["_offset"]) || 0),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(adminOptions(deps)),
  pendingComponent: () => (
    <Shell active="admin">
      <div className="loading-state">
        <LoaderCircle />
        Loading patients…
      </div>
    </Shell>
  ),
  component: Admin,
});
function Admin() {
  const search = Route.useSearch();
  const nav = useNavigate({ from: "/admin" });
  const qc = useQueryClient();
  const { data } = useSuspenseQuery(adminOptions(search));
  const cohort = useQuery(cohortQuery);
  const [term, setTerm] = useState(search.name);
  const [form, setForm] = useState<"create" | fhir4.Patient>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    saveListState("admin");
  }, [search]);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (term !== search.name && (term.length >= 2 || !term))
        void nav({ search: { name: term, _offset: 0 }, replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [term, search, nav]);
  const patients = (data.entry ?? []).flatMap((e) =>
    e.resource?.resourceType === "Patient" ? [e.resource as fhir4.Patient] : [],
  );
  const next = data.link?.find((l) => l.relation === "next");
  async function edit(p: fhir4.Patient) {
    setBusy(p.id ?? "");
    setError("");
    try {
      setForm(await fhir<fhir4.Patient>(`Patient/${p.id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open patient.");
    } finally {
      setBusy("");
    }
  }
  function saved(p: fhir4.Patient) {
    const updated = {
      ...data,
      total: (data.total ?? 0) + (form === "create" ? 1 : 0),
      entry:
        form === "create"
          ? [{ resource: p }, ...(data.entry ?? [])].slice(0, 20)
          : (data.entry ?? []).map((e) => (e.resource?.id === p.id ? { ...e, resource: p } : e)),
    };
    qc.setQueryData(adminOptions({ ...search, _offset: 0 }).queryKey, updated);
    if (form === "create") void nav({ search: { ...search, _offset: 0 } });
    else qc.setQueryData(adminOptions(search).queryKey, updated);
    setNotice("Patient saved to FHIR.");
  }
  return (
    <Shell active="admin">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="eyebrow mb-2">PATIENT RECORDS</div>
          <h1 className="page-title">Patient directory</h1>
          <p className="page-subtitle">Administrative details and clinical records.</p>
        </div>
        <Button onClick={() => setForm("create")}>
          <Plus />
          Create patient
        </Button>
      </div>
      <div className="mt-8 mb-5 flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          {data.total ?? patients.length} registered patients
        </span>
      </div>
      {notice && (
        <p role="status" className="mb-4 text-xs text-primary">
          {notice}
        </p>
      )}
      {error && <p className="error-note mb-4">{error}</p>}
      <section className="worklist-section">
        <div className="table-toolbar">
          <div className="search-field">
            <Search />
            <Input
              aria-label="Search patient directory"
              placeholder="Search patient names…"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          {term.length === 1 && (
            <span className="text-[10px] text-muted-foreground">Enter at least 2 characters</span>
          )}
        </div>
        <div className="sort-caption">
          <ArrowDownWideNarrow size={12} />
          Sorted by: last updated (newest first)
        </div>
        <div className="table-scroll">
          <table className="patient-table">
            <colgroup>
              <col className="w-[27%]" />
              <col className="w-[11%]" />
              <col className="w-[14%]" />
              <col className="w-[24%]" />
              <col className="w-[17%]" />
              <col className="w-[7%]" />
            </colgroup>
            <thead>
              <tr>
                <th>Official name</th>
                <th>Gender</th>
                <th>Date of birth</th>
                <th>Record number</th>
                <th>Worklist</th>
                <th aria-label="Edit" />
              </tr>
            </thead>
            <tbody>
              {patients.map((p) => {
                const matched = p.name?.find(
                  (n) =>
                    n.use !== "official" &&
                    [...(n.given ?? []), n.family ?? ""].some((x) =>
                      x.toLowerCase().startsWith(search.name.toLowerCase()),
                    ),
                );
                const official = p.name?.find((n) => n.use === "official");
                const officialMatches =
                  official &&
                  [...(official.given ?? []), official.family ?? ""].some((x) =>
                    x.toLowerCase().startsWith(search.name.toLowerCase()),
                  );
                return (
                  <tr
                    key={p.id}
                    onClick={() => {
                      saveListState("admin");
                      void nav({
                        to: "/patient/$id",
                        params: { id: p.id ?? "" },
                        search: { from: "admin" },
                      });
                    }}
                  >
                    <td>
                      <div className="patient-name">{nameOf(p)}</div>
                      {search.name && matched && !officialMatches && (
                        <div className="mt-1 text-[10px] text-muted-foreground">
                          Matched: {[...(matched.given ?? []), matched.family].join(" ")} (
                          {matched.use})
                        </div>
                      )}
                    </td>
                    <td className="capitalize">{p.gender ?? "unknown"}</td>
                    <td>{p.birthDate ?? "—"}</td>
                    <td>
                      <RecordNumber value={mrOf(p)} />
                    </td>
                    <td>
                      {!cohort.data ? (
                        <span className="text-[10px] text-muted-foreground">
                          {cohort.isError ? "Unavailable" : "Checking…"}
                        </span>
                      ) : cohort.data.members.includes(p.id ?? "") ? (
                        <span className="group-chip group-5">In worklist</span>
                      ) : (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                className="group-chip bg-muted text-muted-foreground"
                                tabIndex={0}
                                title={NOT_IN_COHORT}
                              >
                                Not in worklist
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{NOT_IN_COHORT}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy === p.id}
                        aria-label={`Edit ${nameOf(p)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void edit(p);
                        }}
                      >
                        {busy === p.id ? <LoaderCircle className="animate-spin" /> : <Pencil />}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!patients.length && <div className="empty-state">No matching patients.</div>}
        <div className="table-footer">
          <span>
            {patients.length
              ? `${search._offset + 1}–${search._offset + patients.length} of ${data.total ?? patients.length} patients`
              : "0 patients"}
          </span>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={!search._offset}
              onClick={() =>
                nav({ search: { ...search, _offset: Math.max(0, search._offset - 20) } })
              }
            >
              <ChevronLeft />
            </Button>
            <span>Page {Math.floor(search._offset / 20) + 1}</span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={!next}
              onClick={() => {
                if (next) {
                  const u = new URL(next.url, location.origin);
                  void nav({
                    search: {
                      ...search,
                      _offset: Number(u.searchParams.get("_offset")) || search._offset + 20,
                    },
                  });
                }
              }}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </section>
      {form && (
        <PatientForm
          {...(form !== "create" ? { patient: form } : {})}
          onClose={() => setForm(undefined)}
          onSaved={saved}
        />
      )}
    </Shell>
  );
}
