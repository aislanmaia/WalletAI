import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateMyProfile: vi.fn(),
  createOrganization: vi.fn(),
  getMyOrganizations: vi.fn(),
  updateOrganization: vi.fn(),
  getOrganization: vi.fn(),
  confirmOrganizationTimezone: vi.fn(),
  updateOrganizationTimezone: vi.fn(),
  createOrganizationInvitations: vi.fn(),
  createAccount: vi.fn(),
  listAccounts: vi.fn(),
  createCreditCard: vi.fn(),
  listCreditCards: vi.fn(),
  createGoal: vi.fn(),
  listGoals: vi.fn(),
  createRecurringSeries: vi.fn(),
  listRecurringSeries: vi.fn(),
  listTags: vi.fn(),
  listTagTypes: vi.fn(),
  createTag: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("../../../../api/auth", () => ({ updateMyProfile: mocks.updateMyProfile }));
vi.mock("../../../../api/organizations", () => ({
  createOrganization: mocks.createOrganization,
  getMyOrganizations: mocks.getMyOrganizations,
  updateOrganization: mocks.updateOrganization,
  getOrganization: mocks.getOrganization,
  confirmOrganizationTimezone: mocks.confirmOrganizationTimezone,
  updateOrganizationTimezone: mocks.updateOrganizationTimezone,
  createOrganizationInvitations: mocks.createOrganizationInvitations,
}));
vi.mock("../../../../api/accounts", () => ({
  createAccount: mocks.createAccount,
  listAccounts: mocks.listAccounts,
}));
vi.mock("../../../../api/creditCards", () => ({
  createCreditCard: mocks.createCreditCard,
  listCreditCards: mocks.listCreditCards,
}));
vi.mock("../../../../api/goals", () => ({
  createGoal: mocks.createGoal,
  listGoals: mocks.listGoals,
}));
vi.mock("../../../../api/recurringSeries", () => ({
  createRecurringSeries: mocks.createRecurringSeries,
  listRecurringSeries: mocks.listRecurringSeries,
}));
vi.mock("../../../../api/tags", () => ({
  listTags: mocks.listTags,
  listTagTypes: mocks.listTagTypes,
  createTag: mocks.createTag,
  updateTag: mocks.updateTag,
}));

import { submitConversationalOnboarding } from "../submitConversationalOnboarding.js";

const tagType = { id: "tt-cat", name: "categoria" };
const ORG = { id: "org-1", name: "Finanças de Marina", org_type: "personal", created_at: "2026-12-11T00:00:00Z" };

const fullData = () => ({
  firstName: "Marina",
  timezone: "America/Sao_Paulo",
  skipAll: false,
  motives: ["control_card", "save_for_goal"],
  account: { name: "Conta principal", type: "checking", balance: "2.450,00" },
  card: { nickname: "Nubank", brand: "mastercard", last4: "7728", closingDay: 3, dueDay: 10, limit: "5.000" },
  income: { kind: "fixed", amount: "4.800,00", day: 5 },
  goal: { name: "Reserva de emergência", amount: "18.000", deadline: "2027-12-31" },
  categories: [
    { key: "moradia", name: "Moradia", flowId: "moradia" },
    { key: "c:pet", name: "Pet", flowId: null },
  ],
});

const profileCalls = () => mocks.updateMyProfile.mock.calls.map((c) => c[0]);

describe("submitConversationalOnboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    mocks.createOrganization.mockResolvedValue({ organization: ORG });
    mocks.getMyOrganizations.mockResolvedValue({ organizations: [], total: 0 });
    mocks.updateOrganization.mockResolvedValue(ORG);
    mocks.confirmOrganizationTimezone.mockImplementation(async (id, timezone) => ({ ...ORG, id, timezone, timezone_confirmed: true }));
    mocks.updateOrganizationTimezone.mockImplementation(async (id, timezone) => ({ ...ORG, id, timezone, timezone_confirmed: true }));
    mocks.getOrganization.mockResolvedValue(ORG);
    mocks.updateMyProfile.mockResolvedValue({});
    mocks.createAccount.mockResolvedValue({ id: "acc-1", name: "Conta principal" });
    mocks.listAccounts.mockResolvedValue([]);
    mocks.createCreditCard.mockResolvedValue({ id: 9 });
    mocks.listCreditCards.mockResolvedValue([]);
    mocks.createGoal.mockResolvedValue({ id: "goal-1" });
    mocks.listGoals.mockResolvedValue([]);
    mocks.createRecurringSeries.mockResolvedValue({ id: "rs-1" });
    mocks.listRecurringSeries.mockResolvedValue({ series: [] });
    mocks.updateTag.mockResolvedValue({});
    mocks.listTags.mockResolvedValue({
      tags: [
        { id: "t-sal", name: "Salário", system_key: "work_salary", allowed_transaction_types: ["income"], tag_type: tagType },
        { id: "t-home", name: "Moradia", icon_key: "home", color: "#111", tag_type: tagType, parent_category_tag_id: null },
      ],
    });
  });

  it("happy path: order of calls and exact payloads", async () => {
    const result = await submitConversationalOnboarding(fullData());

    expect(mocks.createOrganization).toHaveBeenCalledWith({
      name: "Finanças de Marina",
      description: "Organizacao pessoal criada no onboarding",
      org_type: "personal",
      timezone: "America/Sao_Paulo",
    });
    expect(mocks.createAccount).toHaveBeenCalledWith("org-1", {
      name: "Conta principal",
      type: "checking",
      currency: "BRL",
      initial_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      initial_balance: 2450,
    });
    expect(mocks.createCreditCard).toHaveBeenCalledWith({
      organization_id: "org-1",
      last4: "7728",
      brand: "Mastercard",
      due_day: 10,
      description: "Nubank",
      credit_limit: 5000,
      closing_day: 3,
      color: undefined,
      account_id: "acc-1",
    });
    expect(mocks.createRecurringSeries).toHaveBeenCalledWith("org-1", {
      type: "income",
      description: "Receita mensal",
      value: 4800,
      payment_method: "pix",
      frequency: "monthly",
      start_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      day_of_month: 5,
      value_kind: "exact",
      tag_ids: ["t-sal"],
      account_id: "acc-1",
    });
    expect(mocks.createGoal).toHaveBeenCalledWith({
      organization_id: "org-1",
      name: "Reserva de emergência",
      target_amount: 18000,
      deadline: "2027-12-31",
    });
    expect(mocks.updateTag).toHaveBeenCalledWith("t-home", expect.objectContaining({ is_onboarding_highlight: true, sort_order: 0 }));
    expect(profileCalls()).toEqual([
      { onboarding_motives: ["control_card", "save_for_goal"] },
      { onboarding_completed: true },
    ]);

    const order = [
      mocks.createOrganization,
      mocks.createAccount,
      mocks.createCreditCard,
      mocks.createRecurringSeries,
      mocks.createGoal,
      mocks.updateTag,
    ].map((m) => m.mock.invocationCallOrder[0]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const completedCall = mocks.updateMyProfile.mock.invocationCallOrder.at(-1);
    expect(completedCall).toBeGreaterThan(Math.max(...order));

    expect(result.warnings).toEqual([]);
    expect(result.activeOrgId).toBe("org-1");
    expect(result.created).toEqual({
      account: { id: "acc-1", name: "Conta principal" },
      card: { id: 9 },
      goal: { id: "goal-1" },
      income: { id: "rs-1" },
    });
  });

  it("uses 'Minhas finanças' when there is no first name", async () => {
    await submitConversationalOnboarding({ ...fullData(), firstName: "  " });
    expect(mocks.createOrganization.mock.calls[0][0].name).toBe("Minhas finanças");
  });

  it("skipAll: only organization and onboarding_completed", async () => {
    const result = await submitConversationalOnboarding({ ...fullData(), skipAll: true });
    expect(mocks.createAccount).not.toHaveBeenCalled();
    expect(mocks.createCreditCard).not.toHaveBeenCalled();
    expect(mocks.createGoal).not.toHaveBeenCalled();
    expect(mocks.createRecurringSeries).not.toHaveBeenCalled();
    expect(mocks.updateTag).not.toHaveBeenCalled();
    expect(profileCalls()).toEqual([{ onboarding_completed: true }]);
    expect(result.created).toEqual({ account: null, card: null, goal: null, income: null });
  });

  it("null items and non-fixed income create nothing", async () => {
    await submitConversationalOnboarding({
      firstName: "A", skipAll: false, motives: [], account: null, card: null,
      income: { kind: "varies" }, goal: null, categories: [],
    });
    expect(mocks.createAccount).not.toHaveBeenCalled();
    expect(mocks.createRecurringSeries).not.toHaveBeenCalled();
    expect(mocks.listTags).not.toHaveBeenCalled();
    expect(profileCalls()).toEqual([{ onboarding_completed: true }]);
  });

  describe.each([
    ["account", "createAccount", "Não foi possível criar a conta."],
    ["card", "createCreditCard", "Não foi possível salvar o cartão."],
    ["income", "createRecurringSeries", "Não foi possível salvar a receita recorrente."],
    ["goal", "createGoal", "Não foi possível criar a meta."],
    ["categories", "createTag", "Não foi possível destacar as categorias escolhidas."],
  ])("step %s failing alone", (_name, mockName, warning) => {
    it("warns, keeps going and still marks onboarding_completed", async () => {
      mocks[mockName].mockRejectedValue(new Error("boom"));
      const result = await submitConversationalOnboarding(fullData());
      expect(result.warnings).toEqual([warning]);
      expect(profileCalls().at(-1)).toEqual({ onboarding_completed: true });
      // as outras etapas independentes seguiram
      if (mockName !== "createGoal") expect(mocks.createGoal).toHaveBeenCalled();
      if (mockName !== "createTag") expect(mocks.createTag).toHaveBeenCalled();
    });
  });

  it("categories: existing ones are highlighted, new ones are created with the category tag type", async () => {
    mocks.createTag.mockResolvedValue({ id: "t-pet" });
    await submitConversationalOnboarding(fullData());
    expect(mocks.updateTag).toHaveBeenCalledWith("t-home", expect.objectContaining({ is_onboarding_highlight: true, sort_order: 0 }));
    expect(mocks.createTag).toHaveBeenCalledTimes(1);
    expect(mocks.createTag).toHaveBeenCalledWith("org-1", expect.objectContaining({
      name: "Pet", tag_type_id: "tt-cat", is_onboarding_highlight: true, sort_order: 1, allowed_transaction_types: ["expense"],
    }));
  });

  it("categories: recognises the seed's current icon keys (house, heart-pulse, monitor-smartphone)", async () => {
    mocks.listTags.mockResolvedValue({
      tags: [
        { id: "t-h", name: "Housing", icon_key: "house", color: "#1", tag_type: tagType },
        { id: "t-s", name: "Health", icon_key: "heart-pulse", color: "#2", tag_type: tagType },
        { id: "t-sub", name: "Subscriptions & Software", icon_key: "monitor-smartphone", color: "#3", tag_type: tagType },
      ],
    });
    const data = { ...fullData(), categories: [
      { key: "moradia", name: "Moradia", flowId: "moradia" },
      { key: "saude", name: "Saúde", flowId: "saude" },
      { key: "assinaturas", name: "Assinaturas", flowId: "assinaturas" },
    ] };
    await submitConversationalOnboarding(data);
    expect(mocks.updateTag.mock.calls.map((c) => [c[0], c[1].sort_order])).toEqual([["t-h", 0], ["t-s", 1], ["t-sub", 2]]);
    expect(mocks.createTag).not.toHaveBeenCalled();
  });

  it("categories: a new one that already exists by name is highlighted, not duplicated", async () => {
    const data = { ...fullData(), categories: [{ key: "c:moradia", name: "moradia", flowId: null }] };
    await submitConversationalOnboarding(data);
    expect(mocks.createTag).not.toHaveBeenCalled();
    expect(mocks.updateTag).toHaveBeenCalledWith("t-home", expect.objectContaining({ is_onboarding_highlight: true }));
  });

  it("categories: system ones the person deselected stop being highlighted; the chosen and unrelated ones are untouched", async () => {
    mocks.listTags.mockResolvedValue({
      tags: [
        { id: "t-h", name: "Housing", icon_key: "house", color: "#1", tag_type: tagType, is_onboarding_highlight: true, sort_order: 3 },
        { id: "t-l", name: "Leisure & Entertainment", icon_key: "popcorn", color: "#2", tag_type: tagType, is_onboarding_highlight: true, sort_order: 4 },
        { id: "t-e", name: "Education", icon_key: "graduation-cap", color: "#3", tag_type: tagType, is_onboarding_highlight: true, sort_order: 5 },
        { id: "t-t", name: "Transport", icon_key: "car", color: "#4", tag_type: tagType, is_onboarding_highlight: false, sort_order: 6 },
        { id: "t-w", name: "Work & Salary", icon_key: "briefcase", color: "#5", tag_type: tagType, is_onboarding_highlight: true, sort_order: 7 },
      ],
    });
    const data = { ...fullData(), categories: [{ key: "moradia", name: "Moradia", flowId: "moradia" }] };
    await submitConversationalOnboarding(data);
    const off = mocks.updateTag.mock.calls.filter((c) => c[1].is_onboarding_highlight === false).map((c) => c[0]);
    expect(off.sort()).toEqual(["t-e", "t-l"]);
    expect(mocks.updateTag).toHaveBeenCalledWith("t-l", expect.objectContaining({ sort_order: 4, name: "Leisure & Entertainment" }));
    expect(mocks.updateTag).toHaveBeenCalledWith("t-h", expect.objectContaining({ is_onboarding_highlight: true }));
    expect(mocks.updateTag).not.toHaveBeenCalledWith("t-w", expect.anything());
  });

  it("motives failing alone warns and completes", async () => {
    mocks.updateMyProfile.mockImplementation(async (body) => {
      if (body.onboarding_motives) throw new Error("boom");
      return {};
    });
    const result = await submitConversationalOnboarding(fullData());
    expect(result.warnings).toEqual(["Não foi possível salvar o motivo escolhido."]);
    expect(profileCalls().at(-1)).toEqual({ onboarding_completed: true });
  });

  it("account failing means no card (and a card warning is not added)", async () => {
    mocks.createAccount.mockRejectedValue(new Error("boom"));
    const result = await submitConversationalOnboarding(fullData());
    expect(mocks.createCreditCard).not.toHaveBeenCalled();
    expect(result.warnings).toEqual(["Não foi possível criar a conta."]);
    expect(result.created.card).toBeNull();
    // renda segue, sem account_id
    expect(mocks.createRecurringSeries.mock.calls[0][1]).not.toHaveProperty("account_id");
  });

  it("organization failing throws and calls nothing else", async () => {
    mocks.createOrganization.mockRejectedValue(new Error("org down"));
    await expect(submitConversationalOnboarding(fullData())).rejects.toThrow();
    expect(mocks.createAccount).not.toHaveBeenCalled();
    expect(mocks.updateMyProfile).not.toHaveBeenCalled();
  });

  it("invites: sent only after onboarding_completed, with the typed e-mail, never awaited by the saga", async () => {
    const order = [];
    mocks.updateMyProfile.mockImplementation(async (body) => { if (body.onboarding_completed) order.push("completed"); return {}; });
    let release;
    mocks.createOrganizationInvitations.mockImplementation(() => { order.push("invite"); return new Promise((r) => { release = r; }); });
    const result = await submitConversationalOnboarding({ ...fullData(), inviteEmails: ["amigo@exemplo.com", " amigo@exemplo.com "] });
    expect(order).toEqual(["completed", "invite"]);
    expect(mocks.createOrganizationInvitations).toHaveBeenCalledWith("org-1", ["amigo@exemplo.com"]);
    release({});
    await expect(result.invites).resolves.toEqual({ ok: true, emails: ["amigo@exemplo.com"] });
  });

  it("invites: a failing invite resolves ok:false and never breaks the onboarding", async () => {
    mocks.createOrganizationInvitations.mockRejectedValue(new Error("409"));
    const result = await submitConversationalOnboarding({ ...fullData(), inviteEmails: ["amigo@exemplo.com"] });
    await expect(result.invites).resolves.toEqual({ ok: false, emails: ["amigo@exemplo.com"] });
    expect(profileCalls()).toContainEqual({ onboarding_completed: true });
  });

  it("invites: none typed means no call and no promise; onboarding_completed failing sends nothing", async () => {
    expect((await submitConversationalOnboarding(fullData())).invites).toBeNull();
    expect(mocks.createOrganizationInvitations).not.toHaveBeenCalled();
    mocks.updateMyProfile.mockImplementation(async (body) => { if (body.onboarding_completed) throw new Error("boom"); return {}; });
    await expect(submitConversationalOnboarding({ ...fullData(), inviteEmails: ["a@b.co"] })).rejects.toThrow();
    expect(mocks.createOrganizationInvitations).not.toHaveBeenCalled();
  });

  it("onboarding_completed failing throws", async () => {
    mocks.updateMyProfile.mockImplementation(async (body) => {
      if (body.onboarding_completed) throw new Error("boom");
      return {};
    });
    await expect(submitConversationalOnboarding(fullData())).rejects.toThrow();
  });

  it("retry with reused organization duplicates nothing", async () => {
    mocks.getMyOrganizations.mockResolvedValue({
      organizations: [{ organization: ORG, membership: { role: "owner" } }],
      total: 1,
    });
    mocks.listAccounts.mockResolvedValue([{ id: "acc-old", name: "conta principal" }]);
    mocks.listCreditCards.mockResolvedValue([{ id: 5, last4: "7728", description: "Nubank" }]);
    mocks.listRecurringSeries.mockResolvedValue({ series: [{ id: "rs-old", type: "income", description: "Receita mensal" }] });
    mocks.listGoals.mockResolvedValue([{ id: "g-old", name: "Reserva de emergência" }]);

    const result = await submitConversationalOnboarding(fullData());

    expect(mocks.createOrganization).not.toHaveBeenCalled();
    expect(mocks.createAccount).not.toHaveBeenCalled();
    expect(mocks.createCreditCard).not.toHaveBeenCalled();
    expect(mocks.createRecurringSeries).not.toHaveBeenCalled();
    expect(mocks.createGoal).not.toHaveBeenCalled();
    expect(result.warnings).toEqual([]);
    expect(result.created.account.id).toBe("acc-old");
    expect(result.created.card.id).toBe(5);
    expect(result.created.goal.id).toBe("g-old");
    expect(result.created.income.id).toBe("rs-old");
  });

  it("retry: a failing lookup warns instead of duplicating", async () => {
    mocks.getMyOrganizations.mockResolvedValue({
      organizations: [{ organization: ORG, membership: { role: "owner" } }],
      total: 1,
    });
    mocks.listAccounts.mockRejectedValue(new Error("boom"));
    const result = await submitConversationalOnboarding(fullData());
    expect(mocks.createAccount).not.toHaveBeenCalled();
    expect(result.warnings).toContain("Não foi possível criar a conta.");
  });

  it("invalid amounts create that item only, with a warning, never 0", async () => {
    const data = fullData();
    data.account.balance = "abc";
    data.income.amount = "xyz";
    data.goal.amount = "nada";
    const result = await submitConversationalOnboarding(data);
    expect(mocks.createAccount).not.toHaveBeenCalled();
    expect(mocks.createCreditCard).not.toHaveBeenCalled(); // sem conta
    expect(mocks.createRecurringSeries).not.toHaveBeenCalled();
    expect(mocks.createGoal).not.toHaveBeenCalled();
    expect(result.warnings).toEqual([
      "Não foi possível criar a conta.",
      "Não foi possível salvar a receita recorrente.",
      "Não foi possível criar a meta.",
    ]);
    expect(profileCalls().at(-1)).toEqual({ onboarding_completed: true });
  });

  it("invalid card limit skips only the card", async () => {
    const data = fullData();
    data.card.limit = "??";
    const result = await submitConversationalOnboarding(data);
    expect(mocks.createCreditCard).not.toHaveBeenCalled();
    expect(mocks.createAccount).toHaveBeenCalled();
    expect(result.warnings).toEqual(["Não foi possível salvar o cartão."]);
  });

  it("empty balance and limit are omitted, not sent as 0; empty goal amount creates no goal", async () => {
    const data = fullData();
    data.account.balance = "";
    data.card.limit = "";
    data.goal.amount = "";
    const result = await submitConversationalOnboarding(data);
    expect(mocks.createAccount.mock.calls[0][1]).not.toHaveProperty("initial_balance");
    expect(mocks.createCreditCard.mock.calls[0][0]).not.toHaveProperty("credit_limit");
    expect(mocks.createGoal).not.toHaveBeenCalled();
    expect(result.warnings).toEqual([]);
    expect(result.created.goal).toBeNull();
  });

  it("card without account is never created", async () => {
    const data = fullData();
    data.account = null;
    await submitConversationalOnboarding(data);
    expect(mocks.createCreditCard).not.toHaveBeenCalled();
  });

  it("card with a 3-digit last4 is not created", async () => {
    const data = fullData();
    data.card.last4 = "123";
    const result = await submitConversationalOnboarding(data);
    expect(mocks.createCreditCard).not.toHaveBeenCalled();
    expect(result.warnings).toEqual(["Não foi possível salvar o cartão."]);
  });

  describe("fuso do cadastro (F-K1, F-K2, §3.6 linhas U)", () => {
    const createdIn = (timezone) => ({ ...ORG, timezone });
    const reusedOrg = (timezone) => {
      mocks.getMyOrganizations.mockResolvedValue({
        organizations: [{ organization: { ...ORG, timezone }, membership: { role: "owner" } }],
        total: 1,
      });
      mocks.updateOrganization.mockResolvedValue({ ...ORG, timezone }); // o PATCH genérico devolve a organização com o fuso dela
    };

    it("creates the organization with the chosen zone", async () => {
      await submitConversationalOnboarding({ ...fullData(), timezone: "America/New_York" });
      expect(mocks.createOrganization.mock.calls[0][0].timezone).toBe("America/New_York");
    });

    it("a garbage or offset zone never reaches the API: America/Sao_Paulo (F-Z8)", async () => {
      await submitConversationalOnboarding({ ...fullData(), timezone: "-03:00" });
      expect(mocks.createOrganization.mock.calls[0][0].timezone).toBe("America/Sao_Paulo");
    });

    it("confirms after onboarding_completed when the created organization already has the chosen zone", async () => {
      const order = [];
      mocks.createOrganization.mockResolvedValue({ organization: createdIn("America/New_York") });
      mocks.updateMyProfile.mockImplementation(async (body) => { if (body.onboarding_completed) order.push("completed"); return {}; });
      mocks.confirmOrganizationTimezone.mockImplementation(async (id, timezone) => { order.push("confirm"); return { ...ORG, id, timezone, timezone_confirmed: true }; });
      const result = await submitConversationalOnboarding({ ...fullData(), timezone: "America/New_York" });
      expect(order).toEqual(["completed", "confirm"]);
      expect(mocks.confirmOrganizationTimezone).toHaveBeenCalledWith("org-1", "America/New_York");
      expect(mocks.updateOrganizationTimezone).not.toHaveBeenCalled();
      expect(result.organization.timezone_confirmed).toBe(true);
      expect(result.warnings).toEqual([]);
    });

    it("a reused organization in SP with NY chosen is patched, not confirmed", async () => {
      reusedOrg("America/Sao_Paulo");
      const result = await submitConversationalOnboarding({ ...fullData(), timezone: "America/New_York" });
      expect(mocks.updateOrganizationTimezone).toHaveBeenCalledWith("org-1", "America/New_York");
      expect(mocks.confirmOrganizationTimezone).not.toHaveBeenCalled();
      expect(result.organization.timezone).toBe("America/New_York");
    });

    it("a 409 from confirm re-reads the organization and patches with the chosen zone", async () => {
      reusedOrg("America/Sao_Paulo");
      mocks.confirmOrganizationTimezone.mockRejectedValue(Object.assign(new Error("409"), { response: { status: 409 } }));
      const result = await submitConversationalOnboarding(fullData());
      expect(mocks.getOrganization).toHaveBeenCalledWith("org-1");
      expect(mocks.updateOrganizationTimezone).toHaveBeenCalledWith("org-1", "America/Sao_Paulo");
      expect(result.warnings).toEqual([]);
    });

    it("skipAll creates and confirms the same way", async () => {
      mocks.createOrganization.mockResolvedValue({ organization: createdIn("America/Manaus") });
      await submitConversationalOnboarding({ ...fullData(), skipAll: true, timezone: "America/Manaus" });
      expect(mocks.createOrganization.mock.calls[0][0].timezone).toBe("America/Manaus");
      expect(mocks.confirmOrganizationTimezone).toHaveBeenCalledWith("org-1", "America/Manaus");
    });

    it("a failure becomes the exact notice, the onboarding still finishes", async () => {
      mocks.updateOrganizationTimezone.mockRejectedValue(new Error("500"));
      const result = await submitConversationalOnboarding({ ...fullData(), timezone: "America/New_York" });
      expect(result.warnings).toEqual(["Não foi possível salvar o fuso horário. Confira em Perfil › Organização."]);
      expect(result.organization.id).toBe("org-1");
      expect(profileCalls()).toContainEqual({ onboarding_completed: true });
    });

    it("onboarding_completed failing saves no zone", async () => {
      mocks.updateMyProfile.mockImplementation(async (body) => { if (body.onboarding_completed) throw new Error("boom"); return {}; });
      await expect(submitConversationalOnboarding(fullData())).rejects.toThrow();
      expect(mocks.confirmOrganizationTimezone).not.toHaveBeenCalled();
      expect(mocks.updateOrganizationTimezone).not.toHaveBeenCalled();
    });

    // T22 = 2026-12-13T01:00Z: em São Paulo ainda é 12/12 (22:00), em Tóquio já é 13/12 (10:00).
    it.each([
      ["America/Sao_Paulo", "2026-12-12"],
      ["Asia/Tokyo", "2026-12-13"],
    ])("the suggested dates are the day in the chosen zone (%s -> %s), not the device's", async (timezone, day) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-13T01:00:00Z"));
      try {
        await submitConversationalOnboarding({ ...fullData(), timezone });
        expect(mocks.createAccount.mock.calls[0][1].initial_date).toBe(day);
        expect(mocks.createRecurringSeries.mock.calls[0][1].start_date).toBe(day);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
