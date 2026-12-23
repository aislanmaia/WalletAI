import { formatAdminDate, parseAdminDate } from "./adminDates";

// What the person can do in the app right now, as the API decides it (`access` in
// /v1/admin/users). The panel never infers access from the courtesy date or from
// the block alone: a lapsed courtesy without payment is "Sem acesso".
// Returns { tone, short, why, detail }: `short` is the badge, `why` the reason
// shown next to it, `detail` both together (tooltips).
const SUSPENDED_WHY = {
  payment_pending: "aguardando pagamento",
  past_due: "pagamento em atraso",
  cancelled: "assinatura cancelada",
  expired: "assinatura expirada",
  grace_ended: "parcela anual em atraso há mais de 7 dias",
  period_ended: "o período pago terminou",
  sponsor_inactive: "quem patrocina a conta perdeu o acesso",
};
const PAYMENT_WALL = "Entra, mas só vê a tela de pagamento.";

const result = (tone, short, why) => ({ tone, short, why, detail: why ? `${short}: ${why}` : short });

function lapsedCourtesyEnd(subscription, now) {
  if (!subscription?.courtesy_plan) return null;
  const until = parseAdminDate(subscription.courtesy_until);
  if (!until || Number.isNaN(until.getTime()) || until > now) return null;
  return formatAdminDate(until);
}

export function adminAccess(user, now = new Date()) {
  const access = user?.access;
  const subscription = user?.subscription;
  const blockedOn = user?.blocked_at ? formatAdminDate(user.blocked_at) : null;
  if (!access) {
    // An API without the field: only the block is known for sure.
    return user?.blocked_at ? result("blocked", "Bloqueado", `desde ${blockedOn}`) : result("unknown", "Não informado", null);
  }
  if (access.state === "blocked") {
    return result("blocked", "Bloqueado", blockedOn ? `pelo admin em ${blockedOn}` : "pelo admin");
  }
  if (access.state === "open") {
    const courtesyEnd = subscription?.courtesy_until ? formatAdminDate(subscription.courtesy_until) : null;
    const why = {
      beta: "beta",
      courtesy: courtesyEnd ? `cortesia até ${courtesyEnd}` : "cortesia",
      subscription: "assinatura em dia",
      no_subscription: "sem assinatura própria",
    }[access.reason] || null;
    return result("open", "Liberado", why);
  }
  if (access.state === "suspended") {
    let why = SUSPENDED_WHY[access.reason] || "sem direito ativo";
    const courtesyEnded = access.reason === "payment_pending" ? lapsedCourtesyEnd(subscription, now) : null;
    if (courtesyEnded) why = `cortesia vencida em ${courtesyEnded}, aguardando pagamento`;
    return result("suspended", "Sem acesso", `${why}. ${PAYMENT_WALL}`);
  }
  return result("unknown", "Não verificado", "não foi possível verificar o acesso (assinatura inconsistente)");
}
