import {
  createFileRoute,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  ArrowDownWideNarrow,
  CalendarPlus,
  MoreHorizontal,
  ChevronRight,
  ChevronLeft,
  ArrowUpRight,
  Clock3,
  Check,
  Activity,
  Users,
  RotateCcw,
  Ban,
  CalendarCheck,
  LoaderCircle,
  Info,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RecordNumber } from "@/components/protos/record-number";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Shell } from "@/components/protos/shell";
import { Intervention } from "@/components/protos/intervention";
import { cohortQuery, pageHead } from "@/lib/protos/queries";
import { clearCohortCache, writeCohortCache } from "@/lib/protos/cohort-cache";
import { saveListState } from "@/lib/protos/client";
import {
  alertReason,
  contextReason,
  COHORT_RULE,
  groupNames,
  type Group,
  type WorklistPatient,
} from "@/lib/protos/scoring";
import type * as fhir4 from "fhir/r4";
const statuses = ["Unplanned", "Planned", "Set aside", "All"] as const;
type WorkSearch = { tab: string; groups: string; q: string; page: number };
export const Route = createFileRoute("/worklist")({
  head: () =>
    pageHead(
      "Priority worklist",
      "Hypertension care-gap worklist ranked by clinical need: adherence, therapy and monitoring gaps.",
    ),
  validateSearch: (s: Record<string, unknown>): WorkSearch => ({
    tab: statuses.includes(s["tab"] as (typeof statuses)[number]) ? String(s["tab"]) : "Unplanned",
    groups: typeof s["groups"] === "string" ? s["groups"] : "1,2,3,4,5",
    q: typeof s["q"] === "string" ? s["q"] : "",
    page: Math.max(1, Number(s["page"]) || 1),
  }),
  // The cohort comes from the browser's session cache, which the server cannot see; rendering
  // it only on the client keeps server and client markup identical (no hydration mismatch).
  ssr: false,
  loader: ({ context }) => context.queryClient.ensureQueryData(cohortQuery),
  pendingComponent: () => (
    <Shell>
      <div className="loading-state">
        <LoaderCircle />
        Loading clinical priorities…
      </div>
    </Shell>
  ),
  errorComponent: WorklistError,
  component: Worklist,
});
function WorklistError({ error, reset }: ErrorComponentProps) {
  const qc = useQueryClient();
  const router = useRouter();
  return (
    <Shell>
      <h1 className="page-title">Priority worklist</h1>
      <div className="empty-state">
        <Activity className="mx-auto mb-3 text-primary" />
        <p>{error instanceof Error ? error.message : "Unable to load the cohort."}</p>
        <Button
          className="mt-5"
          onClick={async () => {
            clearCohortCache();
            qc.removeQueries({ queryKey: cohortQuery.queryKey });
            await router.invalidate();
            reset();
          }}
        >
          <RefreshCw />
          Try again
        </Button>
      </div>
    </Shell>
  );
}
function Worklist() {
  const { data } = useSuspenseQuery(cohortQuery);
  const qc = useQueryClient();
  const nav = useNavigate({ from: "/worklist" });
  const search = Route.useSearch();
  const [query, setQuery] = useState(search.q);
  const [action, setAction] = useState<{ patient: WorklistPatient; kind: "plan" | "aside" }>();
  const [menu, setMenu] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    writeCohortCache(data);
    saveListState("worklist");
  }, [data, search]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (query !== search.q) void nav({ search: { ...search, q: query, page: 1 }, replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [query, search, nav]);
  const groups = search.groups.split(",").map(Number);
  const allGroups: Group[] = [1, 2, 3, 4, 5];
  const m = data.measures;
  const pct = (num: number, den: number) => (den ? `${Math.round((num / den) * 100)} %` : "—");
  const filtered = useMemo(
    () =>
      data.patients.filter(
        (p) =>
          (search.tab === "All" || p.status === search.tab) &&
          groups.includes(p.group) &&
          p.name.toLowerCase().includes(search.q.toLowerCase()),
      ),
    [data, search],
  );
  const visible = filtered.slice((search.page - 1) * 20, search.page * 20);
  const unplanned = data.patients.filter((p) => p.status === "Unplanned");
  const metrics = [
    {
      label: "Interventions planned",
      value: data.planned,
      icon: CalendarCheck,
      note: "created in the last 7 days",
      color: "text-primary",
    },
    {
      label: "New in groups 1–3",
      value: data.newly,
      icon: Users,
      note: "in the last 7 days",
      color: "text-group-one",
    },
    {
      label: "Deferred",
      value: data.deferred,
      icon: Clock3,
      note: "in the last 7 days",
      color: "text-group-two",
    },
    {
      label: "Returned to worklist",
      value: data.returned,
      icon: RotateCcw,
      note: "from deferral",
      color: "text-group-three",
    },
    {
      label: "Excluded",
      value: data.excluded,
      icon: Ban,
      note: "in the last 7 days",
      color: "text-muted-foreground",
    },
  ];
  const plannedWeek = data.planned;
  const urgent = unplanned.filter((p) => p.group <= 2).length;
  const clearanceWeeks = plannedWeek ? Math.ceil(urgent / plannedWeek) : 0;
  function updateSaved(appointment?: fhir4.Appointment, task?: fhir4.Task) {
    if (!action) return;
    const id = action.patient.id;
    qc.setQueryData(cohortQuery.queryKey, {
      ...data,
      planned: data.planned + (appointment ? 1 : 0),
      deferred: data.deferred + (task?.businessStatus?.coding?.[0]?.code === "deferred" ? 1 : 0),
      patients: data.patients
        .map((p) =>
          p.id === id
            ? {
                ...p,
                status:
                  action.kind === "plan"
                    ? ("Planned" as const)
                    : task?.businessStatus?.coding?.[0]?.code === "excluded"
                      ? ("Excluded" as const)
                      : p.group <= 2
                        ? ("Unplanned" as const)
                        : ("Set aside" as const),
              }
            : p,
        )
        .filter((p) => p.status !== "Excluded"),
      excluded: data.excluded + (task?.businessStatus?.coding?.[0]?.code === "excluded" ? 1 : 0),
    });
    setNotice(
      action.kind === "plan" ? "Intervention saved to FHIR." : "Set-aside decision saved to FHIR.",
    );
  }
  return (
    <Shell>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="eyebrow mb-2">PATIENT PRIORITIZATION</div>
          <h1 className="page-title">Priority worklist</h1>
          <p className="page-subtitle">The right support, for the patients who need it most.</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={refreshing}
          onClick={async () => {
            setRefreshing(true);
            try {
              clearCohortCache();
              await qc.invalidateQueries({ queryKey: cohortQuery.queryKey });
            } finally {
              setRefreshing(false);
            }
          }}
        >
          <RefreshCw className={refreshing ? "animate-spin" : ""} />
          Refresh cohort
        </Button>
      </div>
      <div className="mt-6 flex items-center gap-2 text-[10px] text-muted-foreground">
        <span className="status-dot" />
        <span>{data.patients.length} patients in cohort</span>
        <span className="mx-1">·</span>
        <span>Last 7 days</span>
        <span className="ml-auto date-label">
          {new Date(data.today + "T12:00:00Z").toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </span>
      </div>
      <section className="measure-tracker" aria-label="Measure tracker">
        <div className="measure-card">
          <div className="text-[11px] text-muted-foreground">RAS adherence</div>
          <div className="measure-value">RAS adherence: {pct(m.rasAdherent, m.rasEligible)}</div>
          <p className="metric-note">
            {m.rasAdherent} of {m.rasEligible} patients with PDC ≥ 80 %
          </p>
        </div>
        <div className="measure-card">
          <div className="text-[11px] text-muted-foreground">Blood pressure control</div>
          <div className="measure-value">
            BP controlled &lt; 140/90: {pct(m.bpControlled, m.cohortSize)}
          </div>
          <p className="metric-note">
            {m.bpControlled} of {m.cohortSize} cohort patients (no BP counts as not controlled)
          </p>
        </div>
        <div className="measure-card">
          <div className="text-[11px] text-muted-foreground">Group 1</div>
          <div className="measure-value">Can move both measures: {m.both}</div>
          <p className="metric-note">Adherence gap + uncontrolled</p>
        </div>
        <p className="measure-note">
          Indicative rates for this cohort, rolling 12 months — not official HEDIS / Part D results.
          The ranking uses clinical need only; these measures never change the order.
        </p>
      </section>
      <section className="metrics">
        {metrics.map((m) => (
          <div className="metric" key={m.label}>
            <div className="text-[11px] text-muted-foreground">{m.label}</div>
            <div className="metric-value">
              {m.value ?? "—"}
              <m.icon size={17} className={m.color} />
            </div>
            <p className="metric-note">{m.note}</p>
          </div>
        ))}
      </section>
      <section className="overview">
        <div>
          <h2 className="flex justify-between">
            Unplanned patients by priority
            <span className="text-[11px] font-normal text-muted-foreground">
              {unplanned.length} patients
            </span>
          </h2>
          <div className="cohort-bar">
            {allGroups.map((g) => (
              <div
                key={g}
                className={`group-${g} flex items-center justify-center`}
                style={{
                  width: `${unplanned.length ? (unplanned.filter((p) => p.group === g).length / unplanned.length) * 100 : 20}%`,
                  background: `var(--group-${["", "one", "two", "three", "four", "five"][g]})`,
                }}
              />
            ))}
          </div>
          <div className="group-legend">
            {allGroups.map((g) => (
              <div key={g}>
                <div className="flex items-center gap-2 text-base font-semibold">
                  <span className={`group-chip group-${g}`}>{g}</span>
                  {unplanned.filter((p) => p.group === g).length}
                </div>
                <p className="legend-label">{groupNames[g]}</p>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h2 className="flex justify-between">
            Interventions planned
            <span className="text-[10px] font-normal text-muted-foreground">by week</span>
          </h2>
          <div className="weekly-chart">
            {Array.from({ length: 6 }, (_, i) => {
              const start = Date.parse(data.today) - (5 - i) * 7 * 86400000;
              const count = data.weekly[i] ?? 0;
              return (
                <div className="week-column" key={i}>
                  <span
                    className="week-bar"
                    style={{ height: Math.max(3, count * 7) + "px" }}
                    title={`${count} interventions`}
                  />
                  <span>
                    {new Date(start).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      timeZone: "UTC",
                    })}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="clearance">
            {plannedWeek
              ? `≈ ${clearanceWeeks} ${clearanceWeeks === 1 ? "week" : "weeks"} to clear groups 1–2 at this rate`
              : "Clearance estimate available after interventions are planned."}
          </p>
        </div>
      </section>
      {notice && (
        <div role="status" className="mb-4 flex items-center gap-2 text-xs text-primary">
          <Check size={14} />
          {notice}
        </div>
      )}
      <div className="cohort-line">
        <span>
          Hypertension cohort: {m.cohortSize} of {m.totalPatients} patients (diagnosis or active
          blood-pressure medication). Other patients:{" "}
          <Link to="/admin" search={{ name: "", _offset: 0 }} className="text-primary underline">
            Patients list
          </Link>
          .
        </span>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Cohort rule">
                <Info size={13} />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">{COHORT_RULE}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <section className="worklist-section">
        <div className="table-tabs">
          {statuses.map((tab) => (
            <TooltipProvider key={tab}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    key={tab}
                    variant="ghost"
                    className={`tab-button ${search.tab === tab ? "selected" : ""}`}
                    onClick={() => nav({ search: { ...search, tab, page: 1 } })}
                  >
                    {tab === "Planned" ? "Upcoming" : tab}
                    <span className="tab-count">
                      {data.patients.filter((p) => tab === "All" || p.status === tab).length}
                    </span>
                  </Button>
                </TooltipTrigger>
                {tab === "Planned" && (
                  <TooltipContent>
                    Proposed, pending or booked with a requested date from today
                  </TooltipContent>
                )}
              </Tooltip>
            </TooltipProvider>
          ))}
        </div>
        <div className="table-toolbar">
          <div className="search-field">
            <Search />
            <Input
              aria-label="Search worklist patients"
              placeholder="Search patients…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="group-select">
            <span>Priority groups</span>
            {allGroups.map((g) => (
              <Button
                key={g}
                variant="ghost"
                aria-label={`Priority group ${g}: ${groupNames[g]}`}
                title={groupNames[g]}
                aria-pressed={groups.includes(g)}
                className={`group-filter group-${g}`}
                onClick={() =>
                  nav({
                    search: {
                      ...search,
                      page: 1,
                      groups: (groups.includes(g)
                        ? groups.filter((n) => n !== g)
                        : [...groups, g].sort()
                      ).join(","),
                    },
                  })
                }
              >
                {groups.includes(g) && <Check size={10} />} {g}
              </Button>
            ))}
          </div>
        </div>
        <div className="sort-caption">
          <ArrowDownWideNarrow size={12} />
          Sorted by: care gap, then systolic BP above goal
        </div>
        <div className="table-scroll">
          <table className="patient-table">
            <colgroup>
              <col className="w-[5%]" />
              <col className="w-[20%]" />
              <col className="mr-column w-[13%]" />
              <col className="w-[10%]" />
              <col className="w-[32%]" />
              <col className="w-[11%]" />
              <col className="w-[9%]" />
            </colgroup>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Patient name</th>
                <th className="mr-column">Record number</th>
                <th>Priority</th>
                <th>Clinical reasons</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => {
                    saveListState("worklist");
                    void nav({
                      to: "/patient/$id",
                      params: { id: p.id },
                      search: { from: "worklist" },
                    });
                  }}
                >
                  <td className="text-muted-foreground">{String(p.rank).padStart(2, "0")}</td>
                  <td>
                    <div className="patient-name">{p.name}</div>
                  </td>
                  <td className="mr-column">
                    <RecordNumber value={p.mr} />
                  </td>
                  <td>
                    <span className={`group-chip group-${p.group}`} title={groupNames[p.group]}>
                      <span className="text-[9px]">●</span>Group {p.group}
                    </span>
                  </td>
                  <td>
                    <div className="reason-list">
                      {p.reasons.slice(0, 4).map((r) => (
                        <span
                          className={`reason-chip ${contextReason(r) ? "bg-muted text-muted-foreground border-border" : alertReason(r) ? "alert" : ""}`}
                          key={r}
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span className={`status-label ${p.status === "Planned" ? "planned" : ""}`}>
                      <i className="status-dot" />
                      {p.status === "Planned" ? "Upcoming" : p.status}
                    </span>
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="relative flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Plan intervention"
                        aria-label={`Plan intervention for ${p.name}`}
                        onClick={() => setAction({ patient: p, kind: "plan" })}
                      >
                        <CalendarPlus className="text-primary" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`More actions for ${p.name}`}
                        onClick={() => setMenu(menu === p.id ? undefined : p.id)}
                      >
                        <MoreHorizontal />
                      </Button>
                      {menu === p.id && (
                        <div className="absolute right-0 top-9 z-10 rounded-md border border-border bg-card p-1 shadow-sm">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setMenu(undefined);
                              setAction({ patient: p, kind: "aside" });
                            }}
                          >
                            <Clock3 />
                            Set aside
                          </Button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && (
          <div className="empty-state">
            <Users className="mx-auto mb-3" />
            No patients match these filters.
          </div>
        )}
        <div className="table-footer">
          <span>
            {filtered.length
              ? `${(search.page - 1) * 20 + 1}–${Math.min(search.page * 20, filtered.length)} of ${filtered.length} patients`
              : "0 patients"}
          </span>
          <div className="flex items-center gap-3">
            <Button
              size="icon"
              variant="outline"
              aria-label="Previous page"
              disabled={search.page <= 1}
              onClick={() => nav({ search: { ...search, page: search.page - 1 } })}
            >
              <ChevronLeft />
            </Button>
            <span>
              Page {search.page} of {Math.max(1, Math.ceil(filtered.length / 20))}
            </span>
            <Button
              size="icon"
              variant="outline"
              aria-label="Next page"
              disabled={search.page * 20 >= filtered.length}
              onClick={() => nav({ search: { ...search, page: search.page + 1 } })}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </section>
      {action && (
        <Intervention
          patient={action.patient}
          cohort={data.patients}
          kind={action.kind}
          onClose={() => setAction(undefined)}
          onSaved={updateSaved}
        />
      )}
    </Shell>
  );
}
