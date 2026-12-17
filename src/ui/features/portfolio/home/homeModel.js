/**
 * Regras da tela Meus Investimentos (SPEC-telas B1 §3 e B2 §3), em funções puras. Nenhuma conta de dinheiro (Q-C18):
 * o servidor entrega ganho, percentual, soma e motivo; aqui só se escolhe o texto, a ordem e o que aparece.
 * Ausência nunca vira zero (R-G1); nenhuma frase põe artigo antes do nome de uma instituição (O5).
 */
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { plural } from "../../../plural.js";
import { ABSENT, fmtDate, fmtDaysAgo, fmtMoney, monthName, signOf } from "../model/portfolioFormat.js";
import { CLASS_LABEL } from "../shared/ClassBar.jsx";

// ---------------------------------------------------------------- estado da tela (B2 §5, R-V1)

/**
 * O estado que a tela desenha: `loading`, `error`, `empty` ou `active`. Erro vence tudo (nunca vira Vazio) e sem leitura
 * ainda é carregando; o Vazio só existe com `state = "empty"` de uma leitura bem-sucedida. Revisita (`isRefreshing`)
 * continua mostrando o dado antigo da mesma organização.
 */
export function homeState({ status, data }) {
  if (status === "error") return "error";
  if (status !== "ready" || !data) return "loading";
  return data.state === "empty" ? "empty" : "active";
}

// ---------------------------------------------------------------- rótulos

export const SORT_OPTIONS = Object.freeze([
  { value: "value", label: "maior valor primeiro" },
  { value: "name", label: "nome" },
  { value: "oldest_check", label: "conferida há mais tempo" },
]);

/** “ordem: {x}” (Q-B1-11); ordem desconhecida cai na padrão. */
export const sortLabel = (sort) => (SORT_OPTIONS.find((option) => option.value === sort) ?? SORT_OPTIONS[0]).label;

const CURRENCY_WORD = Object.freeze({ BRL: "reais", USD: "dólar", EUR: "euros" });
/** A moeda por extenso (“reais”, “dólar”); sem texto próprio, o nome do registro. */
export const currencyWord = (code) => CURRENCY_WORD[code] ?? currencyInfo(code).name;

const MONTH_ABBR = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
/** “2026-11” → “nov.” (celular e linhas do mês em andamento); ausente `null`. */
export function monthAbbr(ym) {
  const m = typeof ym === "string" ? /^(\d{4})-(\d{2})/.exec(ym) : null;
  return (m && MONTH_ABBR[Number(m[2]) - 1]) || null;
}

/** R-I12: a moeda base primeiro, as outras na ordem do servidor. Não muda a entrada. */
export function orderBreakdowns(classes, baseCurrency) {
  const list = Array.isArray(classes) ? classes : [];
  return [...list.filter((c) => c.currency === baseCurrency), ...list.filter((c) => c.currency !== baseCurrency)];
}

/**
 * I14 × I18: com dinheiro parado a soma da barra é menor que o total da moeda, então o título diz “na barra, por classe”;
 * sem parado a barra é o total e o título é só a soma.
 */
export function barTitle(breakdown) {
  if (!breakdown) return null;
  const hasIdle = signOf(breakdown.idle_cash?.total) > 0;
  const head = `Em ${currencyWord(breakdown.currency)} · ${fmtMoney(breakdown.bar_total)}`;
  return hasIdle ? `${head} na barra, por classe` : head;
}

/** I16 [final 16/12 L11]: o que entra em cada classe, uma linha por classe presente na barra (o ⓘ ao lado de “Em reais · …”). */
const CLASS_TIPS = Object.freeze({
  fixed_income: "Renda fixa: CDB, LCI, LCA, Tesouro Direto e debêntures; rende a taxa combinada na aplicação.",
  equity: "Renda variável: ações, fundos imobiliários e ETFs; o valor sobe e desce com o mercado.",
  fund: "Fundos: fundos de investimento e previdência; quem decide onde aplicar é o gestor do fundo.",
  crypto: "Cripto: bitcoin e outras moedas digitais; o valor sobe e desce muito.",
  other: "Outros: o que não cabe nas outras classes, como COE e ouro.",
  unspecified: "Sem detalhe: valor que você ainda não contou o que é.",
});

export function classTip(breakdown) {
  return (breakdown?.segments ?? []).map((segment) => CLASS_TIPS[segment.asset_class]).filter(Boolean).join("\n");
}

const baseCurrencyOf = (data) => data?.totals?.consolidation?.target_currency ?? data?.totals?.by_currency?.[0]?.currency ?? null;
const baseEntry = (entries, base) => entries?.find((e) => e.currency === base) ?? entries?.[0] ?? null;

// ---------------------------------------------------------------- Rendeu em {mês} (R-I6, I21–I23, I22b)

/**
 * O bloco “Rendeu em {mês}”. `kind`: `in_progress` (mês em andamento: nunca soma parcial), `known` (há ganho na moeda base)
 * ou `unknown` (“—” + motivo). `others` = as outras moedas, cada uma com o ganho ou, sem ele, “Sem conferência em {mês}:” e quem falta.
 */
export function monthBlock(data) {
  const progress = data?.month_in_progress;
  if (progress) {
    const month = monthName(progress.month) ?? "";
    const n = progress.missing_count ?? progress.missing?.length ?? 0;
    return {
      kind: "in_progress",
      text: n === 1 ? `Falta 1 instituição para calcular ${month}` : `Faltam ${n} instituições para calcular ${month}`,
      button: "Conferir agora",
      missing: progress.missing ?? [],
    };
  }
  const last = data?.last_month;
  const entries = last?.by_currency ?? [];
  const base = baseCurrencyOf(data);
  const main = baseEntry(entries, base);
  const month = monthName(last?.month);
  const label = last ? `Rendeu em ${month ?? ""}${last.through ? ` · até ${fmtDate(last.through, data.today)}` : ""}`.trim() : "Rendeu no mês";
  const others = entries
    .filter((e) => e !== main)
    .map((e) => {
      const missingNames = (e.missing ?? []).map((m) => m.name);
      const missingMonth = monthName(e.reason?.params?.month ?? last?.month);
      return {
        currency: e.currency,
        word: currencyWord(e.currency),
        gain: e.gain ?? null,
        percent: e.percent ?? null,
        reason: e.reason ?? null,
        missingText: missingNames.length && missingMonth ? `Sem conferência em ${missingMonth}:` : null,
        missingNames,
      };
    });
  const known = signOf(main?.gain) != null;
  return {
    kind: known ? "known" : "unknown",
    label,
    month: last?.month ?? null,
    gain: known ? main.gain : null,
    percent: known ? (main.percent ?? null) : null,
    reason: main?.reason ?? null,
    others,
  };
}

// ---------------------------------------------------------------- Rendeu no ano (R-I7, I24–I29, Q-B1-1, Q-B1-6)

/** Q-B1-6: um ⓘ só, com a fórmula e o exemplo, nos dois estados. */
const YEAR_TIP = "Ganho = valor de hoje − valor da 1ª conferência − o que você colocou. Exemplo: tinha R$ 50.000,00, colocou R$ 12.000,00 e hoje vale R$ 67.000,00 → ganhou R$ 5.000,00, não ‘rendeu 34%’.";

const sinceOf = (data, base) => baseEntry(data?.year?.by_currency, base)?.since ?? null;

/** Os trechos da pergunta que falta e o botão (R-I7, Q-B1-1): 1 → a pergunta inteira; 2+ → a contagem e “Responder”. */
function answerPrompt(missing) {
  if (!missing.length) return { question: null, button: null };
  if (missing.length === 1) {
    const [only] = missing;
    const month = monthName(only.month) ?? "";
    return {
      question: { lead: "Falta uma resposta — ", strong: `${only.short_name ?? only.name}, ${month}: você colocou ou tirou dinheiro?` },
      button: { label: `Responder sobre ${month} (${only.short_name ?? only.name})`, queue: missing },
    };
  }
  return { question: { lead: "", strong: `Faltam ${missing.length} respostas sobre dinheiro colocado ou tirado` }, button: { label: "Responder", queue: missing } };
}

/**
 * O bloco “Rendeu no ano”/“Rendeu desde {dd/mm}”. Quando a corrente está quebrada (`gain` null): “—”, a pergunta que falta,
 * o botão e as partes já calculadas (por instituição, na ordem da lista; o dólar em linha própria). Nunca soma parcial.
 */
export function yearBlock(data, institutions) {
  const base = baseCurrencyOf(data);
  const entries = data?.year?.by_currency ?? [];
  const main = baseEntry(entries, base);
  const since = main?.since ?? null;
  const label = since ? `Rendeu desde ${fmtDate(since, data?.today)}` : "Rendeu no ano";
  const known = signOf(main?.gain) != null;
  if (known) return { kind: "known", label, tip: YEAR_TIP, gain: main.gain, percent: main.percent ?? null, reason: null, question: null, button: null, knownParts: [], foreign: [] };

  const missing = main?.missing_answers ?? [];
  const order = (institutions ?? []).map((i) => i.account_id);
  const rank = (part) => { const at = order.indexOf(part.account_id); return at < 0 ? order.length : at; };
  const knownParts = [...(main?.known_parts ?? [])]
    .sort((a, b) => rank(a) - rank(b))
    .map((part) => ({ account_id: part.account_id, name: part.short_name ?? part.name, gain: part.gain }));
  const foreign = entries
    .filter((e) => e !== main && signOf(e.gain) != null)
    .map((e) => ({ currency: e.currency, word: currencyWord(e.currency), gain: e.gain, percent: e.percent ?? null, until: e.until ?? null }));
  return { kind: "unknown", label, tip: YEAR_TIP, gain: null, percent: null, reason: main?.reason ?? null, ...answerPrompt(missing), knownParts, foreign };
}

// ---------------------------------------------------------------- Você colocou no ano (R-I8, I30–I32)

/**
 * O bloco “Você colocou no ano”/“Você colocou desde {dd/mm}”. Valor conhecido (inclusive negativo ou zero) é dado;
 * desconhecido é “—” + o que se sabe: o conhecido, o que entrou desde a conferência, quem falta e as outras moedas.
 */
export function newMoneyBlock(data) {
  const base = baseCurrencyOf(data);
  const entry = baseEntry(data?.new_money_year?.by_currency, base);
  const since = sinceOf(data, base);
  const label = since ? `Você colocou desde ${fmtDate(since, data?.today)}` : "Você colocou no ano";
  const tip = `Quanto saiu do seu bolso para os investimentos (entradas menos saídas), ${since ? `desde ${fmtDate(since, data?.today)}` : "no ano"}.`;
  const amount = entry?.amount ?? null;
  if (signOf(amount) != null) return { kind: "known", label, tip, amount, negative: signOf(amount) < 0 };

  const pending = signOf(entry?.includes_pending) > 0 ? { amount: entry.includes_pending, since: entry.includes_pending_since } : null;
  const foreign = (data?.new_money_year?.by_currency ?? [])
    .filter((e) => e !== entry && signOf(e.amount) != null)
    .map((e) => ({ currency: e.currency, word: currencyWord(e.currency), amount: e.amount, until: e.until ?? null }));
  return {
    kind: "unknown",
    label,
    tip,
    amount: null,
    known: entry?.known_amount ?? null,
    pending,
    missing: (entry?.missing_answers ?? []).map((m) => ({ month: monthName(m.month) ?? "", name: m.short_name ?? m.name })),
    foreign,
  };
}

// ---------------------------------------------------------------- linha da instituição (R-I13, R-I18, R-I21, Q-B1-16)

const KIND_LABEL = Object.freeze({ retirement: "previdência", crypto: "cripto" });

const quantityText = (quantity, unit) => {
  const n = Number(quantity);
  const shown = Number.isFinite(n) ? n.toLocaleString("pt-BR", { maximumFractionDigits: 8 }) : quantity;
  return `${shown} ${unit}`.trim();
};

/**
 * R-I21: subtítulo por partes “ · ”: (1) tipo de lugar só quando informa (previdência, cripto); (2) só cadastro rápido →
 * “só o valor total”, senão os nomes (até 4, como vieram); (3) quantidade de cripto. Sem nada, vazio.
 */
export function institutionSubtitle(inst) {
  const hint = inst?.subtitle_hint ?? {};
  const crypto = hint.crypto_quantity ? quantityText(hint.crypto_quantity.quantity, hint.crypto_quantity.unit) : "";
  const listed = (inst?.position_names ?? []).slice(0, 4).filter((name) => !(crypto && crypto.includes(name)));
  const names = hint.only_quick_split ? "só o valor total" : listed.join(", ");
  const kind = KIND_LABEL[inst?.kind] ?? "";
  // F33: um trecho igual (sem caixa nem acento) a outro já mostrado sai; o ticker sai quando a quantidade já o traz.
  const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const seen = new Set();
  const parts = [kind, names, crypto].filter((part) => {
    if (!part || seen.has(plain(part))) return false;
    seen.add(plain(part));
    return true;
  });
  return parts.join(" · ");
}

/**
 * R-I13: os selos âmbar da linha, um por motivo e nesta ordem: parado sem detalhe, mês sem resposta, sem detalhe, falta
 * conferir. `action: "idle"` = o selo abre “O que tem aqui?”. Parado sem valor positivo não vira selo.
 */
export function institutionSeals(inst) {
  const flags = inst?.flags ?? [];
  const seals = [];
  if (flags.includes("idle_cash") && signOf(inst.idle_cash) > 0) {
    seals.push({ kind: "idle", label: `${fmtMoney(inst.idle_cash)} sem detalhe · o que tem aqui?`, action: "idle" });
  }
  if (flags.includes("missing_answer")) {
    for (const answer of inst.missing_answers ?? []) {
      seals.push({ kind: "missing_answer", label: `${monthName(answer.month) ?? ""} sem resposta`.trim(), action: null });
    }
  }
  if (flags.includes("unspecified")) seals.push({ kind: "unspecified", label: "sem detalhe", action: null });
  if (flags.includes("stale")) seals.push({ kind: "stale", label: "falta conferir", action: null });
  return seals;
}

const signedWithSpace = (money) => {
  const sign = signOf(money);
  if (!sign) return null;
  const text = fmtMoney({ ...money, amount: String(money.amount).replace(/^-/, "") });
  return `${sign > 0 ? "+" : "−"} ${text}`;
};

/**
 * A coluna Conferido: “30/11 · há 15 dias” e, se entrou dinheiro depois, “+ R$ 1.000,00 em 05/12”. Nunca conferida:
 * “ainda não conferida” (Q-B1-16), mesmo com dinheiro novo.
 */
export function checkedColumn(inst, today) {
  const pending = inst?.pending_new_money;
  const extra = pending ? signedWithSpace(pending.amount) : null;
  const extraOn = extra ? fmtDate(pending.since, today) : null;
  const check = inst?.last_check;
  if (!check) return { kind: "never", text: "ainda não conferida", extra, extraOn };
  const age = fmtDaysAgo(check.checked_on, today);
  const date = fmtDate(check.checked_on, today);
  return { kind: "checked", text: age ? `${date} · ${age}` : date, extra, extraOn };
}

/**
 * I-M17/I-M18 (celular): a 2ª linha da instituição. Tipo de lugar (previdência, cripto) quando informa; os selos que pedem ação
 * (sem detalhe, mês sem resposta, falta conferir) em linha; a idade da conferência (“há 15 dias”, com “conferido” só quando
 * não há nada antes dela; sem a idade quando falta resposta de um mês); e o “+ R$ …” do dinheiro novo. O selo do parado
 * (`idle`) vai numa linha própria. Os nomes dos investimentos ficam só no computador (a SPEC não os põe aqui).
 */
export function mobileRowMeta(inst, today) {
  const seals = institutionSeals(inst);
  const lead = seals.filter((seal) => seal.kind !== "idle");
  const kindWord = KIND_LABEL[inst?.kind] ?? "";
  const checked = checkedColumn(inst, today);
  const ago = checked.kind === "checked" ? checked.text.split(" · ").slice(1).join(" · ") : "";
  const missing = lead.some((seal) => seal.kind === "missing_answer");
  const age = !ago || missing ? "" : kindWord || lead.length ? ago : `conferido ${ago}`;
  return { kindWord, seals: lead, idleSeals: seals.filter((seal) => seal.kind === "idle"), age, never: checked.kind === "never" ? checked.text : null, extra: checked.extra };
}

/**
 * R-I18: o rendeu da linha (`last_month` da instituição). Sem ganho, `known: false` (“sem dados para calcular”, nunca zero).
 * Com mês em andamento a linha leva o próprio mês abreviado.
 */
export function rowGain(inst, { inProgress }) {
  const last = inst?.last_month ?? null;
  const known = signOf(last?.gain) != null;
  return {
    known,
    gain: known ? last.gain : null,
    percent: known ? (last.percent ?? null) : null,
    reason: last?.reason ?? null,
    month: inProgress ? monthAbbr(last?.month) : null,
  };
}

/**
 * O parado de E1 chega com o nome inteiro (`name`); a frase da tela usa o curto (“em XP ainda sem detalhe”, O5). Põe o
 * `short_name` da instituição em cada item de `idle_cash.by_institution`; sem instituição conhecida, o item segue como veio.
 */
export function idleWithShortNames(breakdown, institutions) {
  const idle = breakdown?.idle_cash;
  if (!idle?.by_institution) return idle ?? null;
  const shortNames = new Map((institutions ?? []).map((i) => [i.account_id, i.short_name]));
  return { ...idle, by_institution: idle.by_institution.map((item) => ({ ...item, short_name: item.short_name ?? shortNames.get(item.account_id) ?? item.name })) };
}

// ---------------------------------------------------------------- filtro por classe (R-I16, I53, I54)

/** O texto de idade da meta do I54: “conferido há 15 dias”, “conferido hoje”. */
const checkedAge = (iso, today) => {
  const age = fmtDaysAgo(iso, today);
  return age ? `conferido ${age}` : null;
};

/**
 * O que a lista mostra com um filtro de classe ligado: etiqueta, “n investimentos · soma” e as linhas. “Sem detalhe” lista as
 * instituições (balde) e abre a conta; as outras abrem o investimento. Classe que sumiu da leitura → `null` (sem filtro).
 */
export function filterView(data, key) {
  if (!key) return null;
  const breakdown = (data?.classes_by_currency ?? []).find((b) => b.currency === key.currency);
  const segment = breakdown?.segments?.find((s) => s.asset_class === key.assetClass);
  if (!segment) return null;
  const unspecified = key.assetClass === "unspecified";
  const rows = (segment.positions ?? []).map((position) => {
    const bucket = position.is_bucket === true;
    const where = position.institution_short_name ?? position.institution_name ?? null;
    const parts = bucket
      ? ["valor sem detalhe", checkedAge(position.valued_on, data.today)]
      : [where, position.maturity_on ? `vence ${fmtDate(position.maturity_on, data.today)}` : null, checkedAge(position.valued_on, data.today)];
    return {
      id: position.position_id,
      name: bucket ? (where ?? position.name) : position.name,
      meta: parts.filter(Boolean).join(" · "),
      value: position.value,
      target: bucket && position.account_id ? `/accounts/${position.account_id}` : `/investments/${position.position_id}`,
    };
  });
  const count = unspecified ? rows.length : (segment.position_count ?? rows.length);
  const noun = unspecified ? plural(count, "instituição", "instituições") : plural(count, "investimento", "investimentos");
  return { label: CLASS_LABEL[key.assetClass] ?? CLASS_LABEL.unspecified, summary: `${noun} · ${fmtMoney(segment.value)}`, rows };
}

// ---------------------------------------------------------------- avisos e convite

/** Para onde o aviso leva: investimento (B6) ou conta (B4). Sem alvo, `null`. */
export function alertTarget(alert) {
  const target = alert?.open_target;
  if (!target?.id) return null;
  return target.type === "position" ? `/investments/${target.id}` : `/accounts/${target.id}`;
}

const INVITE_TITLE = Object.freeze({
  maturity_alert: "Receba um aviso 30 dias antes de cada vencimento",
  return_per_investment: "Veja quanto rende cada investimento",
});

/** R-I15: o convite em trechos (valor e nome em negrito, sem artigo antes da instituição); sem convite, `null`. */
export function inviteCopy(invite) {
  if (!invite) return null;
  const name = invite.account_short_name ?? invite.account_name;
  return {
    title: INVITE_TITLE[invite.reward] ?? INVITE_TITLE.maturity_alert,
    lead: "É só contar o que são os ",
    amount: fmtMoney(invite.amount),
    mid: " sem detalhe em ",
    name,
    tail: ".",
    primary: `Contar o que tem em ${name}`,
    target: `/investments/idle/${invite.account_id}`,
  };
}

export { ABSENT };
