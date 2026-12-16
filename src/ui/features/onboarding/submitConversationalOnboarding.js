import { createAccount, listAccounts } from "../../../api/accounts";
import { createCreditCard, listCreditCards } from "../../../api/creditCards";
import { confirmOrganizationTimezone, getOrganization, updateOrganizationTimezone } from "../../../api/organizations";
import { createGoal, listGoals } from "../../../api/goals";
import {
  createOrganizationInvitations,
  createTag,
  createRecurringSeries,
  formatOnboardingApiError,
  getMyOrganizations,
  listTags,
  updateMyProfile,
} from "../../data/onboardingAdapter";
import { buildCreateCreditCardPayload } from "../../data/creditCardsAdapter.js";
import { moneyInputStatus } from "../../money/moneyInput.js";
import { deviceTimezone } from "../../time/timezoneCatalog.js";
import { userTodayYmd } from "../../time/useUserToday.js";
import { initialOnboardingZone, saveOnboardingTimezone } from "../timezone/onboarding/onboardingTimezone.js";
import {
  findEquivalentRecurringSeries,
  persistOnboardingCategoryPicks,
  pickIncomeCategoryTagId,
  resolveOnboardingOrganization,
} from "./onboardingApi.js";
import {
  buildOrganizationDescription,
  parseOnboardingMoney,
} from "./onboardingValueUtils.js";

const BASE_CURRENCY = "BRL";
const INCOME_DESCRIPTION = "Receita mensal";
const CARD_BRAND_LABELS = { mastercard: "Mastercard", visa: "Visa", elo: "Elo", other: "Outro" };

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

/** Valor em BRL lido do texto digitado: número, `null` (vazio) ou `NaN` (inválido). Nunca vira 0. */
function readMoney(text) {
  const status = moneyInputStatus(text, BASE_CURRENCY);
  if (status === "empty") return null;
  if (status === "invalid") return Number.NaN;
  const value = parseOnboardingMoney(text, BASE_CURRENCY);
  return value == null ? Number.NaN : value;
}

function readDay(value) {
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
}

function buildOrganizationName(firstName) {
  const name = String(firstName ?? "").trim();
  return name ? `Finanças de ${name}` : "Minhas finanças";
}

/**
 * Grava o onboarding conversacional (contrato em qa/onboarding-briefings/00-contract.md).
 * Só a organização e a marca `onboarding_completed` podem derrubar o fluxo; o resto vira `warnings`.
 */
export async function submitConversationalOnboarding(data) {
  // F-K1: o fuso escolhido no resumo (ou o do aparelho) viaja na criação; só ids IANA chegam à API.
  const timezone = initialOnboardingZone(data?.timezone ?? deviceTimezone());
  // §3.6 (U): a data sugerida do cadastro é o dia no fuso escolhido, nunca o do aparelho.
  const suggestedDay = () => userTodayYmd({ now: new Date(), userTimezone: timezone });
  const createPayload = {
    name: buildOrganizationName(data?.firstName),
    description: buildOrganizationDescription("personal"),
    org_type: "personal",
    timezone,
  };

  let organization;
  let reused;
  try {
    ({ organization, reused } = await resolveOnboardingOrganization(createPayload));
  } catch (error) {
    throw new Error(formatOnboardingApiError(error));
  }
  if (!organization?.id) {
    throw new Error("Não foi possível criar sua organização. Tente novamente.");
  }
  const orgId = organization.id;

  const warnings = [];
  const created = { account: null, card: null, goal: null, income: null };
  const runOptionalStep = async (warning, step) => {
    try {
      await step();
    } catch {
      warnings.push(warning);
    }
  };

  if (!data?.skipAll) {
    let categoryTags = null;
    const loadCategoryTags = async () => {
      categoryTags ??= (await listTags(orgId, "categoria"))?.tags ?? [];
      return categoryTags;
    };

    // Conta
    const accountInput = data?.account;
    if (accountInput) {
      await runOptionalStep("Não foi possível criar a conta.", async () => {
        const balance = readMoney(accountInput.balance);
        if (Number.isNaN(balance)) throw new Error("invalid balance");
        const name = String(accountInput.name ?? "").trim() || "Conta principal";
        if (reused) {
          const existing = (await listAccounts(orgId)).find(
            (account) => normalizeText(account?.name) === normalizeText(name),
          );
          if (existing) {
            created.account = existing;
            return;
          }
        }
        const body = {
          name,
          type: accountInput.type || "checking",
          currency: BASE_CURRENCY,
          initial_date: suggestedDay(),
        };
        if (balance != null) body.initial_balance = balance;
        created.account = await createAccount(orgId, body);
      });
    }

    // Cartão (só com a conta do passo 2)
    const cardInput = data?.card;
    if (cardInput && created.account?.id) {
      await runOptionalStep("Não foi possível salvar o cartão.", async () => {
        const last4 = String(cardInput.last4 ?? "").replace(/\D/g, "");
        const dueDay = readDay(cardInput.dueDay);
        const closingDay = cardInput.closingDay == null || cardInput.closingDay === "" ? null : readDay(cardInput.closingDay);
        const limit = readMoney(cardInput.limit);
        if (last4.length !== 4 || dueDay == null || Number.isNaN(limit)) throw new Error("invalid card");
        if (closingDay === null && cardInput.closingDay != null && cardInput.closingDay !== "") {
          throw new Error("invalid closing day");
        }
        const nickname = String(cardInput.nickname ?? "").trim();
        if (reused) {
          const existing = (await listCreditCards(orgId)).find(
            (card) => String(card?.last4) === last4 && normalizeText(card?.description) === normalizeText(nickname),
          );
          if (existing) {
            created.card = existing;
            return;
          }
        }
        const payload = buildCreateCreditCardPayload({
          organizationId: orgId,
          brand: CARD_BRAND_LABELS[cardInput.brand] ?? "Outro",
          displayName: nickname,
          last4Digits: last4,
          limitInput: limit ?? "",
          dueDay,
          closingDay: closingDay ?? "",
        });
        if (limit == null) delete payload.credit_limit;
        created.card = await createCreditCard({ ...payload, account_id: created.account.id });
      });
    }

    // Renda fixa mensal
    const incomeInput = data?.income;
    if (incomeInput?.kind === "fixed") {
      await runOptionalStep("Não foi possível salvar a receita recorrente.", async () => {
        const value = readMoney(incomeInput.amount);
        const day = readDay(incomeInput.day);
        if (value == null || Number.isNaN(value) || value <= 0 || day == null) throw new Error("invalid income");
        const payload = {
          type: "income",
          description: INCOME_DESCRIPTION,
          value,
          payment_method: "pix",
          frequency: "monthly",
          start_date: suggestedDay(),
          day_of_month: day,
          value_kind: "exact",
        };
        if (reused) {
          const existing = await findEquivalentRecurringSeries(orgId, payload);
          if (existing) {
            created.income = existing;
            return;
          }
        }
        const categoryTagId = pickIncomeCategoryTagId(await loadCategoryTags());
        if (!categoryTagId) throw new Error("no income category");
        const body = { ...payload, tag_ids: [categoryTagId] };
        if (created.account?.id) body.account_id = created.account.id;
        created.income = await createRecurringSeries(orgId, body);
      });
    }

    // Meta
    const goalInput = data?.goal;
    if (goalInput) {
      await runOptionalStep("Não foi possível criar a meta.", async () => {
        const amount = readMoney(goalInput.amount);
        if (amount == null) return; // sem valor = sem meta (o onboarding já exige valor e prazo)
        if (Number.isNaN(amount) || amount <= 0) throw new Error("invalid goal amount");
        const name = String(goalInput.name ?? "").trim() || "Minha meta";
        if (reused) {
          const existing = (await listGoals(orgId)).find(
            (goal) => normalizeText(goal?.name) === normalizeText(name),
          );
          if (existing) {
            created.goal = existing;
            return;
          }
        }
        const deadline = /^\d{4}-\d{2}-\d{2}$/.test(String(goalInput.deadline ?? "")) ? goalInput.deadline : undefined;
        created.goal = await createGoal({ organization_id: orgId, name, target_amount: amount, ...(deadline ? { deadline } : {}) });
      });
    }

    // Categorias em destaque
    if (data?.categories?.length) {
      await runOptionalStep("Não foi possível destacar as categorias escolhidas.", () =>
        persistOnboardingCategoryPicks(data.categories, loadCategoryTags, (body) => createTag(orgId, body)),
      );
    }

    // Motivos
    if (data?.motives?.length) {
      await runOptionalStep("Não foi possível salvar o motivo escolhido.", () =>
        updateMyProfile({ onboarding_motives: data.motives }),
      );
    }
  }

  try {
    await updateMyProfile({ onboarding_completed: true });
  } catch (error) {
    throw new Error(formatOnboardingApiError(error));
  }

  // F-K2: depois de `onboarding_completed`, confirma o fuso (ou troca, se o escolhido não é o da organização).
  // Falha vira aviso e não derruba o cadastro.
  const timezoneResult = await saveOnboardingTimezone({
    organization,
    chosen: timezone,
    confirm: confirmOrganizationTimezone,
    change: updateOrganizationTimezone,
    reload: getOrganization,
  });
  if (timezoneResult.ok) organization = timezoneResult.organization?.id ? timezoneResult.organization : organization;
  else warnings.push(timezoneResult.notice);

  const organizationsResponse = await getMyOrganizations().catch(() => ({ organizations: [], total: 0 }));

  // Convites: só depois de tudo salvo e do onboarding marcado como concluído, e sem segurar a navegação.
  // `invites` é uma promessa que nunca rejeita: { ok, emails }.
  const inviteEmails = [...new Set((data?.inviteEmails ?? []).map((e) => String(e).trim()).filter(Boolean))];
  const invites = inviteEmails.length
    ? createOrganizationInvitations(orgId, inviteEmails).then(
        () => ({ ok: true, emails: inviteEmails }),
        () => ({ ok: false, emails: inviteEmails }),
      )
    : null;

  return {
    organization,
    activeOrgId: orgId,
    organizations: organizationsResponse.organizations ?? [],
    warnings,
    created,
    invites,
  };
}
