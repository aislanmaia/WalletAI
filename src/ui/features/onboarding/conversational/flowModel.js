/**
 * Modelo puro do onboarding conversacional (sem React). Spec: qa/onboarding-SPEC.md §2, §3, §9.
 * Contrato de saída: qa/onboarding-briefings/00-contract.md (`toSubmitData`).
 */
import { moneyInputStatus, parseMoneyInputFor } from "../../../money/moneyInput.js";
import { formatMoneyPlainSpace } from "../../../money/formatMoney.js";

/** Open Finance existe como tela, mas o Fincla não tem a integração: nunca aparece. */
export const OPEN_FINANCE_ENABLED = false;

const BASE_CURRENCY = "BRL";

export const STEPS = Object.freeze(["motive", "account", "card", "income", "goal", "life", "categories", "whatsapp", "done"]);
export const STEP_COUNT = STEPS.length;
/** Passos que "Pular" pode marcar como "Configurar depois". */
export const SKIPPABLE_STEPS = Object.freeze(["account", "card", "income", "goal", "life", "categories", "whatsapp"]);

export const LATER_TEXT = "Configurar depois";
export const NO_GOAL_TEXT = "Sem meta por enquanto";
export const DEFAULT_CATEGORIES_TEXT = "Padrão (ajustar depois)";

/* ─── Mapas UI → API (spec §9) ─────────────────────────────── */

export const MOTIVES = Object.freeze([
  { key: "understand_spending", label: "Entender pra onde vai meu dinheiro" },
  { key: "control_card", label: "Controlar o cartão de crédito" },
  { key: "save_for_goal", label: "Juntar dinheiro para uma meta" },
  { key: "get_out_of_debt", label: "Sair do vermelho" },
  { key: "organize_with_family", label: "Organizar com a família" },
]);

export const ACCOUNT_TYPES = Object.freeze([
  { value: "checking", label: "Corrente" },
  { value: "savings", label: "Poupança" },
  { value: "investment", label: "Investimento" },
  { value: "wallet", label: "Dinheiro em espécie" },
]);

export const CARD_BRANDS = Object.freeze([
  { value: "mastercard", label: "Mastercard" },
  { value: "visa", label: "Visa" },
  { value: "elo", label: "Elo" },
  { value: "other", label: "Outro" },
]);

/** Categorias que já existem no Fincla (ids de `onboardingFlowCategories.js`). */
export const CATEGORY_OPTIONS = Object.freeze([
  { id: "moradia", label: "Moradia" },
  { id: "alimentacao", label: "Alimentação" },
  { id: "transporte", label: "Transporte" },
  { id: "lazer", label: "Lazer" },
  { id: "saude", label: "Saúde" },
  { id: "assinaturas", label: "Assinaturas" },
  { id: "educacao", label: "Educação" },
]);
/** Vêm de fábrica, sem a pessoa precisar contar nada. */
export const FACTORY_CATEGORIES = Object.freeze(["alimentacao", "moradia", "saude", "lazer"]);

/**
 * "O que faz parte da sua vida": a pessoa conta o dia a dia e a Ana monta as categorias.
 * `flow` = reaproveita uma categoria que já existe; `custom` = categoria nova com esse nome.
 */
export const LIFE_OPTIONS = Object.freeze([
  { id: "rent", label: "Aluguel", flow: "moradia" },
  { id: "financing", label: "Financiamento", flow: "moradia" },
  { id: "car", label: "Carro", flow: "transporte" },
  { id: "rideshare", label: "Transporte por app", flow: "transporte" },
  { id: "pet", label: "Pet", custom: "Pet" },
  { id: "kids", label: "Filhos", custom: "Filhos" },
  { id: "gym", label: "Academia", flow: "saude" },
  { id: "streaming", label: "Streaming", flow: "assinaturas" },
  { id: "college", label: "Faculdade", flow: "educacao" },
  { id: "health_plan", label: "Plano de saúde", flow: "saude" },
  { id: "delivery", label: "Delivery", custom: "Delivery" },
  { id: "travel", label: "Viagens", flow: "lazer" },
]);
const LIFE_IDS = new Set(LIFE_OPTIONS.map((o) => o.id));
const customKey = (name) => `c:${name.trim().toLowerCase()}`;

/**
 * As categorias que a Ana monta: o que veio da vida da pessoa (`fromYou`), as de fábrica e as que ela criou.
 * `key` = id da categoria existente, ou `c:<nome>` para uma nova.
 */
export function suggestedCategories(state) {
  const out = [];
  const seen = new Set();
  const add = (key, text, fromYou) => {
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ key, label: text, fromYou, flowId: key.startsWith("c:") ? null : key });
  };
  const flowLabel = (id) => CATEGORY_OPTIONS.find((c) => c.id === id)?.label ?? id;
  for (const id of state.life) {
    const o = LIFE_OPTIONS.find((x) => x.id === id);
    if (!o) continue;
    if (o.flow) add(o.flow, flowLabel(o.flow), true);
    else add(customKey(o.custom), o.custom, true);
  }
  for (const id of FACTORY_CATEGORIES) add(id, flowLabel(id), false);
  for (const name of state.customCategories) add(customKey(name), name, true);
  return out;
}
/** Sugeridas que a pessoa não desligou. */
export const selectedCategories = (state) => suggestedCategories(state).filter((c) => !state.categoriesOff.includes(c.key));

export const GOAL_OPTIONS = Object.freeze([
  "Reserva de emergência",
  "Viagem",
  "Quitar dívidas",
  "Investir todo mês",
]);

/** Prazo da meta em botões; "other" abre mês e ano. */
export const GOAL_TERMS = Object.freeze([
  { value: "6", label: "6 meses" },
  { value: "12", label: "1 ano" },
  { value: "24", label: "2 anos" },
  { value: "60", label: "5 anos" },
  { value: "other", label: "Outra data" },
]);
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const INCOME_DAY_CHIPS = Object.freeze([1, 5, 10, 15, 20]);
export const CLOSING_DAY_CHIPS = Object.freeze([1, 2, 3, 4, 5, 6, 7]);
export const DUE_DAY_CHIPS = Object.freeze([7, 8, 9, 10, 11, 12, 13]);

const MOTIVE_KEYS = new Set(MOTIVES.map((m) => m.key));
const ACCOUNT_TYPE_VALUES = new Set(ACCOUNT_TYPES.map((t) => t.value));
const BRAND_VALUES = new Set(CARD_BRANDS.map((b) => b.value));

/* ─── Estado ───────────────────────────────────────────────── */

/**
 * `today` ("YYYY-MM-DD") é o dia civil no fuso do cadastro (F-H5: nunca o relógio do aparelho direto). Sem ele não há
 * mês corrente: o prazo por "em N meses" fica indefinido e a meta não fecha.
 */
export function initialState(firstName = "", today = null) {
  return {
    step: 0, // índice em STEPS
    today: typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : null,
    firstName: String(firstName ?? "").trim(),
    skipAll: false,
    skipped: {}, // { account: true, ... } = "Configurar depois"
    motives: [], // chaves da API
    account: { name: "", type: "checking", balance: "" },
    // hasCard: null (não respondeu) | true | false ("Não uso cartão" / "Não tenho agora")
    card: { hasCard: null, nickname: "", brand: "", last4: "", closingDay: "", dueDay: "", limit: "" },
    // kind: null | "fixed" | "varies" | "skip"
    income: { kind: null, amount: "", day: "" },
    // none: "Nenhuma por enquanto" (resposta dada). Escolhida uma meta, valor e prazo são obrigatórios.
    // term: chave de GOAL_TERMS; "other" usa otherMonth (1–12) e otherYear.
    goal: { name: "", amount: "", none: false, term: "", otherMonth: "", otherYear: "" },
    life: [], // ids de LIFE_OPTIONS
    customCategories: [], // nomes que a pessoa criou
    categoriesOff: [], // sugeridas que ela desligou
    whatsappActive: false,
  };
}

export const ACTIONS = Object.freeze({
  TOGGLE_MOTIVE: "toggleMotive",
  PATCH_ACCOUNT: "patchAccount",
  PATCH_CARD: "patchCard",
  PATCH_INCOME: "patchIncome",
  PATCH_GOAL: "patchGoal",
  TOGGLE_LIFE: "toggleLife",
  TOGGLE_CATEGORY: "toggleCategory",
  ADD_CATEGORY: "addCategory",
  SET_WHATSAPP_ACTIVE: "setWhatsappActive",
  NEXT: "next",
  BACK: "back",
  SKIP_STEP: "skipStep",
  SKIP_ALL: "skipAll",
  GO_TO: "goTo",
});

const toggle = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

export function reducer(state, action) {
  switch (action.type) {
    case ACTIONS.TOGGLE_MOTIVE: {
      if (!MOTIVE_KEYS.has(action.key)) return state;
      // R1: desmarcar o último motivo não faz nada.
      if (state.motives.length === 1 && state.motives[0] === action.key) return state;
      return { ...state, motives: toggle(state.motives, action.key) };
    }
    case ACTIONS.PATCH_ACCOUNT:
      return { ...state, account: { ...state.account, ...action.patch }, skipped: { ...state.skipped, account: false } };
    case ACTIONS.PATCH_CARD:
      return { ...state, card: { ...state.card, ...action.patch }, skipped: { ...state.skipped, card: false } };
    case ACTIONS.PATCH_INCOME:
      return { ...state, income: { ...state.income, ...action.patch }, skipped: { ...state.skipped, income: false } };
    case ACTIONS.PATCH_GOAL:
      return { ...state, goal: { ...state.goal, ...action.patch }, skipped: { ...state.skipped, goal: false } };
    case ACTIONS.TOGGLE_LIFE: {
      if (!LIFE_IDS.has(action.id)) return state;
      return { ...state, life: toggle(state.life, action.id), skipped: { ...state.skipped, life: false } };
    }
    case ACTIONS.TOGGLE_CATEGORY: {
      if (!suggestedCategories(state).some((c) => c.key === action.key)) return state;
      return { ...state, categoriesOff: toggle(state.categoriesOff, action.key), skipped: { ...state.skipped, categories: false } };
    }
    case ACTIONS.ADD_CATEGORY: {
      const name = String(action.name ?? "").trim().slice(0, 40);
      if (!name) return state;
      const key = customKey(name);
      const exists = suggestedCategories(state).find((c) => c.key === key);
      if (exists) return { ...state, categoriesOff: state.categoriesOff.filter((k) => k !== key) };
      return { ...state, customCategories: [...state.customCategories, name], skipped: { ...state.skipped, categories: false } };
    }
    case ACTIONS.SET_WHATSAPP_ACTIVE:
      return { ...state, whatsappActive: Boolean(action.active), skipped: { ...state.skipped, whatsapp: false } };
    case ACTIONS.NEXT:
      return { ...state, step: Math.min(state.step + 1, STEP_COUNT - 1) };
    case ACTIONS.BACK:
      // Voltar desfaz só a tela; o que já foi preenchido continua no estado.
      return { ...state, step: Math.max(state.step - 1, 0) };
    case ACTIONS.GO_TO: {
      const i = typeof action.step === "string" ? STEPS.indexOf(action.step) : action.step;
      if (!Number.isInteger(i) || i < 0 || i >= STEP_COUNT) return state;
      return { ...state, step: i };
    }
    case ACTIONS.SKIP_STEP: {
      const id = STEPS[state.step];
      if (!SKIPPABLE_STEPS.includes(id)) return state;
      return { ...state, ...(id === "life" ? { life: [] } : {}), skipped: { ...state.skipped, [id]: true }, step: Math.min(state.step + 1, STEP_COUNT - 1) };
    }
    case ACTIONS.SKIP_ALL:
      // R5: "Prefiro configurar por conta própria" vai direto ao passo 7.
      return {
        ...state,
        skipAll: true,
        skipped: { account: true, card: true, income: true, goal: true, life: true, categories: true, whatsapp: true },
        step: STEP_COUNT - 1,
      };
    default:
      return state;
  }
}

/* ─── Validações (R1–R10) ──────────────────────────────────── */

const isDay = (v) => {
  const s = String(v ?? "").trim();
  if (!/^\d{1,2}$/.test(s)) return false;
  const n = Number(s);
  return n >= 1 && n <= 31;
};
const moneyStatus = (v) => moneyInputStatus(v, BASE_CURRENCY);

/** R1 */
export const isMotivesValid = (s) => s.motives.length >= 1;

/** R2: nome, tipo e saldo preenchidos e lidos; saldo vazio ou inválido bloqueia (nunca vira 0). */
export function accountErrors(s) {
  const errors = {};
  if (!s.account.name.trim()) errors.name = "Dê um nome para a conta.";
  if (!ACCOUNT_TYPE_VALUES.has(s.account.type)) errors.type = "Escolha o tipo da conta.";
  if (moneyStatus(s.account.balance) !== "ok") errors.balance = "Informe o saldo atual (use 0,00 se estiver zerada).";
  return errors;
}
export const isAccountValid = (s) => Object.keys(accountErrors(s)).length === 0;

/** Cartão exige apelido, bandeira, 4 dígitos, fechamento e vencimento (R3, R3b); limite é opcional. */
export function cardErrors(s) {
  const c = s.card;
  const errors = {};
  if (!c.nickname.trim()) errors.nickname = "Dê um apelido ao cartão.";
  if (!BRAND_VALUES.has(c.brand)) errors.brand = "Escolha a bandeira.";
  if (!/^\d{4}$/.test(String(c.last4 ?? ""))) errors.last4 = "Informe 4 dígitos (se não souber, use 0000 e corrija depois em Cartões).";
  if (!isDay(c.closingDay)) errors.closingDay = "Dia de fechamento entre 1 e 31.";
  if (!isDay(c.dueDay)) errors.dueDay = "Dia de vencimento entre 1 e 31.";
  const limitStatus = moneyStatus(c.limit);
  if (limitStatus === "invalid") errors.limit = "Confira o limite.";
  return errors;
}
export const isCardValid = (s) => Object.keys(cardErrors(s)).length === 0;

export function incomeErrors(s) {
  const errors = {};
  if (s.income.kind === "fixed") {
    if (moneyStatus(s.income.amount) !== "ok") errors.amount = "Informe o valor que cai por mês.";
    if (!isDay(s.income.day)) errors.day = "Dia entre 1 e 31.";
  }
  return errors;
}
/** Mês corrente do cadastro (`state.today`, no fuso escolhido): índice absoluto ano*12 + mês(0–11); null sem ele. */
const monthIndex = (today) => (today ? Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1 : null);

/** Ano corrente do cadastro (para a lista de anos de "Outra data"); null sem `state.today`. */
export const currentYear = (s) => (s.today ? Number(s.today.slice(0, 4)) : null);

/** Prazo escolhido como índice absoluto de mês, ou null se ainda não dá para saber. */
function goalDeadlineIndex(g, today) {
  if (g.term === "other") {
    const m = Number(g.otherMonth);
    const y = Number(g.otherYear);
    if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(y) || y < 1) return null;
    return y * 12 + (m - 1);
  }
  const n = Number(g.term);
  const current = monthIndex(today);
  return current !== null && g.term && Number.isInteger(n) && n > 0 ? current + n : null;
}

/** Prazo da meta, se escolhido e depois do mês atual: { year, month (1–12), months (até lá) }. */
export function goalDeadline(s) {
  const current = monthIndex(s.today);
  const idx = goalDeadlineIndex(s.goal, s.today);
  if (current === null || idx === null || idx <= current) return null;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1, months: idx - current };
}

/** "dez/2027" */
export const goalDeadlineLabel = (d) => (d ? `${MONTHS_SHORT[d.month - 1]}/${d.year}` : "");

/** Último dia do mês do prazo, "YYYY-MM-DD" (data, sem fuso). */
export const goalDeadlineISO = (d) => {
  const last = new Date(d.year, d.month, 0).getDate();
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
};

/** Quanto guardar por mês até o prazo, arredondado para cima em reais; null se faltar valor ou prazo. */
export function goalMonthly(s) {
  const d = goalDeadline(s);
  if (!d || moneyStatus(s.goal.amount) !== "ok") return null;
  const amount = parseMoneyInputFor(s.goal.amount.trim(), BASE_CURRENCY);
  if (amount === null || !(amount > 0)) return null;
  return { perMonth: Math.ceil(amount / d.months), deadline: d };
}

export const GOAL_AMOUNT_MISSING = "Informe o valor da meta.";

/** Escolhida uma meta, valor e prazo são obrigatórios (R7). */
export function goalErrors(s) {
  const errors = {};
  if (!s.goal.name) return errors;
  const amount = moneyStatus(s.goal.amount);
  if (amount === "invalid") errors.amount = "Confira o valor da meta.";
  else if (amount !== "ok") errors.amount = GOAL_AMOUNT_MISSING;
  else if (!(parseMoneyInputFor(s.goal.amount.trim(), BASE_CURRENCY) > 0)) errors.amount = "Informe um valor maior que zero.";
  if (!s.goal.term) errors.term = "Escolha o prazo.";
  else if (s.goal.term === "other") {
    if (!s.goal.otherMonth || !s.goal.otherYear) errors.deadline = "Escolha o mês e o ano.";
    else if (!goalDeadline(s)) errors.deadline = "Escolha um mês depois deste.";
  } else if (!goalDeadline(s)) errors.term = "Escolha o prazo."; // sem o "hoje" do cadastro não há prazo a gravar
  return errors;
}
/** A etapa da meta foi respondida (escolheu uma ou "Nenhuma por enquanto"). */
export const isGoalAnswered = (s) => Boolean(s.goal.name) || s.goal.none === true;

/** R8: mínimo 1 categoria. */
export const isCategoriesValid = (s) => selectedCategories(s).length >= 1;

/** O passo atual permite avançar com os dados preenchidos? */
export function canAdvance(state) {
  switch (STEPS[state.step]) {
    case "motive":
      return isMotivesValid(state);
    case "account":
      return isAccountValid(state);
    case "card":
      if (state.card.hasCard === false) return true;
      return state.card.hasCard === true && isCardValid(state);
    case "income":
      return state.income.kind !== null && Object.keys(incomeErrors(state)).length === 0;
    case "goal":
      return isGoalAnswered(state) && Object.keys(goalErrors(state)).length === 0;
    case "life":
      return true;
    case "categories":
      return isCategoriesValid(state);
    case "whatsapp":
    case "done":
      return true;
    default:
      return false;
  }
}

/* ─── Derivados: o que foi de fato preenchido ──────────────── */

const accountIncluded = (s) => !s.skipAll && !s.skipped.account && isAccountValid(s);
const cardIncluded = (s) => accountIncluded(s) && !s.skipped.card && s.card.hasCard === true && isCardValid(s);
const incomeIncluded = (s) =>
  !s.skipAll && !s.skipped.income && s.income.kind === "fixed" && Object.keys(incomeErrors(s)).length === 0;
/** A meta só é criada com nome, valor e prazo. */
const goalIncluded = (s) =>
  !s.skipAll &&
  !s.skipped.goal &&
  Boolean(s.goal.name) &&
  Object.keys(goalErrors(s)).length === 0;

/** Texto da meta pronta: "Viagem: R$ 5.000,00 até dez/2027". */
export const goalText = (s) => `${s.goal.name}: ${brl(s.goal.amount)} até ${goalDeadlineLabel(goalDeadline(s))}`;
const categoriesIncluded = (s) => !s.skipAll && !s.skipped.categories && selectedCategories(s).length >= 1;

/* ─── Resumo (passo 7) ─────────────────────────────────────── */

/** Eco de dinheiro digitado: "1500" → "R$ 1.500,00". Ilegível: devolve o texto como foi digitado. */
export const brl = (text) => {
  const raw = String(text ?? "").trim();
  const n = moneyStatus(raw) === "ok" ? parseMoneyInputFor(raw, BASE_CURRENCY) : null;
  return (n !== null && formatMoneyPlainSpace(n, BASE_CURRENCY)) || `R$ ${raw}`;
};
const label = (list, key, prop = "value") => list.find((x) => x[prop] === key)?.label ?? "";

/** Linhas do resumo. `done` = o item foi de fato configurado (R9: pulado nunca vira "criado"). */
export function summaryRows(state) {
  const rows = [];

  if (accountIncluded(state)) {
    const a = state.account;
    rows.push({ key: "account", label: "Conta", value: `${a.name.trim()} · ${label(ACCOUNT_TYPES, a.type)}`, done: true });
  } else rows.push({ key: "account", label: "Conta", value: LATER_TEXT, done: false });

  if (cardIncluded(state)) {
    const c = state.card;
    rows.push({ key: "card", label: "Cartão", value: `${c.nickname.trim()} · final ${c.last4}`, done: true });
  } else rows.push({ key: "card", label: "Cartão", value: LATER_TEXT, done: false });

  if (incomeIncluded(state)) {
    rows.push({ key: "income", label: "Renda", value: `${brl(state.income.amount)} por mês, dia ${Number(state.income.day)}`, done: true });
  } else if (!state.skipAll && !state.skipped.income && state.income.kind === "varies") {
    rows.push({ key: "income", label: "Renda", value: "Renda variável", done: true });
  } else rows.push({ key: "income", label: "Renda", value: LATER_TEXT, done: false });

  if (goalIncluded(state)) {
    rows.push({ key: "goal", label: "Meta", value: goalText(state), done: true });
  } else if (!state.skipAll && !state.skipped.goal && state.goal.none) {
    rows.push({ key: "goal", label: "Meta", value: NO_GOAL_TEXT, done: false });
  } else rows.push({ key: "goal", label: "Meta", value: LATER_TEXT, done: false });

  if (categoriesIncluded(state)) {
    const names = selectedCategories(state).map((c) => c.label);
    rows.push({ key: "categories", label: "Categorias", value: names.join(", "), done: true });
  } else rows.push({ key: "categories", label: "Categorias", value: DEFAULT_CATEGORIES_TEXT, done: false });

  if (!state.skipAll && state.whatsappActive) {
    rows.push({ key: "whatsapp", label: "WhatsApp", value: "Conectado", done: true });
  } else rows.push({ key: "whatsapp", label: "WhatsApp", value: LATER_TEXT, done: false });

  return rows;
}

/* ─── Contrato com a camada B ──────────────────────────────── */

/**
 * `ConversationalOnboardingData` (00-contract.md). Dinheiro segue como o usuário digitou.
 * `timezone` (id IANA do fuso escolhido no resumo, F-K1) vive fora do `state` do fluxo: entra pelo 2º argumento.
 */
export function toSubmitData(state, { timezone } = {}) {
  const account = accountIncluded(state)
    ? { name: state.account.name.trim(), type: state.account.type, balance: state.account.balance.trim() }
    : null;

  const card = cardIncluded(state)
    ? {
        nickname: state.card.nickname.trim(),
        brand: state.card.brand,
        last4: state.card.last4,
        closingDay: Number(state.card.closingDay),
        dueDay: Number(state.card.dueDay),
        limit: moneyStatus(state.card.limit) === "ok" ? state.card.limit.trim() : "",
      }
    : null;

  let income = { kind: "skip" };
  if (!state.skipAll && !state.skipped.income) {
    if (incomeIncluded(state)) {
      income = { kind: "fixed", amount: state.income.amount.trim(), day: Number(state.income.day) };
    } else if (state.income.kind === "varies") {
      income = { kind: "varies" };
    }
  }

  const goal = goalIncluded(state)
    ? { name: state.goal.name, amount: state.goal.amount.trim(), deadline: goalDeadlineISO(goalDeadline(state)) }
    : null;

  return {
    firstName: state.firstName,
    ...(timezone ? { timezone } : {}),
    skipAll: Boolean(state.skipAll),
    motives: state.motives.filter((k) => MOTIVE_KEYS.has(k)),
    account,
    card,
    income,
    goal,
    categories: categoriesIncluded(state) ? selectedCategories(state).map(({ key, label: name, flowId }) => ({ key, name, flowId })) : [],
  };
}

/** Rótulo do contador do cabeçalho: "n/9" ou "Pronto". */
export function stepCounterLabel(step) {
  return step >= STEP_COUNT ? "Pronto" : `${step}/${STEP_COUNT}`;
}

const INVITE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** E-mail do convite da tela final: "empty" (nada digitado), "ok" ou "invalid". */
export const inviteEmailStatus = (text) => {
  const raw = String(text ?? "").trim();
  if (!raw) return "empty";
  return INVITE_EMAIL_RE.test(raw) ? "ok" : "invalid";
};
