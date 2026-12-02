import type * as fhir4 from "fhir/r4";
import { createServerFn } from "@tanstack/react-start";
export const loadCohort = createServerFn({ method: "GET" }).handler(async () => {
  const { allResources } = await import("./fhir.server");
  const { classifyCohort, rankCohort, worklistRow } = await import("./scoring");
  const today = new Date().toISOString().slice(0, 10);
  const yearAgo = new Date(Date.parse(today) - 365 * 86400000).toISOString().slice(0, 10);
  const [patients, observations, meds, dispenses, appointments, tasks, conditions] =
    await Promise.all([
      allResources(
        "Patient?_elements=name,identifier,communication,gender,birthDate&_count=200&_sort=_id",
      ),
      allResources(
        "Observation?code=4548-4,18262-6,85354-9&_elements=subject,code,effective,value,component&_sort=-date&_count=200",
      ),
      allResources(
        "MedicationRequest?status=active&_include=MedicationRequest:medication&_elements=subject,medication,authoredOn,status&_count=200&_sort=_id",
      ),
      allResources(
        `MedicationDispense?whenhandedover=ge${yearAgo}&_include=MedicationDispense:medication&_elements=subject,medication,whenHandedOver,daysSupply&_count=200&_sort=whenhandedover`,
      ),
      allResources(
        "Appointment?status=proposed,pending,booked&_elements=status,participant,requestedPeriod,start,created,reasonCode&_count=200&_sort=_id",
      ),
      allResources(
        "Task?code=set-aside,priority-override&_elements=code,for,status,businessStatus,statusReason,restriction,authoredOn&_count=200&_sort=_id",
      ),
      allResources(
        "Condition?clinical-status=active&_elements=subject,code,clinicalStatus&_count=200&_sort=_id",
      ),
    ]);
  const resources = {
    patients: patients.filter((x): x is fhir4.Patient => x.resourceType === "Patient"),
    observations: observations.filter(
      (x): x is fhir4.Observation => x.resourceType === "Observation",
    ),
    requests: meds.filter(
      (x): x is fhir4.MedicationRequest => x.resourceType === "MedicationRequest",
    ),
    medications: [...meds, ...dispenses].filter(
      (x): x is fhir4.Medication => x.resourceType === "Medication",
    ),
    dispenses: dispenses.filter(
      (x): x is fhir4.MedicationDispense => x.resourceType === "MedicationDispense",
    ),
    appointments: appointments.filter(
      (x): x is fhir4.Appointment => x.resourceType === "Appointment",
    ),
    tasks: tasks.filter((x): x is fhir4.Task => x.resourceType === "Task"),
    conditions: conditions.filter((x): x is fhir4.Condition => x.resourceType === "Condition"),
  };
  const { ranked: patientsRanked, members, measures } = classifyCohort(resources, today);
  const previousDay = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10);
  const historical = {
    ...resources,
    observations: resources.observations.filter(
      (o) => (o.effectiveDateTime ?? o.effectivePeriod?.end ?? "") <= previousDay,
    ),
    requests: resources.requests.filter(
      (m) => !m.authoredOn || m.authoredOn.slice(0, 10) <= previousDay,
    ),
    dispenses: resources.dispenses.filter(
      (d) => (d.whenHandedOver ?? "").slice(0, 10) <= previousDay,
    ),
    tasks: resources.tasks.filter((t) => (t.authoredOn ?? "").slice(0, 10) <= previousDay),
    appointments: resources.appointments.filter(
      (a) => (a.created ?? "").slice(0, 10) <= previousDay,
    ),
  };
  const previous = rankCohort(historical, previousDay);
  const newly = patientsRanked.filter(
    (p) => p.group <= 3 && (previous.find((old) => old.id === p.id)?.group ?? 5) >= 4,
  ).length;
  const recent = (date?: string) => !!date && Date.parse(date) >= Date.parse(today) - 7 * 86400000;
  return {
    patients: patientsRanked.map(worklistRow),
    members,
    measures,
    today,
    newly,
    planned: resources.appointments.filter((a) => recent(a.created)).length,
    deferred: resources.tasks.filter(
      (t) => recent(t.authoredOn) && t.businessStatus?.coding?.some((c) => c.code === "deferred"),
    ).length,
    returned: patientsRanked.filter(
      (p) =>
        p.returned &&
        p.tasks.some((t) => recent(t.restriction?.period?.end) || recent(t.authoredOn)),
    ).length,
    excluded: resources.tasks.filter(
      (t) => recent(t.authoredOn) && t.businessStatus?.coding?.some((c) => c.code === "excluded"),
    ).length,
    weekly: Array.from({ length: 6 }, (_, i) => {
      const start = Date.parse(today) - (5 - i) * 7 * 86400000;
      return resources.appointments.filter((a) => {
        const t = Date.parse(a.created ?? "");
        return t >= start - 7 * 86400000 && t < start;
      }).length;
    }),
  };
});
