export const INTERNAL_PATIENT_EMAIL_SUFFIX = "@paciente.invalid";

export function patientContactEmail(email: string | null | undefined) {
  const address = email?.trim();
  return address && !address.toLowerCase().endsWith(INTERNAL_PATIENT_EMAIL_SUFFIX) ? address : "";
}
