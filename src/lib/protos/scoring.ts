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
  tasks: fhir4.Task[];
  appointments: fhir4.Appointment[];
};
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
      const requests = r.requests.filter((x) => belongs(x.subject, id));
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
        (c) => belongs(c.subject, id) && codesOf(c.code).includes("414545008"),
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
        const offTarget =
          !!latest &&
          (latest.value >= def.goal ||
            (def.secondaryGoal !== undefined && (latest.secondary ?? 0) >= def.secondaryGoal));
        const untreated = offTarget && !activeClass;
        const worsening =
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
        const months = latest ? (now - Date.parse(latest.date)) / 86400000 / 30.4375 : 0;
        return {
          ...def,
          values,
          offTarget,
          untreated,
          worsening,
          overdue: months > 12 ? Math.floor(months - 12) : 0,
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
        if (!v) return [];
        if (m.offTarget)
          return [
            `${m.label} ${v.value}${v.secondary ? `/${v.secondary}` : ""}${m.untreated ? ", untreated" : ` ↑ (goal < ${m.goal}${m.secondaryGoal ? `/${m.secondaryGoal}` : ""})`}`,
          ];
        if (m.overdue) return [`${m.label} ${m.overdue + 12} months ago`];
        return [];
      });
      coverage.forEach((c) => {
        if (c.pdc === null) reasons.push(`${c.label}: no fill data`);
        else if (c.pdc < 80) reasons.push(`${c.label} PDC ${Math.round(c.pdc)} %`);
      });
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
        tasks,
        appointments,
      };
    })
    .filter((p) => p.status !== "Excluded")
    .sort(
      (a, b) =>
        a.group - b.group ||
        b.worseningCount - a.worseningCount ||
        b.overdue - a.overdue ||
        a.lowestPdc - b.lowestPdc ||
        a.name.localeCompare(b.name),
    )
    .map((p, i) => ({ ...p, rank: i + 1 }));
}
