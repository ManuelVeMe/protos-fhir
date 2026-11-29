import type * as fhir4 from "fhir/r4";
import { createServerFn } from "@tanstack/react-start";
export const loadCohort = createServerFn({ method: "GET" }).handler(async () => {
  const { allResources } = await import("./fhir.server");
  const { rankCohort } = await import("./scoring");
  const today = new Date().toISOString().slice(0, 10);
  const yearAgo = new Date(Date.parse(today) - 365 * 86400000).toISOString().slice(0, 10);
  const [patients, observations, meds, dispenses, appointments, tasks, conditions] =
    await Promise.all([
      allResources("Patient?_elements=name,identifier,communication,gender,birthDate&_count=200"),
      allResources(
        "Observation?code=4548-4,18262-6,85354-9,39156-5&_elements=subject,code,effective,value,component&_sort=-date&_count=200",
      ),
      allResources(
        "MedicationRequest?status=active&_include=MedicationRequest:medication&_elements=subject,medication,authoredOn&_count=200",
      ),
      allResources(
        `MedicationDispense?whenhandedover=ge${yearAgo}&_elements=subject,medicationCodeableConcept,whenHandedOver,daysSupply&_count=200`,
      ),
      allResources(
        "Appointment?status=proposed,pending,booked&_elements=status,participant,requestedPeriod,start,created,reasonCode&_count=200",
      ),
      allResources(
        "Task?code=set-aside,priority-override&_elements=code,for,status,businessStatus,statusReason,restriction,authoredOn&_count=200",
      ),
      allResources(
        "Condition?code=414545008&clinical-status=active&_elements=subject,code&_count=200",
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
    medications: meds.filter((x): x is fhir4.Medication => x.resourceType === "Medication"),
    dispenses: dispenses.filter(
      (x): x is fhir4.MedicationDispense => x.resourceType === "MedicationDispense",
    ),
    appointments: appointments.filter(
      (x): x is fhir4.Appointment => x.resourceType === "Appointment",
    ),
    tasks: tasks.filter((x): x is fhir4.Task => x.resourceType === "Task"),
    conditions: conditions.filter((x): x is fhir4.Condition => x.resourceType === "Condition"),
  };
  const patientsRanked = rankCohort(resources, today);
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
    (p) => p.group <= 3 && (previous.find((old) => old.id === p.id)?.group ?? 4) === 4,
  ).length;
  return {
    patients: patientsRanked,
    today,
    newly,
    tasks: resources.tasks,
    appointments: resources.appointments,
    excluded: resources.tasks.filter((t) =>
      t.businessStatus?.coding?.some((c) => c.code === "excluded"),
    ).length,
  };
});
