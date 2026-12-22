import { useState } from "react";
import { endAdminCourtesy, grantAdminCourtesy } from "../api/admin";
import { handleApiError } from "../api/client";
import { formatAdminDate, parseAdminDate } from "./adminDates";

const MAX_SEATS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const shortDate = (value) => formatAdminDate(value, { day: "2-digit", month: "2-digit" });
const fullDate = (value) => formatAdminDate(value, { day: "2-digit", month: "2-digit", year: "numeric" });
const plural = (count, one, many) => (count === 1 ? one : many);

// Calendar days in São Paulo between today and the end date: the last day reads "vence hoje".
const spDay = (date) => {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(date).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
function daysLeft(until) {
  const end = parseAdminDate(until);
  if (!end) return null;
  return Math.max(0, Math.round((spDay(end) - spDay(new Date())) / DAY_MS));
}

export function consultantSituation(consultant) {
  if (consultant.status === "trial") {
    const days = daysLeft(consultant.courtesy_until);
    const left = days === 0 ? "vence hoje" : `vence em ${days} ${plural(days, "dia", "dias")}`;
    return `Em teste · ${left} (${fullDate(consultant.courtesy_until)})`;
  }
  if (consultant.status === "trial_ended") return `Teste encerrado em ${shortDate(consultant.courtesy_until)}`;
  if (consultant.status === "paid") return "Assinante";
  if (consultant.status === "beta") return "Beta (acesso liberado pelo admin)";
  return "Sem acesso";
}

function ClientsTable({ clients }) {
  if (!clients.length) return <p>Nenhum cliente cadastrado ainda.</p>;
  return <table className="admin-consultant-clients">
    <thead><tr><th>Nome</th><th>Criado em</th><th>Ativou a conta?</th><th>Acesso</th></tr></thead>
    <tbody>{clients.map((client) => <tr key={client.organization_id}>
      <td>{client.owner_name || client.owner_email || client.organization_name || "—"}{client.owner_email && <><br /><small>{client.owner_email}</small></>}</td>
      <td data-label="Criado em">{formatAdminDate(client.created_at, { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
      <td data-label="Ativou a conta?">{client.password_pending ? "Ainda não" : "Sim"}</td>
      <td data-label="Acesso">{client.has_access ? "Ativo" : "Cortado"}</td>
    </tr>)}</tbody>
  </table>;
}

export function AdminConsultant({ userId, consultant, courtesyPlan, onChanged }) {
  const [action, setAction] = useState("");
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [seats, setSeats] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const managed = Boolean(consultant.plan?.startsWith("consultant_"));
  const trial = managed && consultant.status === "trial";
  const canExtend = trial || (managed && (consultant.status === "trial_ended" || consultant.status === "inactive"));
  const free = Math.max(0, consultant.client_seats - consultant.clients_used);
  const ai = consultant.ai;
  const seatsValid = /^\d+$/.test(seats) && Number(seats) >= 1 && Number(seats) <= MAX_SEATS;
  const ready = reason.trim().length >= 3 && (action === "end" || (action === "extend" && !!until && seatsValid) || (action === "seats" && seatsValid));

  function open(next) {
    setAction(next); setReason(""); setUntil(""); setError("");
    setSeats(next === "seats" || next === "extend" ? (consultant.client_seats >= 1 ? String(consultant.client_seats) : "") : "");
  }

  async function submit(event) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true); setError("");
    try {
      if (action === "extend") await grantAdminCourtesy(userId, courtesyPlan || consultant.plan, new Date(`${until}T23:59:59`).toISOString(), reason.trim(), Number(seats));
      if (action === "seats") await grantAdminCourtesy(userId, courtesyPlan, null, reason.trim(), Number(seats));
      if (action === "end") await endAdminCourtesy(userId, reason.trim());
      setAction(""); setReason("");
      await onChanged();
    } catch (nextError) {
      setError(handleApiError(nextError));
    } finally {
      setBusy(false);
    }
  }

  return <section className="admin-detail-card admin-consultant-card" aria-label="Consultora">
    <h2>Consultora</h2>
    <dl>
      <dt>Situação</dt><dd>{consultantSituation(consultant)}</dd>
      <dt>Plano</dt><dd>{consultant.client_seats_source === "courtesy" ? "Consultor (cortesia)" : "Consultor"}</dd>
      <dt>Clientes</dt><dd>{consultant.client_seats >= 1 ? <>{consultant.clients_used} de {consultant.client_seats} {plural(consultant.client_seats, "vaga usada", "vagas usadas")} · {free} {plural(free, "livre", "livres")}</> : <>{consultant.clients_used} {plural(consultant.clients_used, "cliente", "clientes")} · nenhuma vaga ativa</>}{trial && <> <button type="button" className="admin-inline-action" onClick={() => open("seats")}>Mudar vagas</button></>}</dd>
      <dt>IA (este mês)</dt><dd>Avaliações de cliente: {ai.evaluations_used} de {ai.evaluations_limit} · Resumos da carteira: {ai.portfolio_summaries_used} de {ai.portfolio_summaries_limit} · renova em {shortDate(ai.resets_at)}</dd>
    </dl>
    {!consultant.access_active && <p>O acesso dela está desligado: os números acima mostram o que foi liberado.</p>}
    {canExtend && <div className="admin-grant-buttons"><button type="button" onClick={() => open("extend")}>{consultant.status === "inactive" ? "Liberar novo teste" : "Prorrogar"}</button>{trial && <button type="button" onClick={() => open("end")}>Encerrar</button>}</div>}
    {error && <div className="admin-error" role="alert">{error}</div>}
    {action && <form className="admin-access-form" onSubmit={submit}>
      <strong>{action === "extend" ? "Prorrogar o teste" : action === "seats" ? "Mudar vagas de clientes" : "Encerrar o teste"}</strong>
      {action === "extend" && <><label htmlFor="admin-consultant-until">Nova data final</label><input id="admin-consultant-until" type="date" value={until} onChange={(event) => setUntil(event.target.value)} required /></>}
      {(action === "seats" || action === "extend") && <><label htmlFor="admin-consultant-seats">Quantos clientes</label><input id="admin-consultant-seats" type="text" inputMode="numeric" value={seats} onChange={(event) => setSeats(event.target.value.replace(/\D/g, ""))} required />{!seatsValid && <p>Informe de 1 a {MAX_SEATS}.</p>}</>}
      {action === "end" && <p>O acesso dela e dos clientes dela termina agora. Os dados ficam guardados.</p>}
      <label htmlFor="admin-consultant-reason">Motivo</label>
      <textarea id="admin-consultant-reason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={2000} required />
      <div><button type="button" onClick={() => setAction("")}>Cancelar</button><button type="submit" disabled={busy || !ready}>{busy ? "Salvando…" : "Confirmar"}</button></div>
    </form>}
    <h3>Clientes dela</h3>
    <ClientsTable clients={consultant.clients || []} />
  </section>;
}
