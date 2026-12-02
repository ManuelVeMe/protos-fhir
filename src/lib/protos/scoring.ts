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
export type BpReading = { date: string; systolic: number; diastolic: number; readings: number };
export type ContextMarker = {
  code: string;
  label: string;
  unit: string;
  goal: number;
  values: { date: string; value: number }[];
};
export type Coverage = {
  key: string;
  label: string;
  ingredients: string[];
  prescribed: boolean;
  fills: number;
  firstFill: string | null;
  pdc: number | null;
  intervals: { start: string; end: string }[];
};
export type Group = 1 | 2 | 3 | 4 | 5;
export type RankedPatient = {
  id: string;
  patient: fhir4.Patient;
  name: string;
  mr: string;
  language: string;
  gender: "male" | "female" | "other" | "unknown" | null;
  birthDate: string | null;
  group: Group;
  rank: number;
  status: "Unplanned" | "Planned" | "Set aside" | "Excluded";
  reasons: string[];
  why: string[];
  bp: {
    values: BpReading[];
    current: BpReading | null;
    last: BpReading | null;
    monthsSince: number;
  };
  context: ContextMarker[];
  coverage: Coverage[];
  adherenceGap: boolean;
  untreated: boolean;
  noFillData: boolean;
  ascvd: boolean;
  rasExcluded: boolean;
  rasMeasure: "adherent" | "non-adherent" | null;
  lowestPdc: number;
  returned: boolean;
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
  | "why"
  | "bp"
  | "context"
  | "coverage"
>;
export function worklistRow(p: RankedPatient): WorklistPatient {
  const { id, name, mr, language, gender, birthDate, group, rank, status, reasons, why } = p;
  const { bp, context, coverage } = p;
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
    why,
    bp,
    context,
    coverage,
  };
}
export const groupNames: Record<Group, string> = {
  1: "Adherence gap + uncontrolled",
  2: "Therapy gap",
  3: "Monitoring gap",
  4: "Adherence gap, controlled",
  5: "On track",
};
export const COHORT_RULE =
  "A patient is in the hypertension cohort when they have an active hypertension diagnosis (pulmonary hypertension does not count), or an active prescription for a RAS antagonist (ACE inhibitor, ARB or aliskiren), a thiazide diuretic or a dihydropyridine calcium-channel blocker.";
export const NOT_IN_COHORT = "No hypertension diagnosis and no active blood-pressure medication";
export function monthsBefore(date: string, months: number) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}
export function monthsBetween(from: string, to: string) {
  const a = new Date(from.slice(0, 10));
  const b = new Date(to.slice(0, 10));
  return Math.max(
    0,
    (b.getUTCFullYear() - a.getUTCFullYear()) * 12 +
      b.getUTCMonth() -
      a.getUTCMonth() -
      (b.getUTCDate() < a.getUTCDate() ? 1 : 0),
  );
}
export const socialTerms =
  /criminal record|education|employment|unemployed|labor force|housing|homeless|social isolation|limited social contact|stress|transport|income|refugee|risk activity|received higher education/i;
export const isSocialCondition = (c: fhir4.Condition) => socialTerms.test(c.code?.text ?? "");
export const activeCondition = (c: fhir4.Condition) =>
  !c.clinicalStatus || codesOf(c.clinicalStatus).includes("active");
export function interventionType(p: Pick<WorklistPatient, "group">) {
  return { 1: "adherence-call", 2: "clinical-review", 3: "bp-check", 4: "adherence-call", 5: "" }[
    p.group
  ];
}
export const contextReason = (r: string) =>
  /^(LDL |HbA1c |Barrier:|Language:|Above guideline goal)/.test(r);
export const alertReason = (r: string) => {
  const m = /PDC (\d+) %/.exec(r);
  return !!m && Number(m[1]) < 80;
};
export function overrideValid(bypassed: number, reason: string, note: string) {
  return bypassed === 0 || (!!reason.trim() && (reason !== "other" || !!note.trim()));
}
export const SYSTEM = "http://example.org/fhir/CodeSystem/";
export const medicationClasses = [
  {
    key: "ras",
    label: "RAS antagonist",
    entry: true,
    ingredients: [
      "lisinopril",
      "enalapril",
      "ramipril",
      "benazepril",
      "captopril",
      "quinapril",
      "fosinopril",
      "perindopril",
      "trandolapril",
      "moexipril",
      "losartan",
      "valsartan",
      "irbesartan",
      "olmesartan",
      "telmisartan",
      "candesartan",
      "azilsartan",
      "eprosartan",
      "aliskiren",
    ],
  },
  {
    key: "dhp",
    label: "Dihydropyridine CCB",
    entry: true,
    ingredients: ["amlodipine", "nifedipine", "felodipine", "isradipine", "nicardipine"],
  },
  {
    key: "thiazide",
    label: "Thiazide",
    entry: true,
    ingredients: ["hydrochlorothiazide", "chlorthalidone", "indapamide", "metolazone"],
  },
] as const;
export const otherAntihypertensives = [
  "metoprolol",
  "atenolol",
  "carvedilol",
  "bisoprolol",
  "nebivolol",
  "propranolol",
  "labetalol",
  "verapamil",
  "diltiazem",
];
export type MedClass = { key: string; label: string; ingredient: string; entry: boolean };
/** Every antihypertensive class an ingredient text belongs to; a combination pill counts in each. */
export function medClassesOf(text: string): MedClass[] {
  const t = text.toLowerCase();
  const out: MedClass[] = [];
  for (const c of medicationClasses)
    for (const ingredient of c.ingredients)
      if (t.includes(ingredient)) out.push({ key: c.key, label: c.label, ingredient, entry: true });
  for (const ingredient of otherAntihypertensives)
    if (t.includes(ingredient))
      out.push({
        key: `other:${ingredient}`,
        label: ingredient[0]!.toUpperCase() + ingredient.slice(1),
        ingredient,
        entry: false,
      });
  return out;
}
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
const conceptText = (c?: fhir4.CodeableConcept) =>
  [c?.text, ...(c?.coding ?? []).map((x) => x.display)].filter(Boolean).join(" ");
export const belongs = (r?: fhir4.Reference, id?: string) =>
  !!id && (r?.reference === `Patient/${id}` || r?.reference?.endsWith(`/Patient/${id}`));
const dayOf = (date: string) => Math.floor(Date.parse(date.slice(0, 10)) / 86400000);
const isoOf = (day: number) => new Date(day * 86400000).toISOString().slice(0, 10);
/**
 * Proportion of days covered over the fills of the last 365 days. Overlapping fills are
 * shifted forward (no double counting); the first fill and today are both included in the denominator.
 */
export function pdcOf(fills: { date: string; days: number }[], today: string) {
  const end = dayOf(today);
  const inWindow = fills
    .filter((f) => f.days > 0 && dayOf(f.date) >= end - 365 && dayOf(f.date) <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const first = inWindow[0];
  if (!first) return { pdc: null, intervals: [], fills: 0, firstFill: null };
  let cursor = -Infinity;
  let covered = 0;
  const intervals: { start: number; end: number }[] = [];
  for (const f of inWindow) {
    const start = Math.max(dayOf(f.date), cursor);
    cursor = start + f.days;
    const stop = Math.min(cursor, end);
    if (stop <= start) continue;
    covered += stop - start;
    const last = intervals.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, stop);
    else intervals.push({ start, end: stop });
  }
  const denominator = end - dayOf(first.date) + 1;
  return {
    pdc: denominator > 0 ? Math.min(100, (covered / denominator) * 100) : null,
    intervals: intervals.map((s) => ({ start: isoOf(s.start), end: isoOf(s.end) })),
    fills: new Set(inWindow.map((f) => f.date.slice(0, 10))).size,
    firstFill: first.date.slice(0, 10),
  };
}
/** Representative BP of a day: the lowest systolic and the lowest diastolic, newest day first. */
export function representativeBp(observations: fhir4.Observation[]): BpReading[] {
  const days = new Map<string, BpReading>();
  for (const o of observations) {
    if (!codesOf(o.code).includes("85354-9")) continue;
    const date = (o.effectiveDateTime ?? o.effectivePeriod?.end ?? "").slice(0, 10);
    const sys = o.component?.find((c) => codesOf(c.code).includes("8480-6"))?.valueQuantity?.value;
    const dia = o.component?.find((c) => codesOf(c.code).includes("8462-4"))?.valueQuantity?.value;
    if (!date || (sys === undefined && dia === undefined)) continue;
    const day = days.get(date);
    days.set(date, {
      date,
      systolic: Math.min(day?.systolic ?? Infinity, sys ?? Infinity),
      diastolic: Math.min(day?.diastolic ?? Infinity, dia ?? Infinity),
      readings: (day?.readings ?? 0) + 1,
    });
  }
  return [...days.values()]
    .filter((d) => Number.isFinite(d.systolic) && Number.isFinite(d.diastolic))
    .sort((a, b) => b.date.localeCompare(a.date));
}
export const uncontrolled = (bp: { systolic: number; diastolic: number }) =>
  bp.systolic >= 140 || bp.diastolic >= 90;
export function groupFor(adherenceGap: boolean, current: BpReading | null): Group {
  if (!current) return 3;
  if (uncontrolled(current)) return adherenceGap ? 1 : 2;
  return adherenceGap ? 4 : 5;
}
export function inHypertensionCohort(
  conditions: fhir4.Condition[],
  requestTexts: string[],
): boolean {
  return (
    conditions.some(
      (c) =>
        activeCondition(c) &&
        (codesOf(c.code).some((code) => code === "59621000" || code === "38341003") ||
          (/hypertension/i.test(c.code?.text ?? "") && !/pulmonary/i.test(c.code?.text ?? ""))),
    ) || requestTexts.some((t) => medClassesOf(t).some((c) => c.entry))
  );
}
export function patientValid(p: fhir4.Patient, today: string) {
  return (
    !!p.name?.[0]?.family &&
    ["male", "female", "other", "unknown"].includes(p.gender ?? "") &&
    (!p.birthDate || (/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate) && p.birthDate <= today))
  );
}
const fmtDay = (d: string) =>
  new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const fmtMonth = (d: string) =>
  new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const bpText = (b: { systolic: number; diastolic: number }) => `${b.systolic}/${b.diastolic}`;
const classOrder = (key: string) =>
  key === "ras" ? 0 : key === "dhp" ? 1 : key === "thiazide" ? 2 : 3;
export type CohortMeasures = {
  cohortSize: number;
  totalPatients: number;
  rasEligible: number;
  rasAdherent: number;
  bpControlled: number;
  both: number;
};
export function classifyCohort(r: CohortResources, today: string) {
  const end = dayOf(today);
  const medicationText = (ref?: fhir4.Reference, concept?: fhir4.CodeableConcept) =>
    [
      conceptText(concept),
      conceptText(
        r.medications.find((m) => !!m.id && ref?.reference?.endsWith(`Medication/${m.id}`))?.code,
      ),
    ].join(" ");
  const all = r.patients
    .filter((p) => p.id)
    .map((p) => {
      const id = p.id ?? "";
      // The active-only FHIR search may omit status under _elements.
      const requests = r.requests.filter(
        (x) => (!x.status || x.status === "active") && belongs(x.subject, id),
      );
      const requestTexts = requests.map((x) =>
        medicationText(x.medicationReference, x.medicationCodeableConcept),
      );
      const conditions = r.conditions.filter((c) => belongs(c.subject, id) && activeCondition(c));
      return { p, id, requests, requestTexts, conditions };
    });
  const members = all.filter((x) => inHypertensionCohort(x.conditions, x.requestTexts));
  const ranked: RankedPatient[] = members.map(({ p, id, requestTexts, conditions }) => {
    const obs = r.observations.filter((x) => belongs(x.subject, id));
    const values = representativeBp(obs).filter((b) => b.date <= today);
    const last = values[0] ?? null;
    const current = last && last.date >= monthsBefore(today, 12) ? last : null;
    const monthsSince = last ? monthsBetween(last.date, today) : 0;
    const ascvd = conditions.some((c) => codesOf(c.code).includes("414545008"));
    const rasExcluded = requestTexts.some((t) => /sacubitril/i.test(t));
    const prescribed = new Map<string, MedClass[]>();
    for (const t of requestTexts)
      for (const c of medClassesOf(t)) prescribed.set(c.key, [...(prescribed.get(c.key) ?? []), c]);
    const fillsByClass = new Map<string, { date: string; days: number; c: MedClass }[]>();
    for (const d of r.dispenses) {
      if (!belongs(d.subject, id) || !d.whenHandedOver) continue;
      for (const c of medClassesOf(
        medicationText(d.medicationReference, d.medicationCodeableConcept),
      ))
        fillsByClass.set(c.key, [
          ...(fillsByClass.get(c.key) ?? []),
          { date: d.whenHandedOver, days: d.daysSupply?.value ?? 0, c },
        ]);
    }
    const coverage: Coverage[] = [...new Set([...prescribed.keys(), ...fillsByClass.keys()])]
      .map((key) => {
        const fills = fillsByClass.get(key) ?? [];
        const classes = [...(prescribed.get(key) ?? []), ...fills.map((f) => f.c)];
        const result = pdcOf(fills, today);
        return {
          key,
          label: classes[0]?.label ?? key,
          ingredients: [...new Set(classes.map((c) => c.ingredient))],
          prescribed: prescribed.has(key),
          ...result,
        };
      })
      .filter((c) => c.prescribed || c.fills > 0)
      .sort((a, b) => classOrder(a.key) - classOrder(b.key) || a.label.localeCompare(b.label));
    const assessed = coverage.filter((c) => c.fills >= 2 && c.pdc !== null);
    const gaps = assessed.filter((c) => (c.pdc ?? 100) < 80);
    const adherenceGap = gaps.length > 0;
    const untreated = prescribed.size === 0;
    const noFill = coverage.filter((c) => c.prescribed && c.fills === 0);
    const newStarts = coverage.filter((c) => c.fills === 1);
    const ras = coverage.find((c) => c.key === "ras");
    const rasEligible =
      !!ras &&
      !rasExcluded &&
      ras.fills >= 2 &&
      !!ras.firstFill &&
      dayOf(ras.firstFill) <= end - 91;
    const rasMeasure: RankedPatient["rasMeasure"] = rasEligible
      ? (ras?.pdc ?? 0) >= 80
        ? "adherent"
        : "non-adherent"
      : null;
    const group = groupFor(adherenceGap, current);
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
    const context: ContextMarker[] = [
      { code: "18262-6", label: "LDL", unit: "mg/dL", goal: 100 },
      { code: "4548-4", label: "HbA1c", unit: "%", goal: 5.7 },
    ].map((def) => ({
      ...def,
      values: obs
        .filter((o) => codesOf(o.code).includes(def.code))
        .flatMap((o) => {
          const date = o.effectiveDateTime ?? o.effectivePeriod?.end;
          const value = o.valueQuantity?.value;
          return date && value !== undefined ? [{ date, value }] : [];
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    }));
    const reasons: string[] = [];
    if (current) reasons.push(`BP ${bpText(current)} · ${fmtDay(current.date)} (goal < 140/90)`);
    else if (last)
      reasons.push(
        `BP not measured for ${monthsSince} months · last ${bpText(last)} (${fmtMonth(last.date)})`,
      );
    else reasons.push("No BP recorded");
    if (returned && group <= 2) reasons.push("worsened while deferred");
    if (rasEligible && ras) reasons.push(`ADH-RAS: PDC ${Math.round(ras.pdc ?? 0)} %`);
    if (rasExcluded) reasons.push("Sacubitril/valsartan — excluded from RAS rate");
    for (const c of gaps)
      if (!(c.key === "ras" && rasEligible))
        reasons.push(
          `${c.key === "ras" ? c.label : c.ingredients.join("/")} PDC ${Math.round(c.pdc ?? 0)} %`,
        );
    if (untreated) reasons.push("Untreated");
    if (group === 2 && noFill.length) reasons.push("Check adherence first");
    if (noFill.length) reasons.push("No fill data");
    if (newStarts.length) reasons.push("New start, 1 fill");
    if (ascvd) reasons.push("ASCVD");
    if (group === 5 && current && (current.systolic >= 130 || current.diastolic >= 80))
      reasons.push("Above guideline goal (< 130/80)");
    for (const m of context) {
      const v = m.values[0];
      if (v && v.value >= m.goal)
        reasons.push(
          `${m.label} ${v.value}${m.unit === "%" ? " %" : ` ${m.unit}`} · ${fmtMonth(v.date)}`,
        );
    }
    if (conditions.some((c) => /social isolation|limited social contact/i.test(c.code?.text ?? "")))
      reasons.push("Barrier: social isolation");
    else if (conditions.some((c) => /housing|homeless/i.test(c.code?.text ?? "")))
      reasons.push("Barrier: housing");
    if (!language.startsWith("English")) reasons.push(`Language: ${language}`);
    const why: string[] = [];
    if (current)
      why.push(
        `BP ${bpText(current)} on ${fmtDay(current.date)}${current.readings > 1 ? ` (lowest systolic and lowest diastolic of ${current.readings} readings that day)` : ""} is ${uncontrolled(current) ? "at or above 140/90 — uncontrolled" : current.systolic >= 130 || current.diastolic >= 80 ? "below 140/90 but above the 130/80 guideline goal" : "below 140/90 — controlled"}.`,
      );
    else
      why.push(
        last
          ? `No BP in the last 12 months; the last was ${bpText(last)} on ${fmtDay(last.date)}, ${monthsSince} months ago.`
          : "No blood pressure has been recorded.",
      );
    for (const c of coverage) {
      const who = `${c.ingredients.join(", ")} (${c.label})`;
      if (c.fills === 0)
        why.push(
          `${who}: active prescription but no dispense in 12 months — adherence not proven.`,
        );
      else if (c.fills === 1)
        why.push(`${who}: one fill on ${fmtDay(c.firstFill ?? "")} — new start, not yet assessed.`);
      else if (c.pdc !== null)
        why.push(
          `${who} covered ${Math.round(c.pdc)} % of days since ${fmtDay(c.firstFill ?? "")} — ${c.pdc < 80 ? "below 80 %, adherence gap" : "80 % or more, adherent"}.`,
        );
    }
    if (untreated) why.push("No active antihypertensive medication.");
    if (rasExcluded)
      why.push(
        "Sacubitril/valsartan is prescribed, so the patient is left out of the RAS adherence rate.",
      );
    why.push(
      {
        1: "Adherence gap + uncontrolled → adherence call first, before changing treatment.",
        2: `Therapy gap → clinical review${untreated ? " (untreated)" : noFill.length ? " — check adherence first (no fill data)" : ""}.`,
        3: "Monitoring gap → BP check (office or home).",
        4: "Adherence gap, BP controlled → adherence call.",
        5: "On track → no action needed now.",
      }[group],
    );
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
      why,
      bp: { values, current, last, monthsSince },
      context,
      coverage,
      adherenceGap,
      untreated,
      noFillData: noFill.length > 0,
      ascvd,
      rasExcluded,
      rasMeasure,
      lowestPdc: Math.min(...assessed.map((c) => c.pdc ?? 100), 100),
      returned,
      tasks,
      appointments,
    };
  });
  const measures: CohortMeasures = {
    cohortSize: members.length,
    totalPatients: all.length,
    rasEligible: ranked.filter((p) => p.rasMeasure).length,
    rasAdherent: ranked.filter((p) => p.rasMeasure === "adherent").length,
    bpControlled: ranked.filter((p) => p.bp.current && !uncontrolled(p.bp.current)).length,
    both: 0,
  };
  const ordered = ranked
    .filter((p) => p.status !== "Excluded")
    .sort((a, b) => {
      const bpA = a.bp.current ?? a.bp.last;
      const bpB = b.bp.current ?? b.bp.last;
      return (
        a.group - b.group ||
        (a.group === 3 ? Number(b.adherenceGap) - Number(a.adherenceGap) : 0) ||
        (bpB?.systolic ?? -Infinity) - 130 - ((bpA?.systolic ?? -Infinity) - 130) ||
        Number(b.ascvd) - Number(a.ascvd) ||
        a.lowestPdc - b.lowestPdc ||
        a.name.localeCompare(b.name)
      );
    })
    .map((p, i) => ({ ...p, rank: i + 1 }));
  measures.both = ordered.filter((p) => p.group === 1).length;
  return { ranked: ordered, members: members.map((m) => m.id), measures };
}
export function rankCohort(r: CohortResources, today: string): RankedPatient[] {
  return classifyCohort(r, today).ranked;
}
