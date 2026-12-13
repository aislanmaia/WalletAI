import {
  createCreditCard,
  createOrganization,
  createOrganizationInvitations,
  createRecurringSeries,
  formatOnboardingApiError,
  getMyOrganizations,
  listRecurringSeries,
  listTags,
  updateMyProfile,
  updateOrganization,
  updateTag,
} from "../../data/onboardingAdapter";
import { buildCreateCreditCardPayload } from "../../data/creditCardsAdapter.js";
import {
  buildOrganizationDescription,
  parseOnboardingMoney,
} from "./onboardingValueUtils.js";
import { userTodayYmd } from "../../time/useUserToday.js";
import { currencyUsesDotDecimal, moneyInputStatus } from "../../money/moneyInput.js";
import { ONBOARDING_FLOW_LEGACY_ICON_KEYS, ONBOARDING_FLOW_TO_ICON_KEY } from "../../data/onboardingFlowCategories.js";

function normalizeText(value) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/** Fallback por nome (EN/PT) se `icon_key` não bater. */
const ONBOARDING_FLOW_NAME_KEYS = {
  negocios: ["business", "negocios", "negócios", "work"],
};

function collectOrderedFlowIds(categoryIds) {
  const ordered = [];
  const seen = new Set();
  for (const flowId of categoryIds ?? []) {
    if (!flowId || seen.has(flowId)) continue;
    seen.add(flowId);
    ordered.push(flowId);
  }
  return ordered;
}

function findExistingTagForFlow(tags, flowId) {
  const iconKey = ONBOARDING_FLOW_TO_ICON_KEY[flowId];
  if (iconKey) {
    const byIcon = tags.find((t) => t.icon_key === iconKey);
    if (byIcon) return byIcon;
    const legacy = ONBOARDING_FLOW_LEGACY_ICON_KEYS[flowId] ?? [];
    const byLegacy = tags.find((t) => legacy.includes(t.icon_key));
    if (byLegacy) return byLegacy;
  }
  const nameKeys = ONBOARDING_FLOW_NAME_KEYS[flowId];
  if (nameKeys?.length) {
    for (const t of tags) {
      const n = normalizeText(t.name);
      if (nameKeys.some((k) => n === normalizeText(k))) return t;
    }
  }
  return null;
}

export async function persistOnboardingCategories(categoryIds, loadCategoryTags) {
  const flowIds = collectOrderedFlowIds(categoryIds);
  if (!flowIds.length) return;

  const tags = await loadCategoryTags();

  let index = 0;
  const keptIds = new Set();
  for (const flowId of flowIds) {
    const existing = findExistingTagForFlow(tags, flowId);
    if (!existing?.id) continue;
    keptIds.add(existing.id);

    await updateTag(existing.id, {
      name: existing.name,
      tag_type_id: existing.tag_type.id,
      color: existing.color,
      icon_key: existing.icon_key ?? null,
      parent_category_tag_id: existing.parent_category_tag_id ?? null,
      sort_order: index,
      is_onboarding_highlight: true,
    });
    index += 1;
  }
  await unhighlightDeselectedSystemCategories(tags, keptIds);
}

const CUSTOM_CATEGORY_COLORS = ["#2563EB", "#7C3AED", "#D97706", "#DC2626", "#059669", "#0891B2"];

/**
 * Categorias que a Ana montou (passo "vida" + sugeridas): as que já existem ganham destaque; as novas são criadas.
 * `picks`: [{ name, flowId | null }]. `createCategoryTag(data)` já vem com a organização.
 */
export async function persistOnboardingCategoryPicks(picks, loadCategoryTags, createCategoryTag) {
  if (!picks?.length) return;
  const tags = await loadCategoryTags();
  let index = 0;
  let colorIndex = 0;
  const keptIds = new Set();
  for (const pick of picks) {
    const existing = pick.flowId
      ? findExistingTagForFlow(tags, pick.flowId)
      : tags.find((t) => normalizeText(t.name) === normalizeText(pick.name));
    if (existing?.id) {
      await updateTag(existing.id, {
        name: existing.name,
        tag_type_id: existing.tag_type.id,
        color: existing.color,
        icon_key: existing.icon_key ?? null,
        parent_category_tag_id: existing.parent_category_tag_id ?? null,
        sort_order: index,
        is_onboarding_highlight: true,
      });
      keptIds.add(existing.id);
      index += 1;
      continue;
    }
    const tagTypeId = tags.find((t) => t.tag_type?.id)?.tag_type.id;
    if (pick.flowId || !tagTypeId) continue;
    await createCategoryTag({
      name: pick.name,
      tag_type_id: tagTypeId,
      color: CUSTOM_CATEGORY_COLORS[colorIndex % CUSTOM_CATEGORY_COLORS.length],
      sort_order: index,
      is_onboarding_highlight: true,
      allowed_transaction_types: ["expense"],
    });
    colorIndex += 1;
    index += 1;
  }
  await unhighlightDeselectedSystemCategories(tags, keptIds);
}

/**
 * A organização já nasce com as categorias do sistema em destaque (moradia, alimentação, lazer…).
 * Quem a pessoa tirou na escolha deixa de ser destaque, senão desmarcar não teria efeito algum.
 * Só mexe nas categorias que o onboarding conhece; as demais (renda, serviços…) ficam como estão.
 */
async function unhighlightDeselectedSystemCategories(tags, keptIds) {
  for (const flowId of Object.keys(ONBOARDING_FLOW_TO_ICON_KEY)) {
    if (!ONBOARDING_FLOW_TO_ICON_KEY[flowId]) continue;
    const tag = findExistingTagForFlow(tags, flowId);
    if (!tag?.id || keptIds.has(tag.id) || tag.is_onboarding_highlight !== true) continue;
    await updateTag(tag.id, {
      name: tag.name,
      tag_type_id: tag.tag_type.id,
      color: tag.color,
      icon_key: tag.icon_key ?? null,
      parent_category_tag_id: tag.parent_category_tag_id ?? null,
      sort_order: tag.sort_order ?? 0,
      is_onboarding_highlight: false,
    });
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;

function collectInvitationEmails(data) {
  const raw = (data?.membros ?? [])
    .map((member) => member?.trim())
    .filter(Boolean);
  const unique = [...new Set(raw.map((e) => e.toLowerCase()))];
  return unique.filter((e) => EMAIL_RE.test(e));
}

// §3.6 (U): o dia sugerido é o do fuso escolhido no cadastro (sem ele, o padrão America/Sao_Paulo), nunca o do aparelho.
function buildRecurringStartDate(data) {
  return userTodayYmd({ now: new Date(), userTimezone: data?.timezone ?? null });
}

function buildOnboardingRecurringPayload(data) {
  const value = parseOnboardingMoney(data?.recVal, data?.orgMoeda);
  if (data?.temRec !== "sim" || value == null || value <= 0) return null;

  return {
    type: "income",
    description: data?.recDesc?.trim() || "Receita mensal",
    value,
    payment_method: "pix",
    frequency: "monthly",
    start_date: buildRecurringStartDate(data),
    day_of_month: Number.parseInt(data?.recDia, 10) || 5,
    value_kind: "exact",
    category: "Receita",
  };
}

/**
 * Últimos 4 dígitos informados no passo de cartão, normalizados.
 *
 * O backend exige EXATAMENTE 4 dígitos (`CreateCreditCardRequest.last4`,
 * `min_length=4`). Enquanto este builder mandava `""` fixo, todo onboarding
 * com cartão morria em 422 e derrubava o fluxo inteiro.
 */
function onboardingCardLast4(data) {
  return String(data?.card4 ?? "").replace(/\D/g, "").slice(-4);
}

function buildOnboardingCreditCardPayload(data, organizationId) {
  if (data?.temCartao !== "sim" || !data?.cardNome?.trim()) return null;

  const last4 = onboardingCardLast4(data);
  // Sem os 4 dígitos não dá para criar o cartão. Preferimos não criar (o
  // usuário cadastra depois em Cartões) a inventar "0000" no banco dele.
  if (last4.length !== 4) return null;

  return buildCreateCreditCardPayload({
    organizationId,
    brand: data.cardNome.trim(),
    displayName: data.cardNome.trim(),
    last4Digits: last4,
    // Moeda de ponto decimal: o número já lido (#284) passa direto pelo builder.
    // Em R$, o texto vai como sempre, para o parser do builder.
    limitInput: currencyUsesDotDecimal(data.orgMoeda)
      ? (parseOnboardingMoney(data.cardLim, data.orgMoeda) ?? "")
      : data.cardLim || "",
    dueDay: data.cardVenc || "",
    closingDay: data.cardFech || "",
  });
}

/**
 * Organização a usar nesta submissão.
 *
 * O onboarding é uma sequência de chamadas independentes (org → receita →
 * cartão → categorias → convites → perfil) e não existe transação que
 * abranja todas. Quando um passo do meio falhava, o usuário clicava de novo
 * e a org anterior virava lixo: um usuário chegou a acumular 4 orgs
 * idênticas em produção. Enquanto `onboarding_completed` é falso, qualquer
 * org da qual ele já é owner só pode ter vindo de uma tentativa anterior —
 * então reusamos a mais recente em vez de criar outra.
 */
export async function resolveOnboardingOrganization(createPayload) {
  let existing = null;
  try {
    const response = await getMyOrganizations();
    const owned = (response?.organizations ?? [])
      .filter((entry) => entry?.membership?.role === "owner" && entry?.organization?.id);
    if (owned.length) {
      existing = owned
        .slice()
        .sort((a, b) =>
          String(a.organization.created_at ?? "").localeCompare(
            String(b.organization.created_at ?? ""),
          ),
        )
        .at(-1).organization;
    }
  } catch {
    // Não conseguir listar não pode impedir o onboarding — segue criando.
    existing = null;
  }

  if (!existing) {
    const created = await createOrganization(createPayload);
    return { organization: created.organization, reused: false };
  }

  // Reaproveita, mas com as respostas desta tentativa (ele pode ter mudado
  // o nome ou o tipo antes de tentar de novo).
  const patch = {
    name: createPayload.name,
    description: createPayload.description,
  };
  if (createPayload.org_type) patch.org_type = createPayload.org_type;
  if (createPayload.monthly_income != null) {
    patch.monthly_income = createPayload.monthly_income;
  }
  try {
    const updated = await updateOrganization(existing.id, patch);
    return { organization: updated?.id ? updated : { ...existing, ...patch }, reused: true };
  } catch {
    return { organization: existing, reused: true };
  }
}

/** Receita recorrente equivalente já existente (mesmo tipo e descrição), ou `null`. Lança se não conseguir listar. */
export async function findEquivalentRecurringSeries(organizationId, payload) {
  const response = await listRecurringSeries(organizationId);
  return (
    (response?.series ?? []).find(
      (serie) =>
        serie?.type === payload.type &&
        String(serie?.description ?? "").trim().toLowerCase() ===
          payload.description.trim().toLowerCase(),
    ) ?? null
  );
}

/** Já existe uma receita recorrente equivalente? Evita duplicar em retry. */
async function hasEquivalentRecurringSeries(organizationId, payload) {
  try {
    return (await findEquivalentRecurringSeries(organizationId, payload)) != null;
  } catch {
    return false;
  }
}

/** Chaves de sistema das categorias que a receita do onboarding aceita (as duas valem para receita). */
const INCOME_CATEGORY_KEYS = ["work_salary", "uncategorized"];

/**
 * A série recorrente precisa de EXATAMENTE uma categoria (regra do produto, também no backend). A receita do
 * onboarding nasce como "Salário e trabalho"; sem ela na organização, "Sem categoria". Só vale a categoria que
 * declara aceitar receita: sem `allowed_transaction_types`, não há base para supor que aceita.
 */
export function pickIncomeCategoryTagId(tags) {
  const acceptsIncome = (tag) => Array.isArray(tag.allowed_transaction_types) && tag.allowed_transaction_types.includes("income");
  for (const key of INCOME_CATEGORY_KEYS) {
    const found = tags.find((tag) => tag.system_key === key && acceptsIncome(tag));
    if (found) return found.id;
  }
  return null;
}

export async function submitOnboarding(data) {
  const orgName = data?.orgNome?.trim();

  if (!orgName) {
    throw new Error("Informe o nome da organizacao para concluir o onboarding.");
  }

  // Valor que não se lê na moeda escolhida não vira 0 nem some (#284): para aqui.
  if (data.temRec === "sim" && moneyInputStatus(data.recVal, data.orgMoeda || "BRL") === "invalid") {
    throw new Error("Valor da receita inválido.");
  }
  // Sem nome, o cartão não é criado (`buildOnboardingCreditCardPayload`) — o limite não conta.
  if (data.temCartao === "sim" && data.cardNome?.trim() && moneyInputStatus(data.cardLim, data.orgMoeda || "BRL") === "invalid") {
    throw new Error("Limite do cartão inválido.");
  }

  const monthlyIncome =
    data.temRec === "sim" ? parseOnboardingMoney(data.recVal, data.orgMoeda) : null;

  const createPayload = {
    name: orgName,
    description: buildOrganizationDescription(data.orgTipo),
  };
  if (data.orgTipo) {
    createPayload.org_type = data.orgTipo;
  }
  // Só viaja quando a pessoa ESCOLHEU outra: o backend já tem "BRL" como padrão, e
  // mandar o padrão de volta seria ruído no corpo. A moeda base é imutável depois
  // (ADR-0001), então este é o único momento em que ela pode ser dita.
  if (data.orgMoeda && data.orgMoeda !== "BRL") {
    createPayload.base_currency = data.orgMoeda;
  }
  if (monthlyIncome != null) {
    createPayload.monthly_income = monthlyIncome;
  }
  // F-K1: o fuso escolhido no cadastro viaja na criação (id IANA; a reutilização de uma organização não o altera: F-K2).
  if (data.timezone) {
    createPayload.timezone = data.timezone;
  }

  let organization;
  let reused;
  try {
    ({ organization, reused } = await resolveOnboardingOrganization(createPayload));
  } catch (error) {
    // A organização é o único passo obrigatório: sem ela não há onboarding.
    throw new Error(formatOnboardingApiError(error));
  }

  if (!organization?.id) {
    // Resposta fora do contrato: parar aqui é melhor do que seguir gravando
    // receita e cartão em `undefined`.
    throw new Error("Nao foi possivel criar sua organizacao. Tente novamente.");
  }

  // Daqui em diante nada pode derrubar o onboarding. Cada etapa é opcional e
  // refazível dentro do app; falhar uma delas não pode prender o usuário na
  // tela de configuração nem deixar organização órfã para trás.
  const warnings = [];
  const runOptionalStep = async (warning, step) => {
    try {
      await step();
    } catch {
      warnings.push(warning);
    }
  };

  // As categorias da organização são buscadas uma vez e servem à receita recorrente e ao destaque das escolhidas.
  let categoryTags = null;
  const loadCategoryTags = async () => {
    categoryTags ??= (await listTags(organization.id, "categoria"))?.tags ?? [];
    return categoryTags;
  };

  const recurringPayload = buildOnboardingRecurringPayload(data);
  if (recurringPayload) {
    await runOptionalStep("Não foi possível salvar a receita recorrente.", async () => {
      if (reused && (await hasEquivalentRecurringSeries(organization.id, recurringPayload))) {
        return;
      }
      const categoryTagId = pickIncomeCategoryTagId(await loadCategoryTags());
      // Sem categoria que aceite receita a API recusaria a série: nem tenta (o passo é opcional e avisa).
      if (!categoryTagId) throw new Error("no income category");
      const { category: _legacyCategoryText, ...withoutLegacyText } = recurringPayload;
      await createRecurringSeries(organization.id, { ...withoutLegacyText, tag_ids: [categoryTagId] });
    });
  }

  const creditCardPayload = buildOnboardingCreditCardPayload(data, organization.id);
  if (creditCardPayload) {
    await runOptionalStep("Não foi possível salvar o cartão.", () =>
      createCreditCard(creditCardPayload),
    );
  }

  await runOptionalStep("Não foi possível destacar as categorias escolhidas.", () =>
    persistOnboardingCategories(data?.cats, loadCategoryTags),
  );

  const inviteEmails = collectInvitationEmails(data);
  if (inviteEmails.length) {
    await runOptionalStep("Não foi possível enviar os convites.", () =>
      createOrganizationInvitations(organization.id, inviteEmails),
    );
  }

  try {
    await updateMyProfile({ onboarding_completed: true });
  } catch (error) {
    // Sem esta marca o app devolve o usuário ao onboarding no próximo login,
    // e aí sim vale interromper para ele tentar de novo (agora sem duplicar
    // organização, porque a próxima tentativa reusa a que acabou de criar).
    throw new Error(formatOnboardingApiError(error));
  }

  const organizationsResponse = await getMyOrganizations().catch(() => ({
    organizations: [],
    total: 0,
  }));

  return {
    organization,
    activeOrgId: organization.id,
    organizations: organizationsResponse.organizations ?? [],
    warnings,
  };
}
