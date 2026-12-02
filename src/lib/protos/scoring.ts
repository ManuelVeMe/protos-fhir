import type * as fhir4 from "fhir/r4";
export type CohortResources = {
  patients: fhir4.Patient[];
  observations: fhir4.Observation[];
  requests: fhir4.MedicationRequest[];
  medications: fhir4.Medication[];
  dispenses: fhir4.MedicationDispense[];
  appointments: fhir4.Appointment[];
  tasks: fhir4.Task[];
  conditions: fhir4.Condition[];
};
export type Marker = {
  code: string;
  label: string;
  goal: number;
  secondaryGoal?: number;
  values: { date: string; value: number; secondary?: number }[];
  worsening: boolean;
  overdue: number;
  offTarget: boolean;
  untreated: boolean;
  current: boolean;
  monthsSince: number;
  context: string;
};
export type Coverage = {
  label: string;
  codes: string[];
  pdc: number | null;
  intervals: { start: string; end: string }[];
  worsening: boolean;
};
export type RankedPatient = {
  id: string;
  patient: fhir4.Patient;
  name: string;
  mr: string;
  language: string;
  gender: "male" | "female" | "other" | "unknown" | null;
  birthDate: string | null;
  group: number;
  rank: number;
  status: "Unplanned" | "Planned" | "Set aside" | "Excluded";
  reasons: string[];
  markers: Marker[];
  coverage: Coverage[];
  worseningCount: number;
  overdue: number;
  lowestPdc: number;
  returned: boolean;
  lastValueHigh: boolean;
  tasks: fhir4.Task[];
  appointments: fhir4.Appointment[];
};
export type WorklistPatient = Pick<
  RankedPatient,
  | "id"
  | "name"
  | "mr"
  | "language"
  | "gender"
  | "birthDate"
  | "group"
  | "rank"
  | "status"
  | "reasons"
  | "markers"
  | "coverage"
>;
export function worklistRow(p: RankedPatient): WorklistPatient {
  const {
    id,
    name,
    mr,
    language,
    gender,
    birthDate,
    group,
    rank,
    status,
    reasons,
    markers,
    coverage,
  } = p;
  return {
    id,
    name,
    mr,
    language,
    gender,
    birthDate,
    group,
    rank,
    status,
    reasons,
    markers,
    coverage,
  };
}
export function monthsBefore(date: string, months: number) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}
export const socialTerms =
  /criminal record|education|employment|unemployed|labor force|housing|homeless|social isolation|limited social contact|stress|transport|income|refugee|risk activity|received higher education/i;
export const isSocialCondition = (c: fhir4.Condition) => socialTerms.test(c.code?.text ?? "");
export const activeCondition = (c: fhir4.Condition) =>
  !c.clinicalStatus || codesOf(c.clinicalStatus).includes("active");
export function interventionType(p: WorklistPatient) {
  const top = p.reasons.find((r) => !contextReason(r)) ?? "";
  if (/PDC|no fill data/i.test(top)) return "adherence-call";
  if (/off target, no treatment/i.test(top)) return "clinical-review";
  if (
    p.markers.some((m) => m.overdue > 0) &&
    !p.markers.some((m) => m.worsening || m.offTarget) &&
    !p.coverage.some((c) => c.pdc !== null && c.pdc < 80)
  )
    return "lab-check";
  return "adherence-call";
}
export const contextReason = (r: string) =>
  /^(Prediabetes range|BP .* borderline|LDL .* above goal|Barrier:|Language:|BMI)/.test(r);
export function overrideValid(bypassed: number, reason: string, note: string) {
  return bypassed === 0 || (!!reason.trim() && (reason !== "other" || !!note.trim()));
}
export const SYSTEM = "http://example.org/fhir/CodeSystem/";
export const classes = [
  { label: "statin", codes: ["312961", "314231", "617312"], marker: "18262-6" },
  { label: "BP medication", codes: ["866412", "897685", "856448"], marker: "85354-9" },
  { label: "warfarin", codes: ["855332"], marker: "" },
];
export function nameOf(p: fhir4.Patient) {
  const n = p.name?.find((x) => x.use === "official") ?? p.name?.[0];
  return (
    [...(n?.prefix ?? []), ...(n?.given ?? []), n?.family].filter(Boolean).join(" ") ||
    "Unnamed patient"
  );
}
export function mrOf(p: fhir4.Patient) {
  return p.identifier?.find((i) => i.type?.coding?.some((c) => c.code === "MR"))?.value ?? "—";
}
export const codesOf = (c?: fhir4.CodeableConcept) => c?.coding?.map((x) => x.code ?? "") ?? [];
export const belongs = (r?: fhir4.Reference, id?: string) =>
  !!id && (r?.reference === `Patient/${id}` || r?.reference?.endsWith(`/Patient/${id}`));
export function pdcOf(fills: fhir4.MedicationDispense[], today: string) {
  const end = Date.parse(today) / 86400000;
  const windowStart = end - 365;
  const spans = fills
    .flatMap((f) => {
      const start = Date.parse(f.whenHandedOver ?? "") / 86400000;
      const days = f.daysSupply?.value ?? 0;
      return Number.isFinite(start) && days > 0 && start <= end && start + days > windowStart
        ? [{ start: Math.max(start, windowStart), end: Math.min(start + days, end) }]
        : [];
    })
    .sort((a, b) => a.start - b.start);
  if (!spans.length) return { pdc: null, intervals: [] };
  const merged: { start: number; end: number }[] = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  const first = spans[0];
  const denominator = first ? end - first.start : 0;
  return {
    pdc:
      denominator > 0
        ? Math.min(100, (merged.reduce((sum, s) => sum + s.end - s.start, 0) / denominator) * 100)
        : null,
    intervals: merged.map((s) => ({
      start: new Date(s.start * 86400000).toISOString().slice(0, 10),
      end: new Date(s.end * 86400000).toISOString().slice(0, 10),
    })),
  };
}
export function clearlyHighValue(
  code: string,
  value: number,
  secondary: number | undefined,
  ascvd: boolean,
) {
  if (code === "4548-4") return value >= 6.5;
  if (code === "85354-9") return value >= 140 || (secondary ?? 0) >= 90;
  if (code === "18262-6") return value >= (ascvd ? 100 : 160);
  return false;
}
export function groupOf(nonAdherent: boolean, linkedWorsening: boolean, worsening: boolean) {
  return nonAdherent && linkedWorsening ? 1 : worsening ? 2 : nonAdherent ? 3 : 4;
}
export function patientValid(p: fhir4.Patient, today: string) {
  return (
    !!p.name?.[0]?.family &&
    ["male", "female", "other", "unknown"].includes(p.gender ?? "") &&
    (!p.birthDate || (/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate) && p.birthDate <= today))
  );
}
export function rankCohort(r: CohortResources, today: string): RankedPatient[] {
  const now = Date.parse(today);
  return r.patients
    .filter((p) => p.id)
    .map((p) => {
      const id = p.id ?? "";
      // The active-only FHIR search may omit status under _elements.
      const requests = r.requests.filter(
        (x) => (!x.status || x.status === "active") && belongs(x.subject, id),
      );
      const obs = r.observations.filter((x) => belongs(x.subject, id));
      const medCodes = requests.flatMap((x) =>
        codesOf(
          x.medicationCodeableConcept ??
            r.medications.find((m) =>
              x.medicationReference?.reference?.endsWith(`Medication/${m.id}`),
            )?.code,
        ),
      );
      const highRisk = medCodes.includes("855332");
      const ischemic = r.conditions.some(
        (c) =>
          belongs(c.subject, id) && activeCondition(c) && codesOf(c.code).includes("414545008"),
      );
      const antiplatelet = requests.some((x) =>
        /clopidogrel|prasugrel/i.test(
          x.medicationCodeableConcept?.text ??
            r.medications.find((m) =>
              x.medicationReference?.reference?.endsWith(`Medication/${m.id}`),
            )?.code?.text ??
            "",
        ),
      );
      const markers: Marker[] = [
        { code: "4548-4", label: "HbA1c", goal: 5.7 },
        { code: "18262-6", label: "LDL", goal: ischemic || antiplatelet ? 55 : 100 },
        { code: "85354-9", label: "BP", goal: 130, secondaryGoal: 80 },
      ].map((def) => {
        const values = obs
          .filter((o) => codesOf(o.code).includes(def.code))
          .flatMap((o) => {
            const value =
              def.code === "85354-9"
                ? o.component?.find((c) => codesOf(c.code).includes("8480-6"))?.valueQuantity?.value
                : o.valueQuantity?.value;
            const secondary = o.component?.find((c) => codesOf(c.code).includes("8462-4"))
              ?.valueQuantity?.value;
            const date = o.effectiveDateTime ?? o.effectivePeriod?.end;
            return value !== undefined && date
              ? [{ date, value, ...(secondary !== undefined ? { secondary } : {}) }]
              : [];
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        const latest = values[0],
          prev = values[1];
        const activeClass = classes.find(
          (c) => c.marker === def.code && c.codes.some((code) => medCodes.includes(code)),
        );
        const current =
          !!latest &&
          latest.date.slice(0, 10) >= monthsBefore(today, 15) &&
          latest.date.slice(0, 10) <= today;
        const monthsSince = latest
          ? Math.max(
              0,
              (new Date(now).getUTCFullYear() - new Date(latest.date).getUTCFullYear()) * 12 +
                new Date(now).getUTCMonth() -
                new Date(latest.date).getUTCMonth() -
                (new Date(now).getUTCDate() < new Date(latest.date).getUTCDate() ? 1 : 0),
            )
          : 0;
        const aboveGoal =
          !!latest &&
          (latest.value >= def.goal ||
            (def.secondaryGoal !== undefined && (latest.secondary ?? 0) >= def.secondaryGoal));
        const clearlyHigh =
          !!latest &&
          clearlyHighValue(def.code, latest.value, latest.secondary, ischemic || antiplatelet);
        const mildUntreated = current && !activeClass && aboveGoal && !clearlyHigh;
        const offTarget = current && aboveGoal && !mildUntreated;
        const untreated = current && clearlyHigh && !activeClass;
        const worsening =
          current &&
          !mildUntreated &&
          !!latest &&
          ((def.code === "4548-4" &&
            (latest.value >= 6.5 || (!!prev && latest.value - prev.value >= 0.2 - 1e-9))) ||
            (offTarget &&
              (untreated ||
                (!!prev &&
                  ((latest.value >= def.goal && latest.value >= prev.value) ||
                    (def.secondaryGoal !== undefined &&
                      (latest.secondary ?? 0) >= def.secondaryGoal &&
                      (latest.secondary ?? 0) >= (prev.secondary ?? 0)))))));
        const context =
          mildUntreated && latest
            ? def.code === "4548-4"
              ? `Prediabetes range ${latest.value}`
              : def.code === "85354-9"
                ? `BP ${latest.value}/${latest.secondary ?? "—"} borderline`
                : `LDL ${latest.value} above goal`
            : "";
        const overdue =
          !latest ||
          latest.date.slice(0, 10) > today ||
          latest.date.slice(0, 10) < monthsBefore(today, 12)
            ? Math.max(1, monthsSince)
            : 0;
        return {
          ...def,
          values,
          current,
          monthsSince,
          context,
          offTarget,
          untreated,
          worsening,
          overdue,
        };
      });
      const coverage = classes
        .filter((c) => c.codes.some((code) => medCodes.includes(code)))
        .map((c) => ({
          ...c,
          ...pdcOf(
            r.dispenses.filter(
              (d) =>
                belongs(d.subject, id) &&
                codesOf(d.medicationCodeableConcept).some((code) => c.codes.includes(code)),
            ),
            today,
          ),
          worsening: markers.some((m) => m.code === c.marker && m.worsening),
        }));
      const nonAdherent = coverage.some((c) => c.pdc !== null && c.pdc < 80);
      const linked = coverage.some((c) => c.pdc !== null && c.pdc < 80 && c.worsening);
      const worseningCount = markers.filter((m) => m.worsening).length;
      const group = groupOf(nonAdherent, linked, worseningCount > 0);
      const lastValueHigh = markers.some((m) => {
        const latest = m.values[0];
        return (
          !!latest &&
          m.overdue > 0 &&
          clearlyHighValue(m.code, latest.value, latest.secondary, ischemic || antiplatelet)
        );
      });
      const tasks = r.tasks
        .filter((t) => belongs(t.for, id))
        .sort((a, b) => (b.authoredOn ?? "").localeCompare(a.authoredOn ?? ""));
      const appointments = r.appointments.filter((a) =>
        a.participant.some((x) => belongs(x.actor, id)),
      );
      const aside = tasks.find(
        (t) => codesOf(t.code).includes("set-aside") && t.status === "on-hold",
      );
      const kind = aside?.businessStatus?.coding?.[0]?.code ?? aside?.businessStatus?.text;
      const returned =
        !!aside &&
        kind === "deferred" &&
        ((aside.restriction?.period?.end ?? "") <= today || group <= 2);
      const status: RankedPatient["status"] =
        kind === "excluded"
          ? "Excluded"
          : aside && !returned
            ? "Set aside"
            : appointments.some(
                  (a) =>
                    ["proposed", "pending", "booked"].includes(a.status) &&
                    (a.requestedPeriod?.[0]?.start ?? a.start ?? "").slice(0, 10) >= today,
                )
              ? "Planned"
              : "Unplanned";
      const language =
        p.communication?.find((c) => c.preferred)?.language.text ??
        p.communication?.[0]?.language.text ??
        p.communication?.[0]?.language.coding?.[0]?.display ??
        "English";
      const reasons = markers.flatMap((m) => {
        const v = m.values[0];
        const linkedOverdue = coverage.some(
          (c) =>
            c.pdc !== null &&
            c.pdc < 80 &&
            classes.find((x) => x.label === c.label)?.marker === m.code,
        );
        const labSuffix = linkedOverdue ? " — order lab" : "";
        if (!m.current) {
          const month = v
            ? new Date(v.date).toLocaleDateString("en-US", {
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              })
            : "";
          const last = v
            ? `${Number(v.value.toFixed(1))}${v.secondary !== undefined ? `/${v.secondary}` : ""}`
            : "";
          return [
            v
              ? `${m.label} overdue · last ${last} (${month})${labSuffix}`
              : `${m.label} overdue · no recorded value${labSuffix}`,
          ];
        }
        const clinicalReasons = m.context
          ? [m.context]
          : m.offTarget && v
            ? [
                `${m.label} ${v.value}${v.secondary !== undefined ? `/${v.secondary}` : ""}${m.untreated ? " off target, no treatment" : ` ↑ (goal < ${m.goal}${m.secondaryGoal ? `/${m.secondaryGoal}` : ""})`}`,
              ]
            : m.overdue && v
              ? [
                  `${m.label} ${v.value}${v.secondary !== undefined ? `/${v.secondary}` : ""} on target`,
                ]
              : [];
        if (!m.overdue || !v) return clinicalReasons;
        return [...clinicalReasons, `${m.label} overdue (${m.monthsSince} months)${labSuffix}`];
      });
      coverage.forEach((c) => {
        if (c.pdc === null) reasons.push(`${c.label}: no fill data`);
        else if (c.pdc < 80) reasons.unshift(`${c.label} PDC ${Math.round(c.pdc)} %`);
      });
      if (group === 4 && lastValueHigh) reasons.unshift("Last value high — recheck");
      const social = r.conditions.filter((c) => belongs(c.subject, id) && activeCondition(c));
      if (social.some((c) => /social isolation|limited social contact/i.test(c.code?.text ?? "")))
        reasons.push("Barrier: social isolation");
      else if (social.some((c) => /housing|homeless/i.test(c.code?.text ?? "")))
        reasons.push("Barrier: housing");
      if (highRisk) reasons.push("high-risk medication");
      if (!language.startsWith("English")) reasons.push(`Language: ${language}`);
      const bmi = obs.find((o) => codesOf(o.code).includes("39156-5"));
      if ((bmi?.valueQuantity?.value ?? 0) >= 30) reasons.push(`BMI ${bmi?.valueQuantity?.value}`);
      if (returned && group <= 2) reasons.unshift("worsened while deferred");
      if (!reasons.length) reasons.push("Markers on target");
      return {
        id,
        patient: p,
        name: nameOf(p),
        mr: mrOf(p),
        language,
        gender: p.gender ?? null,
        birthDate: p.birthDate ?? null,
        group,
        rank: 0,
        status,
        reasons,
        markers,
        coverage,
        worseningCount,
        overdue: Math.max(...markers.map((m) => m.overdue), 0),
        lowestPdc: Math.min(...coverage.map((c) => c.pdc ?? 100), 100),
        returned,
        lastValueHigh,
        tasks,
        appointments,
      };
    })
    .filter((p) => p.status !== "Excluded")
    .sort(
      (a, b) =>
        a.group - b.group ||
        (a.group === 4 ? Number(b.lastValueHigh) - Number(a.lastValueHigh) : 0) ||
        b.worseningCount - a.worseningCount ||
        b.overdue - a.overdue ||
        a.lowestPdc - b.lowestPdc ||
        a.name.localeCompare(b.name),
    )
    .map((p, i) => ({ ...p, rank: i + 1 }));
}
