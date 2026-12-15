// Ajuda de teste: faz `useOrganizationToday` devolver o dia da organização como se ela estivesse UM DIA ATRÁS do aparelho
// (a situação T22: o aparelho já passou da meia-noite, a organização ainda não). Assim organização e aparelho nunca
// coincidem por construção, e uma tela que lê o relógio do aparelho em vez de `OrganizationResponse.today` falha.
// O dia vem do relógio fixado do teste (`vi.setSystemTime`, fuso do teste = UTC). Testes que precisam de um dia exato
// montam o provedor de verdade (`ActiveOrganizationProvider`), como o T22.
const pad = (n) => String(n).padStart(2, "0");

/** O dia da organização para um relógio dado: o dia civil do aparelho menos um. */
export function orgDayBehindDevice(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function orgTodayModule() {
  return {
    useOrganizationToday: () => ({ today: orgDayBehindDevice(new Date()), timezone: "America/Sao_Paulo", status: "ready" }),
  };
}

/** O relógio do APARELHO para um teste que pensa em dias da organização: um dia à frente do dia que o teste descreve. */
export const deviceAheadOfOrg = (d) => new Date(new Date(d).getTime() + 86400000);
