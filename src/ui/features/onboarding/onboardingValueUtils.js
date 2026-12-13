import { parseMoneyInputFor } from "../../money/moneyInput.js";

const MONTHS_SHORT_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

export function parseMoneyInput(value) {
  if (!value) return null;

  const normalized = value
    .toString()
    .trim()
    .replace(/\./g, "")
    .replace(",", ".");

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Valor do onboarding lido na moeda base escolhida (`orgMoeda`, #284): numa
 * organização em US$, "1,500" é 1500. Em R$ (o padrão), `parseMoneyInput` de sempre.
 */
export function parseOnboardingMoney(value, currency) {
  return parseMoneyInputFor(value, currency || "BRL", parseMoneyInput);
}

export function buildOrganizationDescription(orgType) {
  if (orgType === "couple" || orgType === "casal") {
    return "Organizacao de casal criada no onboarding";
  }
  if (orgType === "business" || orgType === "negocio") {
    return "Organizacao de negocio criada no onboarding";
  }
  if (orgType === "personal" || orgType === "outro" || orgType === "other") {
    return "Organizacao pessoal criada no onboarding";
  }
  if (orgType === "familia" || orgType === "family") {
    return "Organizacao familiar criada no onboarding";
  }
  return "Organizacao criada no onboarding";
}

/** `now` = um `Date` civil já decidido pelo chamador (nunca o relógio do aparelho como padrão). */
export function formatLocalIsoDate(now) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDatePtBr(date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatMonthYearPtBr(date) {
  return `${MONTHS_SHORT_PT[date.getMonth()]} ${date.getFullYear()}`;
}

function resolveNextRecurringDate(dayOfMonth, now) {
  const day = Number.parseInt(dayOfMonth, 10) || 5;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), now.getMonth(), day);

  if (next < today) {
    next = new Date(now.getFullYear(), now.getMonth() + 1, day);
  }

  return next;
}

/**
 * `todayYmd` = o dia de hoje no fuso ESCOLHIDO no resumo do cadastro (F-K1; F-F5 sobre o instante e esse fuso).
 * Sem ele não há prévia (nunca o dia do aparelho).
 */
export function buildImmediateRecurringPreview(data, todayYmd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(todayYmd ?? ""))) return null;
  const now = new Date(Number(todayYmd.slice(0, 4)), Number(todayYmd.slice(5, 7)) - 1, Number(todayYmd.slice(8, 10)));
  const value = parseOnboardingMoney(data?.recVal, data?.orgMoeda);
  if (data?.temRec !== "sim" || value == null || value <= 0) return null;

  const day = Number.parseInt(data?.recDia, 10) || 5;
  const nextDate = resolveNextRecurringDate(day, now);

  return {
    id: "onb-rec-1",
    desc: data?.recDesc || "Receita mensal",
    cat: "Renda",
    val: value,
    dia: day,
    ativa: true,
    proximo: formatDatePtBr(nextDate),
    proximoFull: formatDatePtBr(nextDate),
    tipo: "receita",
    metodo: "Pix",
    freq: `Mensal · dia ${day}`,
    inicio: formatMonthYearPtBr(now),
    enc: "Sem data fim",
    pago: false,
    icone: "💼",
    progPct: 0,
    valorTipo: data?.recTipo || "fixo",
  };
}
