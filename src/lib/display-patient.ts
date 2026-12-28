// Identifica apenas os sufixos explícitos dos dados de demonstração.
export function displayPatient(name: string) {
  return name.replace(/\s+—\s+(?:Paciente fictício|Solicitação fictícia)$/i, " · Demo");
}
