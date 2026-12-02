import { useState } from "react";
import type * as fhir4 from "fhir/r4";
import { CalendarPlus, Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "./shell";
import { fhir, today } from "@/lib/protos/client";
import {
  SYSTEM,
  interventionType,
  overrideValid,
  type WorklistPatient,
} from "@/lib/protos/scoring";
export function Intervention({
  patient,
  cohort,
  kind,
  onClose,
  onSaved,
}: {
  patient: WorklistPatient;
  cohort: WorklistPatient[];
  kind: "plan" | "aside";
  onClose: () => void;
  onSaved: (appointment?: fhir4.Appointment, task?: fhir4.Task) => void;
}) {
  const [date, setDate] = useState(today());
  const [type, setType] = useState(() => interventionType(patient));
  const [aside, setAside] = useState("deferred");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<fhir4.Appointment>();
  const bypassed = cohort.filter((p) => p.rank < patient.rank && p.status === "Unplanned").length;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (kind === "plan" && !overrideValid(bypassed, reason, note)) {
      setError("Select a priority override reason; Other requires free text.");
      return;
    }
    if (kind === "plan" && !type) {
      setError("Select an intervention type.");
      return;
    }
    if (kind === "aside" && !note.trim()) {
      setError("Enter a reason.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const ref = { reference: `Patient/${patient.id}` };
      if (kind === "plan") {
        const appointment =
          created ??
          (await fhir<fhir4.Appointment>("Appointment", "POST", {
            resourceType: "Appointment",
            status: "proposed",
            requestedPeriod: [{ start: `${date}T00:00:00Z`, end: `${date}T23:59:59Z` }],
            participant: [{ actor: ref, status: "needs-action" }],
            reasonCode: [{ coding: [{ system: SYSTEM + "intervention-type", code: type }] }],
            created: new Date().toISOString(),
            comment: note,
          }));
        setCreated(appointment);
        if (bypassed > 0) {
          const task = await fhir<fhir4.Task>("Task", "POST", {
            resourceType: "Task",
            status: "completed",
            intent: "plan",
            code: { coding: [{ system: SYSTEM + "task-code", code: "priority-override" }] },
            for: ref,
            focus: { reference: `Appointment/${appointment.id}` },
            reasonCode: {
              text: reason === "other" ? note.trim() : reason,
              coding: [{ system: SYSTEM + "override-reason", code: reason.replaceAll(" ", "-") }],
            },
            input: [{ type: { text: "bypassed-count" }, valueInteger: bypassed }],
            authoredOn: new Date().toISOString(),
            note: [{ text: note || reason }],
          });
          onSaved(appointment, task);
        } else onSaved(appointment);
      } else {
        const task = await fhir<fhir4.Task>("Task", "POST", {
          resourceType: "Task",
          status: "on-hold",
          intent: "plan",
          code: { coding: [{ system: SYSTEM + "task-code", code: "set-aside" }] },
          businessStatus: { coding: [{ system: SYSTEM + "set-aside-kind", code: aside }] },
          statusReason: { text: note },
          ...(aside === "deferred" ? { restriction: { period: { end: date } } } : {}),
          for: ref,
          authoredOn: new Date().toISOString(),
          note: [{ text: note }],
        });
        onSaved(undefined, task);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={kind === "plan" ? "Plan intervention" : "Set patient aside"} onClose={onClose}>
      <p className="mt-2 text-sm text-muted-foreground">{patient.name}</p>
      <form onSubmit={submit}>
        <div className="form-grid">
          {kind === "plan" ? (
            <>
              <label htmlFor="intervention-type" className="form-field full">
                Intervention type
                <select
                  id="intervention-type"
                  required
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                >
                  <option value="" disabled>
                    Select a type…
                  </option>
                  <option value="adherence-call">Adherence call</option>
                  <option value="education-visit">Education visit</option>
                  <option value="clinical-review">Clinical review</option>
                  <option value="lab-check">Lab check</option>
                  <option value="bp-check">BP check (office or home)</option>
                </select>
              </label>
              <label htmlFor="intervention-date" className="form-field full">
                Requested date
                <Input
                  id="intervention-date"
                  type="date"
                  min={today()}
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              {bypassed > 0 && (
                <>
                  <p className="full text-xs text-muted-foreground">
                    {bypassed} higher-ranked {bypassed === 1 ? "patient is" : "patients are"} still
                    unplanned.
                  </p>
                  <label htmlFor="override-reason" className="form-field full">
                    Reason for priority override
                    <select
                      id="override-reason"
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    >
                      <option value="" disabled>
                        Select a reason…
                      </option>
                      <option>clinical urgency</option>
                      <option>patient availability</option>
                      <option>already in contact</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                </>
              )}
            </>
          ) : (
            <>
              <label htmlFor="aside-kind" className="form-field full">
                Set-aside kind
                <select id="aside-kind" value={aside} onChange={(e) => setAside(e.target.value)}>
                  <option value="deferred">Deferred</option>
                  <option value="excluded">Excluded from cohort</option>
                </select>
              </label>
              {aside === "deferred" && (
                <label htmlFor="aside-date" className="form-field full">
                  Review date
                  <Input
                    id="aside-date"
                    type="date"
                    min={today()}
                    value={date}
                    required
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              )}
            </>
          )}
          <label htmlFor="intervention-note" className="form-field full">
            {kind === "aside" ? "Reason" : "Comment"}
            <Textarea
              id="intervention-note"
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required={kind === "aside" || reason === "other"}
              placeholder={
                kind === "aside"
                  ? "Reason for setting this patient aside"
                  : "Optional clinical note"
              }
            />
          </label>
        </div>
        {error && (
          <p className="error-note">
            {error}
            {created ? " Appointment saved; retry to record the override." : ""}
          </p>
        )}
        <div className="form-actions">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} type="submit">
            {kind === "plan" ? <CalendarPlus /> : <Clock3 />}
            {busy ? "Saving…" : kind === "plan" ? "Plan intervention" : "Set aside"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
