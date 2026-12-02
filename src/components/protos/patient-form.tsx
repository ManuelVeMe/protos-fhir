import { useState } from "react";
import type * as fhir4 from "fhir/r4";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "./shell";
import { fhir, newMrIdentifier, today } from "@/lib/protos/client";
import { patientValid, mrOf } from "@/lib/protos/scoring";
export function PatientForm({
  patient,
  onClose,
  onSaved,
}: {
  patient?: fhir4.Patient;
  onClose: () => void;
  onSaved: (p: fhir4.Patient) => void;
}) {
  const name = patient?.name?.find((n) => n.use === "official") ?? patient?.name?.[0];
  const [given, setGiven] = useState(name?.given?.join(" ") ?? "");
  const [family, setFamily] = useState(name?.family ?? "");
  const [prefix, setPrefix] = useState(name?.prefix?.join(" ") ?? "");
  const [gender, setGender] = useState<fhir4.Patient["gender"] | "">(patient?.gender ?? "");
  const [birth, setBirth] = useState(patient?.birthDate ?? "");
  const [phone, setPhone] = useState(
    patient?.telecom?.find((t) => t.system === "phone")?.value ?? "",
  );
  const [email, setEmail] = useState(
    patient?.telecom?.find((t) => t.system === "email")?.value ?? "",
  );
  const [line, setLine] = useState(patient?.address?.[0]?.line?.join(", ") ?? "");
  const [city, setCity] = useState(patient?.address?.[0]?.city ?? "");
  const [postal, setPostal] = useState(patient?.address?.[0]?.postalCode ?? "");
  const [state, setState] = useState(patient?.address?.[0]?.state ?? "");
  const [language, setLanguage] = useState(
    patient?.communication?.[0]?.language.text ??
      patient?.communication?.[0]?.language.coding?.[0]?.display ??
      "English",
  );
  const [marital, setMarital] = useState(patient?.maritalStatus?.coding?.[0]?.code ?? "UNK");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const out: fhir4.Patient = structuredClone(patient ?? { resourceType: "Patient" });
    const index = out.name?.findIndex((n) => n.use === "official") ?? -1;
    const edited = {
      ...name,
      use: "official" as const,
      given: given.trim().split(/\s+/).filter(Boolean),
      family: family.trim(),
      prefix: prefix.trim().split(/\s+/).filter(Boolean),
    };
    out.name = out.name ?? [];
    if (
      !patient ||
      given !== (name?.given?.join(" ") ?? "") ||
      family !== (name?.family ?? "") ||
      prefix !== (name?.prefix?.join(" ") ?? "")
    ) {
      if (index >= 0) out.name[index] = edited;
      else out.name.unshift(edited);
    }
    if (gender) out.gender = gender;
    if (birth) out.birthDate = birth;
    else delete out.birthDate;
    function telecom(system: "phone" | "email", value: string) {
      out.telecom = out.telecom ?? [];
      const i = out.telecom.findIndex((t) => t.system === system);
      if (value) {
        if (i >= 0) out.telecom[i] = { ...out.telecom[i], system, value };
        else out.telecom.push({ system, value });
      } else if (i >= 0) out.telecom.splice(i, 1);
    }
    if (phone !== (patient?.telecom?.find((t) => t.system === "phone")?.value ?? ""))
      telecom("phone", phone);
    if (email !== (patient?.telecom?.find((t) => t.system === "email")?.value ?? ""))
      telecom("email", email);
    if (
      line !== (patient?.address?.[0]?.line?.join(", ") ?? "") ||
      city !== (patient?.address?.[0]?.city ?? "") ||
      state !== (patient?.address?.[0]?.state ?? "") ||
      postal !== (patient?.address?.[0]?.postalCode ?? "")
    ) {
      out.address = out.address ?? [];
      out.address[0] = {
        ...out.address[0],
        ...(line !== (patient?.address?.[0]?.line?.join(", ") ?? "")
          ? { line: line ? [line] : [] }
          : {}),
        ...(city !== (patient?.address?.[0]?.city ?? "") ? { city } : {}),
        ...(state !== (patient?.address?.[0]?.state ?? "") ? { state } : {}),
        ...(postal !== (patient?.address?.[0]?.postalCode ?? "") ? { postalCode: postal } : {}),
      };
    }
    if (marital !== (patient?.maritalStatus?.coding?.[0]?.code ?? "UNK"))
      out.maritalStatus = {
        coding: [
          { system: "http://terminology.hl7.org/CodeSystem/v3-MaritalStatus", code: marital },
        ],
      };
    if (
      language !==
      (patient?.communication?.[0]?.language.text ??
        patient?.communication?.[0]?.language.coding?.[0]?.display ??
        "English")
    ) {
      out.communication = out.communication ?? [];
      out.communication[0] = { language: { text: language }, preferred: true };
    }
    if (!patient && !out.identifier?.some((i) => i.type?.coding?.some((c) => c.code === "MR")))
      out.identifier = [...(out.identifier ?? []), newMrIdentifier()];
    if (!patientValid(out, today())) {
      setError("Enter a family name, valid gender, and a birth date that is not in the future.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await fhir<fhir4.Patient>(
        patient ? `Patient/${patient.id}` : "Patient",
        patient ? "PUT" : "POST",
        out,
      );
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save patient.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={patient ? "Edit patient" : "Create patient"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="form-field" htmlFor="patient-given">
            Given names
            <Input
              id="patient-given"
              required
              value={given}
              onChange={(e) => setGiven(e.target.value)}
              maxLength={100}
            />
          </label>
          <label className="form-field" htmlFor="patient-family">
            Family name
            <Input
              id="patient-family"
              required
              value={family}
              onChange={(e) => setFamily(e.target.value)}
              maxLength={100}
            />
          </label>
          <label className="form-field" htmlFor="patient-prefix">
            Prefix
            <Input
              id="patient-prefix"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              maxLength={30}
            />
          </label>
          <label className="form-field" htmlFor="patient-gender">
            Gender
            <select
              id="patient-gender"
              required
              value={gender}
              onChange={(e) => setGender(e.target.value as fhir4.Patient["gender"])}
            >
              <option value="" disabled>
                Select…
              </option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>
          <label className="form-field" htmlFor="patient-birth">
            Date of birth
            <Input
              id="patient-birth"
              type="date"
              max={today()}
              value={birth}
              onChange={(e) => setBirth(e.target.value)}
            />
          </label>
          <label className="form-field" htmlFor="patient-marital">
            Marital status
            <select
              id="patient-marital"
              value={marital}
              onChange={(e) => setMarital(e.target.value)}
            >
              <option value="UNK">Unknown</option>
              <option value="S">Never married</option>
              <option value="M">Married</option>
              <option value="D">Divorced</option>
              <option value="W">Widowed</option>
              <option value="A">Annulled</option>
              <option value="L">Legally separated</option>
            </select>
          </label>
          <label className="form-field" htmlFor="patient-phone">
            Phone
            <Input
              id="patient-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={100}
            />
          </label>
          <label className="form-field" htmlFor="patient-email">
            Email
            <Input
              id="patient-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={200}
            />
          </label>
          <label className="form-field full" htmlFor="patient-line">
            Address
            <Input
              id="patient-line"
              value={line}
              onChange={(e) => setLine(e.target.value)}
              maxLength={200}
            />
          </label>
          <label className="form-field" htmlFor="patient-city">
            City
            <Input
              id="patient-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              maxLength={100}
            />
          </label>
          <label className="form-field" htmlFor="patient-state">
            State / region
            <Input
              id="patient-state"
              value={state}
              onChange={(e) => setState(e.target.value)}
              maxLength={100}
            />
          </label>
          <label className="form-field" htmlFor="patient-postal">
            Postal code
            <Input
              id="patient-postal"
              value={postal}
              onChange={(e) => setPostal(e.target.value)}
              maxLength={30}
            />
          </label>
          <label className="form-field" htmlFor="patient-language">
            Communication language
            <Input
              id="patient-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              maxLength={100}
            />
          </label>
          {patient && (
            <div className="full mt-2 border-t border-border pt-4 text-[10px] text-muted-foreground">
              <p>Record number: {mrOf(patient)}</p>
              <p className="mt-1">
                Version {patient.meta?.versionId ?? "—"} · Updated{" "}
                {patient.meta?.lastUpdated ?? "—"}
              </p>
            </div>
          )}
        </div>
        {error && <p className="error-note">{error}</p>}
        <div className="form-actions">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            <Save />
            {busy ? "Saving…" : patient ? "Save changes" : "Create patient"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
