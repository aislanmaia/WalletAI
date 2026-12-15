/**
 * Histórico (B3.5 D53–D54, tabela “Textos de evento”): eventos de E7 intercalados por data com as parcelas pagas de E6
 * (molde de `transferRows.js`). Nenhum valor é recalculado: tudo vem do evento (`amount`, `payload`) ou da transação.
 */
import { isOverdraft } from "../model/revolvingModel.js";
import { fmtDate, fmtEstimate, fmtMoney, localDateOf, ordinal, fmtDayMonth } from "../model/debtFormat.js";

const SOURCE = { bank_app: "app do banco", statement: "extrato", bill: "boleto", support: "atendimento" };
// Autoria (SPEC-consignado §6): quem é consultora aparece como "{nome} · consultoria" em toda linha do histórico.
const who = (a) => (a?.name ? (a.role === "consultant" ? `${a.name} · consultoria` : a.name) : null);
const by = (a) => (who(a) ? `por ${who(a)}` : null);
const join = (...parts) => parts.filter(Boolean).join(" · ");
const payloadMoney = (v, cur) => fmtMoney(v?.amount ? v : v, cur);

const applicationText = (p, pending) => (pending ? "termina antes · a confirmar" : p === "reduce_payment" ? "parcela menor" : "termina antes");

/** Título e detalhe de um evento de E7; `null` para tipo sem texto na SPEC (não aparece). */
export function eventText(event, debt, { original = null, schedule = null, thirdPerson = false } = {}) {
  const cur = debt.currency;
  const p = event.payload ?? {};
  const amount = event.amount ?? p.amount ?? null;
  const author = who(event.recorded_by);
  switch (event.type) {
    case "OPENED": {
      const before = Number(p.installments_paid_before ?? 0);
      const lead = author ? `por ${author}` : null;
      return { title: "Dívida cadastrada", detail: join(lead, before > 0 ? `${before} parcelas já pagas antes do Fincla` : null, p.terms_version != null ? `termos versão ${p.terms_version}` : "termos versão 1") };
    }
    case "BALANCE_OBSERVED": {
      const value = payloadMoney(p.principal_outstanding ?? amount, cur);
      const est = p.estimated ? `o Fincla estimava ${fmtMoney(p.estimated, cur)}` : null;
      return { title: `Saldo do banco informado: ${value}`, detail: join(est, SOURCE[p.source], author ? `anotado por ${author}` : null) };
    }
    case "PAYOFF_QUOTED": {
      const value = payloadMoney(p.amount ?? amount, cur);
      const est = p.estimate_at_the_time ? `o Fincla estimava ${fmtEstimate(p.estimate_at_the_time, { currency: cur })}; o banco pediu ${value}` : null;
      return { title: `Valor para quitar informado: ${value}`, detail: join(est, SOURCE[p.source], by(event.recorded_by)) };
    }
    case "PREPAYMENT_APPLIED": {
      const pending = p.application == null;
      // Cheque especial: não há “reduzir prazo ou parcela”, então nem o título diz “extra” nem o detalhe pede confirmação.
      const od = isOverdraft(debt);
      return { title: `${od ? "Pagamento" : "Pagamento extra"} de ${fmtMoney(amount, cur)}`, detail: join(od ? null : applicationText(p.application, pending), event.movement?.account?.name ? `saiu da ${event.movement.account.name}` : null, by(event.recorded_by)), movementId: event.movement?.id ?? null };
    }
    case "SETTLED": {
      const paid = fmtMoney(amount ?? p.paid, cur);
      const est = p.estimate_at_the_time ? `o Fincla estimava ${fmtEstimate(p.estimate_at_the_time, { currency: cur })}; o banco pediu ${paid}` : null;
      const forgone = p.interest_forgone ? `deixou de pagar ${fmtMoney(p.interest_forgone, cur)} de juros` : null;
      return { title: `Dívida quitada · ${thirdPerson ? "pago" : "você pagou"} ${paid}`, detail: join(est, forgone, event.movement?.account?.name ? `saiu da ${event.movement.account.name}` : null, by(event.recorded_by)), undoSettlement: true };
    }
    case "EVENT_REVERSED": {
      // O valor vem da quitação estornada; os números das parcelas, do cronograma (`to_confirm_seqs` = `seq` da linha).
      // Sem o original carregado (outra página), o valor fica de fora: nada é inventado.
      const paid = original ? original.amount ?? original.payload?.paid ?? null : null;
      const seqs = Array.isArray(p.to_confirm_seqs) ? p.to_confirm_seqs : [];
      const byNumber = new Map((schedule?.rows ?? []).filter((r) => r.seq != null).map((r) => [r.seq, r.number ?? r.seq]));
      const numbers = seqs.map((q) => byNumber.get(q) ?? q).map(ordinal);
      const list = numbers.length > 1 ? `${numbers.slice(0, -1).join(", ")} e ${numbers[numbers.length - 1]}` : numbers[0];
      const detail = join(paid ? `pagamento de ${fmtMoney(paid, cur)} estornado` : null, list ? `${list} a confirmar` : null, by(event.recorded_by));
      return { title: "Quitação desfeita", detail, undoneSettlement: true };
    }
    case "ARCHIVED":
      return { title: "Dívida arquivada", detail: by(event.recorded_by) ?? "" };
    case "METADATA_CHANGED":
      return { title: "Dados editados", detail: by(event.recorded_by) ?? "" };
    default:
      return null;
  }
}

/**
 * Lista do cartão “Histórico”, mais recente em cima. Evento estornado (`reversed`) fica riscado + “desfeita em {data}” (D54);
 * nada some. Parcelas pagas entram como “{n}ª parcela paga” com a transação.
 */
export function historyItems(events, schedule, debt, { thirdPerson = false } = {}) {
  const out = [];
  const all = events ?? [];
  const reversedDay = (ev) => (ev ? localDateOf(ev.recorded_at) ?? ev.effective_date ?? null : null);
  const bySeq = (x, y) => (x.sequence ?? 0) - (y.sequence ?? 0);
  const reverserOf = (e) => (e.reversed ? all.find((x) => x.id === e.reversed_by_event_id) ?? null : null);

  // UM PAGAMENTO, UMA LINHA: os `PREPAYMENT_APPLIED` da mesma movimentação (E20 troca a escolha, desfazer do E20, restauração R-V5)
  // são um extra só. A linha mostra a escolha do último evento vivo; sem nenhum vivo o extra foi desfeito.
  const groups = new Map();
  for (const e of all) {
    if (e.type !== "PREPAYMENT_APPLIED") continue;
    const key = e.movement?.id ?? `event:${e.id}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const grouped = new Set();
  for (const [key, list] of groups) {
    list.sort(bySeq);
    list.forEach((e) => grouped.add(e.id));
    const first = list[0];
    const live = list.filter((e) => !e.reversed);
    const shown = live.at(-1) ?? list.at(-1);
    const text = eventText(shown, debt, { thirdPerson });
    if (!text) continue;
    const undone = live.length === 0;
    const lastReversal = undone ? list.map(reverserOf).filter(Boolean).sort((x, y) => String(reversedDay(x)).localeCompare(String(reversedDay(y)))).at(-1) : null;
    out.push({ key: `m:${key}`, date: first.effective_date, order: first.sequence ?? 0, ...text, reversed: undone, reversedOn: undone ? reversedDay(lastReversal) : null, eventId: shown.id });
  }

  for (const e of all) {
    if (grouped.has(e.id)) continue;
    let original = null;
    if (e.type === "EVENT_REVERSED") {
      original = all.find((t) => t.reversed_by_event_id === e.id) ?? null;
      // “Quitação desfeita” só quando o estornado é a quitação. Com o original numa página ainda não carregada, a linha nasce do
      // próprio estorno quando ele tem a marca de quitação desfeita (parcelas a confirmar); qualquer outro estorno não ganha linha.
      const settlementShaped = Array.isArray(e.payload?.to_confirm_seqs) || Array.isArray(e.payload?.to_confirm_numbers);
      if (original ? original.type !== "SETTLED" : !settlementShaped) continue;
    }
    const text = eventText(e, debt, { original, schedule, thirdPerson });
    if (!text) continue;
    // O BE copia `effective_date` do original no estorno: o dia do estorno é a data LOCAL de `recorded_at` do evento que estornou.
    const date = e.type === "EVENT_REVERSED" ? reversedDay(e) ?? e.effective_date : e.effective_date;
    out.push({ key: `e:${e.id}`, date, order: e.sequence ?? 0, ...text, reversed: Boolean(e.reversed), reversedOn: reversedDay(reverserOf(e)), eventId: e.id });
  }
  for (const row of schedule?.rows ?? []) {
    if (row.kind === "paid_before_group") continue;
    for (const t of row.transactions ?? []) {
      if (!["paid", "partial"].includes(t.status) && row.status !== "paid" && row.status !== "partially_paid") continue;
      const first = (events ?? []).length === 0;
      const conf = t.recorded_by?.name ? ` · confirmada por ${t.recorded_by.name}` : "";
      out.push({
        key: `t:${t.id}`,
        date: t.date,
        order: row.number,
        title: `${ordinal(row.number)} parcela paga`,
        detail: first ? "primeira parcela registrada no Fincla" : `${fmtMoney(t.value, debt.currency)} · baixa no vencimento${conf}`,
        transactionId: t.id,
        reversed: false,
      });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? b.order - a.order : a.date < b.date ? 1 : -1));
}

/**
 * D14: o convite “Confira no app do banco quanto ficou devendo e anote aqui” vale enquanto o último pagamento extra (não estornado)
 * for mais novo que o último saldo informado (`BALANCE_OBSERVED` não estornado; data do saldo ≥ data do extra encerra o convite).
 * Só dos eventos (E7) já carregados; sem eventos, sem convite.
 */
export function inviteBalance(events) {
  const live = (events ?? []).filter((e) => !e.reversed);
  const last = (type) => live.filter((e) => e.type === type).map((e) => e.effective_date).sort().at(-1) ?? null;
  const extra = last("PREPAYMENT_APPLIED");
  if (!extra) return false;
  const balance = last("BALANCE_OBSERVED");
  return !balance || balance < extra;
}

export const reversedLabel = (date) => (date ? `desfeita em ${fmtDate(date)}` : "desfeita");
export { fmtDayMonth };
