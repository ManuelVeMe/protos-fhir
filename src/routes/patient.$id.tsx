import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, queryOptions } from "@tanstack/react-query";
import type * as fhir4 from "fhir/r4";
import {
  ArrowLeft,
  CalendarPlus,
  Clock3,
  LoaderCircle,
  Pencil,
  Globe,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecordNumber } from "@/components/protos/record-number";
import { Shell } from "@/components/protos/shell";
import { TrendChart, type TrendValue } from "@/components/protos/trend-chart";
import { Intervention } from "@/components/protos/intervention";
import { BpChart } from "@/components/protos/bp-chart";
import { PatientForm } from "@/components/protos/patient-form";
import { pageHead } from "@/lib/protos/queries";
import { readCohortCache, writeCohortCache, type Cohort } from "@/lib/protos/cohort-cache";
import { fhir, pages } from "@/lib/protos/client";
import {
  nameOf,
  mrOf,
  codesOf,
  monthsBefore,
  isSocialCondition,
  contextReason,
  alertReason,
  groupNames,
  NOT_IN_COHORT,
} from "@/lib/protos/scoring";
export const Route = createFileRoute("/patient/$id")({
  head: () =>
    pageHead(
      "Patient assessment",
      "Patient clinical assessment, marker trends, fill coverage, and clinical record.",
    ),
  validateSearch: (s: Record<string, unknown>) => ({
    from: typeof s["from"] === "string" ? s["from"] : "",
  }),
  beforeLoad: ({ search }) => {
    if (!["admin", "worklist"].includes(search.from))
      throw redirect({
        to: "/worklist",
        search: { tab: "Unplanned", groups: "1,2,3,4,5", q: "", page: 1 },
      });
  },
  component: PatientDetail,
});
const vitals = [
  { code: "85354-9", label: "Blood pressure", unit: "mmHg" },
  { code: "8867-4", label: "Heart rate", unit: "bpm" },
  { code: "8310-5", label: "Temperature", unit: "°C" },
  { code: "9279-1", label: "Respiratory rate", unit: "/min" },
  { code: "2708-6,59408-5", label: "Oxygen saturation", unit: "%" },
  { code: "8302-2", label: "Height", unit: "cm" },
  { code: "29463-7", label: "Weight", unit: "kg" },
  { code: "39156-5", label: "BMI", unit: "kg/m²" },
];
function PatientDetail() {
  const { id } = Route.useParams();
  const { from } = Route.useSearch();
  const nav = useNavigate();
  const [cache, setCache] = useState<Cohort>();
  const [fullHistory, setFullHistory] = useState(false);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState(from === "worklist" ? "assessment" : "record");
  const [action, setAction] = useState<"plan" | "aside">();
  const [edit, setEdit] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const c = readCohortCache();
    if (from === "worklist" && !c) {
      void nav({
        to: "/worklist",
        search: { tab: "Unplanned", groups: "1,2,3,4,5", q: "", page: 1 },
      });
      return;
    }
    if (c) setCache(c);
    setReady(true);
  }, [from, nav]);
  const ranked = cache?.patients.find((p) => p.id === id);
  const outsideCohort = !!cache && !cache.members.includes(id);
  const assessmentNote = outsideCohort
    ? NOT_IN_COHORT
    : "Open from the worklist to see the assessment";
  const demographics = useQuery(
    queryOptions({
      queryKey: ["patient-header", id],
      enabled: ready && !ranked,
      staleTime: 60000,
      queryFn: () => fhir<fhir4.Patient>(`Patient/${id}`),
    }),
  );
  const record = useQuery(
    queryOptions({
      queryKey: ["clinical", id],
      enabled: ready && tab === "record",
      retry: false,
      staleTime: 60000,
      queryFn: async () => {
        const [patient, observations, conditions, meds, dispenses] = await Promise.all([
          fhir<fhir4.Patient>(`Patient/${id}`),
          pages<fhir4.Observation>(
            `Observation?patient=${id}&code=85354-9,8867-4,8310-5,9279-1,2708-6,59408-5,8302-2,29463-7,39156-5&_sort=-date&_count=200`,
          ),
          pages<fhir4.Condition>(
            `Condition?patient=${id}&clinical-status=active&_count=200&_sort=_id`,
          ),
          pages<fhir4.Resource>(
            `MedicationRequest?patient=${id}&status=active&_include=MedicationRequest:medication&_count=200&_sort=_id`,
          ),
          pages<fhir4.MedicationDispense>(`MedicationDispense?patient=${id}&_count=200&_sort=_id`),
        ]);
        return {
          patient,
          observations,
          conditions,
          requests: meds.filter(
            (m): m is fhir4.MedicationRequest => m.resourceType === "MedicationRequest",
          ),
          medications: meds.filter((m): m is fhir4.Medication => m.resourceType === "Medication"),
          dispenses,
        };
      },
    }),
  );
  const history = useQuery(
    queryOptions({
      queryKey: ["history", id],
      enabled: ready && tab === "assessment" && !!ranked,
      retry: false,
      queryFn: async () => {
        const [tasks, appointments] = await Promise.all([
          pages<fhir4.Task>(`Task?patient=${id}&_count=200&_sort=_id`),
          pages<fhir4.Appointment>(`Appointment?patient=${id}&_count=200&_sort=_id`),
        ]);
        return { tasks, appointments };
      },
    }),
  );
  const patient = record.data?.patient ?? demographics.data;
  const name = patient ? nameOf(patient) : (ranked?.name ?? "Patient record");
  const language =
    ranked?.language ??
    patient?.communication?.[0]?.language.text ??
    patient?.communication?.[0]?.language.coding?.[0]?.display ??
    "Not recorded";
  const gender = ranked?.gender ?? patient?.gender;
  const birth = ranked?.birthDate ?? patient?.birthDate;
  const age = birth
    ? Math.floor(
        (Date.parse(cache?.today ?? new Date().toISOString()) - Date.parse(birth)) /
          86400000 /
          365.2425,
      )
    : undefined;
  const dateEnd = cache?.today ?? new Date().toISOString().slice(0, 10);
  const dateStart =
    fullHistory && ranked
      ? new Date(
          Math.min(
            Date.parse(monthsBefore(dateEnd, 15)),
            ...ranked.bp.values.map((v) => Date.parse(v.date)),
            ...ranked.context.flatMap((m) => m.values.map((v) => Date.parse(v.date))),
            ...ranked.coverage.flatMap((c) => c.intervals.map((v) => Date.parse(v.start))),
          ),
        )
          .toISOString()
          .slice(0, 10)
      : monthsBefore(dateEnd, 15);
  function saved(appointment?: fhir4.Appointment, task?: fhir4.Task) {
    if (cache) {
      const next = {
        ...cache,
        planned: cache.planned + (appointment ? 1 : 0),
        deferred: cache.deferred + (task?.businessStatus?.coding?.[0]?.code === "deferred" ? 1 : 0),
        excluded: cache.excluded + (task?.businessStatus?.coding?.[0]?.code === "excluded" ? 1 : 0),
        patients: cache.patients.map((p) =>
          p.id === id
            ? {
                ...p,
                status:
                  action === "plan"
                    ? ("Planned" as const)
                    : task?.businessStatus?.coding?.[0]?.code === "excluded"
                      ? ("Excluded" as const)
                      : p.group <= 2
                        ? ("Unplanned" as const)
                        : ("Set aside" as const),
              }
            : p,
        ),
      };
      setCache(next);
      writeCohortCache(next);
    }
    setNotice("Decision saved to FHIR.");
    void history.refetch();
  }
  if (!ready)
    return (
      <Shell active={from === "admin" ? "admin" : "worklist"}>
        <div className="loading-state">
          <LoaderCircle />
          Opening patient…
        </div>
      </Shell>
    );
  return (
    <Shell active={from === "admin" ? "admin" : "worklist"}>
      <Button
        variant="ghost"
        className="mb-5 -ml-3 text-xs text-muted-foreground"
        onClick={() => {
          const url = sessionStorage.getItem(`protos-${from}-url`);
          if (url && url.startsWith(`/${from}`)) window.location.assign(url);
          else
            void (from === "admin"
              ? nav({ to: "/admin", search: { name: "", _offset: 0 } })
              : nav({
                  to: "/worklist",
                  search: { tab: "Unplanned", groups: "1,2,3,4,5", q: "", page: 1 },
                }));
        }}
      >
        <ArrowLeft />
        Back to {from === "admin" ? "patient directory" : "priority worklist"}
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="eyebrow mb-2">PATIENT {ranked ? `· RANK ${ranked.rank}` : ""}</div>
          <h1 className="page-title">{name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            {gender && <span className="capitalize">{gender}</span>}
            {birth && (
              <span>
                {birth} · {age} years
              </span>
            )}
            <span className="flex items-center gap-1">
              <Globe size={13} />
              {language}
            </span>
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            Record number · <RecordNumber value={patient ? mrOf(patient) : (ranked?.mr ?? "—")} />
          </div>
        </div>
        <div className="flex gap-2">
          {ranked && (
            <>
              <Button variant="outline" onClick={() => setAction("aside")}>
                <Clock3 />
                Set aside
              </Button>
              <Button onClick={() => setAction("plan")}>
                <CalendarPlus />
                Plan intervention
              </Button>
            </>
          )}
          {tab === "record" && record.data && (
            <Button variant="outline" onClick={() => setEdit(true)}>
              <Pencil />
              Edit patient
            </Button>
          )}
        </div>
      </div>
      <div className="detail-tabs">
        <Button
          variant="ghost"
          className={`tab-button ${tab === "assessment" ? "selected" : ""}`}
          disabled={!ranked}
          title={!ranked ? assessmentNote : undefined}
          onClick={() => setTab("assessment")}
        >
          Assessment
        </Button>
        <Button
          variant="ghost"
          className={`tab-button ${tab === "record" ? "selected" : ""}`}
          onClick={() => setTab("record")}
        >
          Clinical record
        </Button>
        {!ranked && (
          <span className="ml-auto self-center text-[10px] text-muted-foreground">
            {assessmentNote}
          </span>
        )}
      </div>
      {notice && (
        <p role="status" className="mt-5 text-xs text-primary">
          {notice}
        </p>
      )}
      {tab === "assessment" && ranked ? (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className={`group-chip group-${ranked.group}`}>
              Group {ranked.group} · {groupNames[ranked.group]}
            </span>
            <span className="status-label">
              <i className="status-dot" />
              {ranked.status === "Planned" ? "Upcoming" : ranked.status}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-pressed={fullHistory}
              onClick={() => setFullHistory(!fullHistory)}
            >
              Full history
            </Button>
            <span className="ml-auto text-[10px] text-muted-foreground">
              {dateStart} — {dateEnd}
            </span>
          </div>
          <div className="reason-list mt-5">
            {ranked.reasons.map((r) => (
              <span
                key={r}
                className={`reason-chip ${contextReason(r) ? "bg-muted text-muted-foreground border-border" : alertReason(r) ? "alert" : ""}`}
              >
                {r}
              </span>
            ))}
          </div>
          <section className="why-panel" aria-label="Why this group">
            <h2 className="mb-2 text-sm font-semibold">Why this group</h2>
            <ul>
              {ranked.why.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </section>
          <div className="mt-6">
            <BpChart values={ranked.bp.values} fromDate={dateStart} toDate={dateEnd} />
          </div>
          <h2 className="section-heading">Fill coverage by antihypertensive class</h2>
          {ranked.coverage.length ? (
            ranked.coverage.map((c) => {
              const adhRas = ranked.reasons.find((r) => r.startsWith("ADH-RAS"));
              return (
                <div className="coverage-row" key={c.key}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium">
                      {c.label}{" "}
                      <span className="text-muted-foreground">· {c.ingredients.join(", ")}</span>
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {c.key === "ras" && adhRas && (
                        <span className={`reason-chip ${alertReason(adhRas) ? "alert" : ""}`}>
                          {adhRas}
                        </span>
                      )}
                      <span
                        className={`group-chip ${c.fills >= 2 && c.pdc !== null && c.pdc < 80 ? "group-1" : c.fills >= 2 ? "group-5" : "group-2"}`}
                      >
                        {c.fills === 0
                          ? "No fill data"
                          : c.fills === 1
                            ? "New start, 1 fill"
                            : `PDC ${Math.round(c.pdc ?? 0)} %`}
                      </span>
                    </span>
                  </div>
                  <div className="coverage-track">
                    {c.intervals.map((s, i) => {
                      const duration = Date.parse(dateEnd) - Date.parse(dateStart);
                      const start = Math.max(Date.parse(s.start), Date.parse(dateStart));
                      const end = Math.min(Date.parse(s.end), Date.parse(dateEnd));
                      if (end <= start) return null;
                      return (
                        <span
                          key={i}
                          className="coverage-fill"
                          title={`Covered: ${s.start} — ${s.end}`}
                          style={{
                            left: `${((start - Date.parse(dateStart)) / duration) * 100}%`,
                            width: `${((end - start) / duration) * 100}%`,
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-2 flex justify-between text-[10px] text-muted-foreground">
                    <span>{dateStart}</span>
                    <span>Covered days / gaps · Goal ≥ 80 %</span>
                    <span>{dateEnd}</span>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="text-xs text-muted-foreground">No active antihypertensive medication.</p>
          )}
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-semibold">Context (LDL, HbA1c)</summary>
            <div className="chart-grid">
              {ranked.context.map((m) => (
                <TrendChart
                  key={m.code}
                  label={m.label}
                  values={m.values}
                  unit={m.unit}
                  fromDate={dateStart}
                  toDate={dateEnd}
                />
              ))}
            </div>
          </details>
          <h2 className="section-heading">Set-aside & priority override history</h2>
          {history.isPending ? (
            <p className="text-xs text-muted-foreground">Loading history…</p>
          ) : history.isError ? (
            <p className="error-note">{history.error.message}</p>
          ) : history.data?.tasks.length ? (
            history.data.tasks
              .sort((a, b) => (b.authoredOn ?? "").localeCompare(a.authoredOn ?? ""))
              .map((t) => (
                <div className="record-item" key={t.id}>
                  <div>
                    <span className="font-medium capitalize">
                      {t.code?.coding?.[0]?.code?.replaceAll("-", " ") ?? t.code?.text}
                    </span>
                    <p className="mt-1 text-muted-foreground">
                      {t.statusReason?.text ?? t.reasonCode?.text ?? t.note?.[0]?.text}
                    </p>
                    {t.restriction?.period?.end && (
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Review {t.restriction.period.end.slice(0, 10)}
                      </p>
                    )}
                  </div>
                  <span className="text-muted-foreground">{t.authoredOn?.slice(0, 10)}</span>
                </div>
              ))
          ) : (
            <p className="text-xs text-muted-foreground">
              No set-aside or override decisions recorded.
            </p>
          )}
        </>
      ) : tab === "record" ? (
        record.isPending ? (
          <div className="loading-state">
            <LoaderCircle />
            Loading clinical record…
          </div>
        ) : record.isError ? (
          <div className="empty-state">
            <p>{record.error.message}</p>
            <Button variant="outline" className="mt-4" onClick={() => record.refetch()}>
              Try again
            </Button>
          </div>
        ) : record.data ? (
          <>
            <div className="chart-grid">
              {vitals.map((v) => {
                const values: TrendValue[] = record.data.observations
                  .filter((o) => codesOf(o.code).some((c) => v.code.split(",").includes(c)))
                  .flatMap((o) => {
                    const value =
                      v.code === "85354-9"
                        ? o.component?.find((c) => codesOf(c.code).includes("8480-6"))
                            ?.valueQuantity?.value
                        : o.valueQuantity?.value;
                    const secondary = o.component?.find((c) => codesOf(c.code).includes("8462-4"))
                      ?.valueQuantity?.value;
                    const date = o.effectiveDateTime ?? o.effectivePeriod?.end;
                    return value !== undefined && date
                      ? [{ date, value, ...(secondary !== undefined ? { secondary } : {}) }]
                      : [];
                  })
                  .sort((a, b) => b.date.localeCompare(a.date));
                return <TrendChart key={v.code} label={v.label} unit={v.unit} values={values} />;
              })}
            </div>
            <h2 className="section-heading">Diagnoses</h2>
            {record.data.conditions
              .filter((c) => !isSocialCondition(c))
              .map((c) => (
                <div className="record-item" key={c.id}>
                  <span>{c.code?.text ?? c.code?.coding?.[0]?.display ?? "Unnamed condition"}</span>
                  <span className="text-muted-foreground">
                    {c.onsetDateTime?.slice(0, 10) ??
                      c.onsetPeriod?.start?.slice(0, 10) ??
                      "Onset not recorded"}
                  </span>
                </div>
              ))}
            {!record.data.conditions.some((c) => !isSocialCondition(c)) && (
              <p className="text-xs text-muted-foreground">No active diagnoses recorded.</p>
            )}
            <details className="mt-6">
              <summary className="cursor-pointer text-sm font-semibold">
                Social context ({record.data.conditions.filter(isSocialCondition).length})
              </summary>
              {record.data.conditions.filter(isSocialCondition).map((c) => (
                <div className="record-item" key={c.id}>
                  <span>{c.code?.text ?? c.code?.coding?.[0]?.display}</span>
                  <span className="text-muted-foreground">
                    {c.onsetDateTime?.slice(0, 10) ?? "Onset not recorded"}
                  </span>
                </div>
              ))}
            </details>
            <h2 className="section-heading">Active medications</h2>
            {record.data.requests.length ? (
              record.data.requests.map((m) => (
                <div className="record-item" key={m.id}>
                  <span>
                    {m.medicationCodeableConcept?.text ??
                      record.data.medications.find((x) =>
                        m.medicationReference?.reference?.endsWith(`Medication/${x.id}`),
                      )?.code?.text ??
                      "Unnamed medication"}
                  </span>
                  <span className="group-chip group-4">{m.status}</span>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No active medications recorded.</p>
            )}
            <h2 className="section-heading">Medication dispenses</h2>
            {record.data.dispenses.length ? (
              record.data.dispenses
                .sort((a, b) => (b.whenHandedOver ?? "").localeCompare(a.whenHandedOver ?? ""))
                .map((d) => (
                  <div className="record-item" key={d.id}>
                    <span>
                      {d.medicationCodeableConcept?.text ??
                        d.medicationCodeableConcept?.coding?.[0]?.display ??
                        "Medication dispense"}
                    </span>
                    <span className="text-muted-foreground">
                      {d.whenHandedOver?.slice(0, 10) ?? "Date not recorded"} ·{" "}
                      {d.daysSupply?.value ?? "—"} days
                    </span>
                  </div>
                ))
            ) : (
              <p className="text-xs text-muted-foreground">No dispenses recorded.</p>
            )}
          </>
        ) : null
      ) : null}
      {action && ranked && cache && (
        <Intervention
          kind={action}
          patient={ranked}
          cohort={cache.patients}
          onClose={() => setAction(undefined)}
          onSaved={saved}
        />
      )}{" "}
      {edit && record.data && (
        <PatientForm
          patient={record.data.patient}
          onClose={() => setEdit(false)}
          onSaved={() => {
            void record.refetch();
            setNotice("Patient saved to FHIR.");
          }}
        />
      )}
    </Shell>
  );
}
