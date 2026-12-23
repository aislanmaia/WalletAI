import { formatAdminDate } from "./adminDates";

// What the person can do in the app right now, as the API decides it (`access` in
// /v1/admin/users). The panel never infers access from the courtesy date or from
// the block alone: a lapsed courtesy without payment is "Sem acesso".
const SUSPENDED_DETAIL = {
  payment_pending: "aguardando pagamento",
  past_due: "pagamento em atraso",
  cancelled: "assinatura cancelada",
  expired: "assinatura expirada",
  grace_ended: "parcela anual em atraso há mais de 7 dias",
  period_ended: "o período pago terminou",
  sponsor_inactive: "quem patrocina a conta perdeu o acesso",
};

export function adminAccess(user) {
  const access = user?.access;
  const subscription = user?.subscription;
  if (!access) {
    // An API without the field: only the block is known for sure.
    return user?.blocked_at
      ? { tone: "blocked", short: "Bloqueado", detail: `Bloqueado em ${formatAdminDate(user.blocked_at)}` }
      : { tone: "unknown", short: "Não informado", detail: "Não informado" };
  }
  if (access.state === "blocked") {
    return { tone: "blocked", short: "Bloqueado", detail: `Bloqueado pelo admin em ${formatAdminDate(user.blocked_at)}` };
  }
  if (access.state === "open") {
    const why = {
      beta: "beta",
      courtesy: `cortesia até ${formatAdminDate(subscription?.courtesy_until)}`,
      subscription: "assinatura em dia",
      no_subscription: "sem assinatura própria",
    }[access.reason];
    return { tone: "open", short: "Liberado", detail: why ? `Liberado (${why})` : "Liberado" };
  }
  if (access.state === "suspended") {
    let why = SUSPENDED_DETAIL[access.reason] || "sem direito ativo";
    if (access.reason === "payment_pending" && subscription?.courtesy_plan) {
      why = `cortesia vencida em ${formatAdminDate(subscription.courtesy_until)}, aguardando pagamento`;
    }
    return { tone: "suspended", short: "Sem acesso", detail: `Sem acesso: ${why}. Entra, mas só vê a tela de pagamento.` };
  }
  return { tone: "unknown", short: "Não verificado", detail: "Não foi possível verificar o acesso (assinatura inconsistente)" };
}
