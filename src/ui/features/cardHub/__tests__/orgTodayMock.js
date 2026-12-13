// Ajuda de teste: faz `useOrganizationToday` devolver o dia do relógio fixado do teste (`vi.setSystemTime`, fuso local do
// teste) como se fosse o `today` da organização. Os testes de telas que não exercitam o fuso usam isto para ter um "hoje"
// da organização sem montar o provedor; os testes de fuso (T22 etc.) montam o provedor de verdade.
const pad = (n) => String(n).padStart(2, "0");

export function orgTodayModule() {
  return {
    useOrganizationToday: () => {
      const d = new Date();
      return { today: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, timezone: "America/Sao_Paulo", status: "ready" };
    },
  };
}
