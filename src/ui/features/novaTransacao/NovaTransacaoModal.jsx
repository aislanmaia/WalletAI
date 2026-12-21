import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { SAFE_BOTTOM, SAFE_TOP } from "../../layouts/safeArea.js";
import {
  AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  CreditCard, Plus, Repeat, RotateCcw, Search, Star, X, Zap,
} from "lucide-react";
import { flushSync } from "react-dom";

import { T } from "../../tokens";
import { fmtAbs } from "../../formatters.js";
import { G, NUM } from "../../typography";
import { Btn } from "../../components/primitives";
import { CategoryLucideIcon } from "../../components/CategoryLucideIcon.jsx";
import { LocaleDatePicker } from "../../components/LocaleDatePicker.jsx";
import { OrgDayHint } from "../timezone/newTransaction/OrgDayHint.jsx";
import { settledSubtext } from "../timezone/newTransaction/newTransactionDay.js";
import { useOrganizationToday } from "../../time/useOrganizationToday.js";
import { useUserToday } from "../../time/useUserToday.js";
import { NovaTransacaoImpactPanel } from "../../components/NovaTransacaoImpactPanel.jsx";
import { APP_UI_LOCALE } from "../../appLocale.js";
import { detailLabelPtForTag } from "../../data/categoryLabels.js";

import { useCategoryTagsData } from "../tags/useCategoryTagsData.js";
import { useNovaTransacaoDetailTags } from "../tags/useNovaTransacaoDetailTags.js";
import { useNovaTransacaoFinancialImpact } from "./useNovaTransacaoFinancialImpact.js";
import {
  useNovaTransacaoPeriodSaldo,
  projectedBalanceAfterTx,
  fmtSaldoLine,
  clearNovaTransacaoSummaryCache,
} from "./useNovaTransacaoPeriodSaldo.js";
import { useDraftAmountInBase } from "./useDraftAmountInBase.js";
import { RefundLinkPanel } from "./RefundLinkPanel.jsx";
import { RecurrenceConfigPanel } from "./RecurrenceConfigPanel.jsx";
import { useRefundPicker } from "./useRefundPicker.js";
import { useMobileStepFlow } from "./useMobileStepFlow.js";
import { useInstallmentCalculator } from "./useParcelaCalculator.js";
import {
  DRAWER_CLOSE_MS,
  SIDE_PANEL_MS,
  useDrawerCloseAnim,
} from "./useDrawerCloseAnim.js";
import { useAiSuggestion } from "./useAiSuggestion.js";
import { useAmountInput } from "./useValorInput.js";
import { AccountMoveValue } from "./AccountMoveValue.jsx";
import { parseAmountInput } from "./accountConversion.js";
import { moneyInputStatus } from "../../money/moneyInput.js";
import { formatMoneyMinor, formatMoneyValue } from "../../money/moneyMask.js";
import { PLAIN_DECIMAL_RE } from "../../money/convertAmount.js";
import { convertByQuote, quoteDirection } from "../../money/quoteDirection.js";
import { useOrganizationBaseCurrency } from "../../money/useOrganizationBaseCurrency.js";
import { listAccounts } from "../../../api/accounts";
import { getQuotation } from "../../../api/transfers";
import { currencyInfo } from "../../money/currencyRegistry.js";
import { formatMoneyPlainSpace } from "../../money/formatMoney.js";

import {
  parseApiDecimal,
  fmtImpactMoney,
  formatProjectionCardExplain,
} from "../../data/novaTransacaoImpactUtils.js";
import {
  buildCreateTransactionPayload,
  buildUpdateTransactionPayload,
  createErrorReleasedIdempotencyKey,
  createResendIsProtected,
  createTransactionForUi,
  createTransactionPayloadFingerprint,
  formatTransactionsApiError,
  formatYmdToLocaleDisplay,
  isCreateTransactionErrorMaybePersisted,
  clampNovaTxPrefsParcelas,
  initialNovaTransacaoDateYmd,
  isUuidString,
  normalizeStoredNovaTxPaymentMethod,
  readStoredNovaTransacaoPrefs,
  releaseCreateIdempotencyKey,
  resolveStoredNovaTxCategorySelection,
  serializeNovaTxFormStateToStoredPrefs,
  shouldApplyStoredNovaTxCategoryPrefs,
  transactionDateIsoFromYmd,
  updateTransactionForUi,
  writeStoredNovaTransacaoDate,
  writeStoredNovaTransacaoPrefs,
} from "../../data/transactionsAdapter.js";
import {
  buildCreateRecurringSeriesPayload,
  buildUpdateRecurringSeriesPayload,
  createRecurringSeriesForUi,
  formatRecurringTransactionsApiError,
  updateRecurringSeriesForUi,
} from "../../data/recurringTransactionsAdapter.js";
import {
  computeEndDateFromOccurrences as computeEndDateFromOccurrencesMath,
  computeFirstOccurrence as computeFirstOccurrenceMath,
} from "../../data/recurrenceDateMath.js";
import { listCreditCards } from "../../../api/creditCards";
import { ClosingDaySuggestion } from "../creditCards/ClosingDaySuggestion.jsx";
import { isValidMonthDay } from "../creditCards/closingDay.js";
import { getOrgBalances } from "../../../api/balances";
import { ClientAccountStrip } from "../clientView/ClientAccountStrip.jsx";
import { settlementCopy } from "../transactions/settlementCopy.js";
import { accountDisplayName, findActiveAccount } from "../transactions/shared/transactionAccountLabel.js";
import {
  buildCreateCreditCardPayload,
  CARD_BRAND_OPTIONS,
  createCreditCardForUi,
  formatCreditCardsApiError,
  mapCreditCardToModalPickerRow,
} from "../../data/creditCardsAdapter.js";
import {
  CUSTOM_UNIT_LABEL,
  DOW_LABELS_FULL,
  DOW_LABELS_SHORT,
  ENC_LABELS,
  FREQ_LABELS,
  FREQ_OPTIONS,
  MET_LABELS,
  METHODS_DESPESA,
  METHODS_RECEITA,
  MOCK_CARTOES_MODAL,
  MONTH_NAMES,
  NOVA_TX_QUICK_DETAIL_LABELS,
  PARCELA_PRESETS,
  normalizeFreqRecId,
  novaTxModalInitStamp,
} from "./novaTransacaoConstants.js";

/** Valor da parcela nas células do seletor: número pt-BR (vírgula), sem símbolo, para caber no botão. */
/** Limite disponível do cartão, na moeda DELE (a da conta que liquida a fatura). Sem
 *  moeda conhecida, travessão — nunca "R$" chapado (#310). */
export const fmtCardAvailable = (c) =>
  // Casas da moeda pelo registro, completas ("R$ 1.234,50", não "R$ 1.234,5") — fincla-api#534.
  (c.moeda && formatMoneyPlainSpace(c.disp, c.moeda)) || "—";
/** Sem limite informado (`disp` nulo) não há "disponível": a linha diz isso, nunca "R$ 0,00 disponível". */
export const cardHasNoLimit = (c) => !c.novo && c.disp == null;
const fmtInstallmentCell = v => !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ─── NOVA TRANSAÇÃO DRAWER ─────────────────────────────── */

/**
 * Rótulo PT de exibição de uma tag "detalhe" da API (linha crua de
 * `useNovaTransacaoDetailTags`). `row.name` pode vir cru do seed (ex.
 * "health_plan") — usa o mesmo rótulo tanto pro chip quanto pra ordenação,
 * senão a lista ordena por um nome que o usuário nunca vê na tela.
 * @param {{ name?: string | null } | null | undefined} row
 * @returns {string}
 */
export function resolveDetailTagRowLabel(row) {
  if (!row) return "";
  return row.label || detailLabelPtForTag(row) || (row.name != null ? String(row.name).trim() : "");
}

/**
 * Ordena as sugestões de tag "detalhe" pelo rótulo PT exibido (não pelo nome
 * cru da API) — senão a lista aparece fora de ordem alfabética em PT-BR
 * (ex.: "grocery" antes de "uber" ordena errado quando a tela mostra
 * "mercado" e "uber").
 * @param {Array<{ name?: string | null }>} rows
 * @returns {Array<{ name?: string | null }>}
 */
export function sortDetailTagRowsByLabelPt(rows) {
  return [...(rows ?? [])].sort((a, b) =>
    resolveDetailTagRowLabel(a).localeCompare(resolveDetailTagRowLabel(b), "pt-BR", {
      sensitivity: "base",
    }),
  );
}

/**
 * Rótulo do chip de quick-add ("adicionar tag" digitando texto livre).
 * `ensureDetailTag` pode RESOLVER pra uma linha já existente (ex.: digitar
 * "grocery" ou "Mercado" casa com a tag semeada "mercado" via
 * `findByRawNameThenLabel`) em vez de criar uma nova — nesse caso o chip
 * precisa mostrar o rótulo canônico da linha resolvida (o mesmo texto das
 * sugestões, da linha de transações e de Configurações), não o texto cru que
 * a pessoa digitou. `rows` é o snapshot ANTES da chamada: uma linha
 * genuinamente nova ainda não aparece nele, então o fallback pro texto
 * digitado só vale pra criação de fato (nunca mostra um id cru).
 * @param {string | number} id
 * @param {Array<{ id?: string | number, name?: string | null }>} rows
 * @param {string} typedLabel
 * @returns {string}
 */
export function resolveQuickAddDetailTagLabel(id, rows, typedLabel) {
  const row = (rows ?? []).find((r) => r?.id != null && String(r.id) === String(id));
  if (!row) return typedLabel;
  return resolveDetailTagRowLabel(row) || typedLabel;
}

/**
 * Conta que um lançamento NOVO usa quando a pessoa não escolhe outra: a primeira
 * que entra no total, senão a primeira da lista. Um só lugar porque o carregamento
 * das contas, a abertura do drawer e o «Nova transação» precisam da mesma resposta.
 */
function defaultSettleAccountId(accounts) {
  const list = Array.isArray(accounts) ? accounts : [];
  return list.find((a) => a.include_in_total)?.account_id || list[0]?.account_id || "";
}

/** Aviso sob o campo de data ao editar uma parcela: o campo é a data da COMPRA; o vencimento vai à parte. */
function InstallmentDueNote({ preConfig }) {
  if (!preConfig?.purchaseDateEdit) return null;
  return (
    <div data-testid="installment-due-note" style={{ ...G, fontSize: 11, color: T.inkMid, marginTop: 6 }}>
      {preConfig.dueDateLabel ? `Vencimento desta parcela: ${preConfig.dueDateLabel}. ` : ""}Mudar a data muda a compra inteira.
    </div>
  );
}

export const NovaTransacaoModal = ({
  open,
  onClose,
  onTransactionSaved,
  /** Estorno recém-criado (a resposta do servidor, com `id`): quem quiser avisar com Desfazer escuta aqui. */
  onRefundCreated,
  novaRecorrencia = false,
  preConfig = null,
  isMobile = false,
  organizationId = null,
  dataMode = "live",
}) => {
  /* O painel abre como diálogo, mas o foco ficava onde estava — no item
     expandido da lista, atrás do backdrop. Quem navega por teclado ou leitor
     de tela não recebia sinal nenhum de que uma camada nova subiu, e o Tab
     seguinte continuava passeando pela lista invisível.

     O alvo é o PRÓPRIO painel (`tabIndex={-1}`), não o primeiro campo: focar
     um input aqui abriria o teclado virtual no toque e roubaria a leitura do
     título antes que o leitor anunciasse o diálogo. */
  const shellRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    // Um quadro de espera: o drawer entra animando e só existe no DOM depois.
    const raf = requestAnimationFrame(() => shellRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const [tipo,      setTipo]      = useState("despesa");
  // Toggle "↺ Isto é um estorno?" — só ativável quando tipo === "despesa".
  // Quando true, o payload enviado ao backend usa type='refund' (dinheiro voltando).
  const [isRefund, setIsRefund] = useState(false);
  const [desc,      setDesc]      = useState("");
  const [cat,       setCat]       = useState("");
  const [tags,      setTags]      = useState([]);
  /** Em modo live: UUIDs de tags API tipo `detalhe` (além da categoria). */
  const [detailTagIds, setDetailTagIds] = useState([]);
  /** Rótulos vindos do GET da transação (id → nome), para chips sem depender só de GET /tags?tag_type=detalhe. */
  const [detailTagLabelById, setDetailTagLabelById] = useState({});
  /** Metadados vindos do GET da transação (id → { name, isActive }). */
  const [detailTagMetaById, setDetailTagMetaById] = useState({});
  const [newTag,    setNewTag]    = useState("");
  const [addingTag, setAddingTag] = useState(false);
  const [method,    setMethod]    = useState("pix");
  const [installments,  setInstallments]  = useState(3);
  const [isRecurring,   setIsRecurring]   = useState(false);
  const [cardPanelOpen, setCardPanelOpen] = useState(false);
  const [cardPanelExiting, setCardPanelExiting] = useState(false);
  const [recurrencePanelOpen, setRecurrencePanelOpen] = useState(false);
  const [recurrencePanelExiting, setRecurrencePanelExiting] = useState(false);
  const [cardId,    setCardId]    = useState("");
  // F-L1: dia sugerido = hoje do usuário (F-H3). Dinheiro (subtexto, aviso) lê o hoje da organização (F-H1), `null` até chegar.
  const userToday = useUserToday();
  // O "Já paguei" só manda `paid_on` ao CRIAR um lançamento avulso: editar e recorrência não o enviam, então nada de aviso nem subtexto.
  // A pessoa mexeu na data nesta abertura? Enquanto não, a data sugerida acompanha o hoje do usuário (que pode chegar/mudar depois de abrir).
  const dateTouchedRef = useRef(false);
  const paidFlowApplies = !novaRecorrencia && !isRecurring && !preConfig?.isEditRecorrencia && !(preConfig?.editingTransactionId != null && String(preConfig.editingTransactionId).trim() !== "");
  const { today: orgToday } = useOrganizationToday();
  const [txDateYmd, setTxDateYmd]  = useState(() => userToday);
  // Fase 0 (cash model): conta de liquidação + "já paguei?" (settlement) p/ métodos não-cartão.
  /* Contas da organização, SEMPRE com a org a que pertencem: trocar de org com o
     drawer montado não pode deixar a lista (nem a escolha) da org anterior valer.
     Rebusca a cada abertura — uma conta criada depois precisa aparecer já. */
  const [accountsState, setAccountsState] = useState({ orgId: null, status: "idle", accounts: [] });
  const [accountsReloadNonce, setAccountsReloadNonce] = useState(0);
  /** Escolha EXPLÍCITA (ou a conta gravada, no Editar). "" = sem escolha → padrão. */
  const [settleAccountId, setSettleAccountId] = useState("");
  /** A pessoa mexeu no select nesta sessão? Sem isso o Editar não envia `account_id`. */
  const [accountTouched, setAccountTouched] = useState(false);
  const [settled, setSettled] = useState(true);
  const liveAccounts = dataMode === "live" && !!organizationId;
  useEffect(() => {
    if (!open || !liveAccounts) return undefined;
    let cancelled = false;
    setAccountsState((cur) => ({ orgId: organizationId, status: "loading", accounts: cur.orgId === organizationId ? cur.accounts : [] }));
    getOrgBalances(organizationId)
      .then((d) => {
        if (!cancelled) setAccountsState({ orgId: organizationId, status: "ready", accounts: d.accounts || [] });
      })
      .catch(() => {
        if (!cancelled) setAccountsState({ orgId: organizationId, status: "error", accounts: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [open, organizationId, liveAccounts, accountsReloadNonce]);
  // Só a lista DESTA org conta; a de outra org é como não ter lista.
  const accountOptions = accountsState.orgId === organizationId ? accountsState.accounts : [];
  const accountsStatus = !liveAccounts ? "idle" : accountsState.orgId === organizationId ? accountsState.status : "loading";
  const [modalityChoice,setModalityChoice]       = useState("parcelado");
  const [recurrenceFrequency,   setRecurrenceFrequency]   = useState(preConfig?.freqRec || "mensal");
  const [recurrenceEndKind,    setRecurrenceEndKind]    = useState(preConfig?.encRec || "sem-fim");
  const [recurrenceValueKind, setRecurrenceValueKind] = useState(preConfig?.valorTipoRec || "fixo");
  // Painel Recorrência — campos novos
  const [selectedDayOfWeek,    setSelectedDayOfWeek]    = useState(preConfig?.selectedDayOfWeek ?? null);
  const [selectedDayOfMonth,   setSelectedDayOfMonth]   = useState(preConfig?.selectedDayOfMonth ?? null);
  const [customRecurrenceInterval, setCustomRecurrenceInterval] = useState(preConfig?.customIntervalRec ?? 1);
  const [customRecurrenceUnit,     setCustomRecurrenceUnit]     = useState(preConfig?.customUnitRec || "month");
  const [firstOccurrenceYmd,    setFirstOccurrenceYmd]    = useState(preConfig?.firstOccurrenceYmd || null);
  /**
   * Mensagem efêmera mostrada abaixo do datepicker quando a 1ª ocorrência é ajustada
   * automaticamente por mudança de dia-da-semana / dia-do-mês. Limpa em ~3s.
   */
  const [firstOccurrenceAutoAdjustNote, setFirstOccurrenceAutoAdjustNote] = useState(null);
  const [recurrenceRepetitions, setRecurrenceRepetitions] = useState(preConfig?.encRepetitionsRec ?? 12);
  const [recurrenceEndDateYmd,  setRecurrenceEndDateYmd]  = useState(preConfig?.encEndDateYmdRec || preConfig?.dataFimRec || null);
  const [showImpact,setShowImpact]= useState(false);
  /**
   * «Nova transação» limpa os campos locais mas não o `preConfig` — que é prop e só some
   * no fechamento do drawer. Sem descartar o baseline junto, o diff do submit compararia
   * o lançamento novo contra a transação anterior e engoliria os campos coincidentes.
   */
  const [editBaselineDropped, setEditBaselineDropped] = useState(false);
  useEffect(() => { setEditBaselineDropped(false); }, [preConfig]);

  /* A conta EFETIVA do formulário — a que o select mostra, a revisão escreve e o
     payload leva. Uma escolha só vale se a conta está entre as ativas DESTA org;
     a exceção é a conta gravada do lançamento em edição (pode ter sido desativada:
     aparece como «Conta desativada», sem trocar em silêncio). Fora disso — escolha
     de outra org, conta inativa vinda de um Duplicar, nada escolhido — vale a
     padrão. */
  const editingStoredAccountId =
    !editBaselineDropped &&
    preConfig?.editingTransactionId != null &&
    String(preConfig.editingTransactionId).trim() !== "" &&
    preConfig?.accountId != null
      ? String(preConfig.accountId)
      : "";
  const effectiveAccountId =
    settleAccountId &&
    (findActiveAccount(settleAccountId, accountOptions) || String(settleAccountId) === editingStoredAccountId)
      ? String(settleAccountId)
      : defaultSettleAccountId(accountOptions);
  /** Mesmo texto no select e na revisão — nunca discordam. */
  const accountLabel =
    accountsStatus === "loading"
      ? "Carregando contas…"
      : accountsStatus === "error"
        ? (editingStoredAccountId ? "Conta atual" : "Conta padrão")
        : (accountDisplayName(effectiveAccountId, accountOptions) || "Conta padrão");
  /** Revisão mobile: acordeão «Impacto financeiro» (controlado no pai para não ir à API até expandir). */
  const [mobileReviewImpactOpen, setMobileReviewImpactOpen] = useState(false);
  const [review,    setReview]    = useState(false);
  const [reviewDir, setReviewDir] = useState("forward");
  const [success,        setSuccess]        = useState(false);
  const [successOverlay, setSuccessOverlay] = useState(false);
  const { drawerClosing, beginClose } = useDrawerCloseAnim({ open, onClose });
  const beginCloseCardPanel = useCallback(() => {
    if (!(cardPanelOpen || cardPanelExiting)) return;
    setCardPanelOpen(false);
    setCardPanelExiting(true);
  }, [cardPanelOpen, cardPanelExiting]);
  const beginCloseRecurrencePanel = useCallback(() => {
    if (!(recurrencePanelOpen || recurrencePanelExiting)) return;
    setRecurrencePanelOpen(false);
    setRecurrencePanelExiting(true);
  }, [recurrencePanelOpen, recurrencePanelExiting]);
  const [descFocused,  setDescFocused]  = useState(false);
  const [descError,    setDescError]    = useState(false);
  const descRef       = useRef(null);
  // Quick-add card inline
  const [addingCartao,  setAddingCartao] = useState(false);
  const [quickAddCardName, setQuickAddCardName] = useState("");
  const [quickAddCardLast4, setQuickAddCardLast4] = useState("");
  /**
   * Bandeira e dia de vencimento — pedidos no próprio mini-form (não só nome
   * + 4 dígitos). Defaults inventados (brand "Visa" fixo, due_day 1) foram
   * revisados e reprovados: o backend deriva `closing_day = due_day - 7`
   * quando due_day falta, então um due_day errado põe a compra na fatura
   * errada (bug financeiro silencioso); e "VISA" cravado no picker de um
   * cartão que na verdade é Nubank fica errado pra sempre até o usuário
   * lembrar de editar em Cartões. Limite (`credit_limit`) continua com
   * default 0 — não afeta em qual fatura a compra cai, só o "disponível"
   * exibido, então mantemos o mini-form curto e sinalizamos que é
   * provisório (ver nota abaixo do form) em vez de adicionar mais um campo.
   */
  const [quickAddCardBrand, setQuickAddCardBrand] = useState(CARD_BRAND_OPTIONS[0]);
  const [quickAddCardDueDay, setQuickAddCardDueDay] = useState("");
  const [quickAddCardClosingDay, setQuickAddCardClosingDay] = useState("");
  /**
   * CAUSA DO BUG (issue #79): o botão "Adicionar" do quick-add de cartão só
   * limpava o formulário — nunca chamava a API. Cartão "criado" nunca existia
   * no backend, então não aparecia na lista nem ficava selecionável. Falha
   * silenciosa: sem erro, sem loading, sem POST algum.
   */
  const [quickAddCardSaving, setQuickAddCardSaving] = useState(false);
  const [quickAddCardError, setQuickAddCardError] = useState("");
  /**
   * Sobe a cada fechamento do drawer — invalida um `handleQuickAddCard` em
   * voo. O componente não desmonta ao fechar (`return null`), então sem
   * isso um POST/reload que resolve depois que o usuário fechou e reabriu
   * (outra transação) aplicaria `setCardId`/`setAddingCartao` por cima do
   * estado já resetado do drawer novo.
   */
  const drawerSessionRef = useRef(0);
  useEffect(() => {
    if (!open) drawerSessionRef.current += 1;
  }, [open]);

  /* Esc fecha o painel. Ele NÃO pode ser um listener global: os campos de
     dentro (nova tag, parcelas "outro", calculadora) já usam Esc para cancelar
     a si mesmos, e o evento sobe. Um handler no shell que só olhasse a tecla
     fecharia o painel inteiro quando a pessoa quis apenas desistir de digitar
     uma tag — descartando tudo o que ela já tinha preenchido.

     Por isso três guardas: `defaultPrevented` (alguém já tratou), o alvo ser um
     campo de texto (o Esc é dele), e qualquer sub-painel estar aberto (o Esc
     fecha o sub-painel primeiro, uma camada por vez).

     Fica pendente, e é deliberado: com dados já editados o fechamento deveria
     perguntar antes. Enquanto essa pergunta não existe, Esc descarta como o ✕
     e o clique no backdrop sempre descartaram — não é um caminho novo de perda,
     é o mesmo. */
  const fecharComEsc = useCallback((e) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    /* A celebração de sucesso tem o botão "Fechar" dela e nada mais para
       cancelar: Esc ali não teria camada nenhuma para tirar. */
    if (successOverlay) return;

    /* UMA CAMADA POR VEZ, de dentro para fora — e cada camada é FECHADA aqui,
       não apenas "respeitada". A versão anterior só desistia quando um
       sub-painel estava aberto: com o painel de cartão à mostra, Esc não fazia
       absolutamente nada, para sempre, enquanto o painel de atalhos anunciava
       "fecha painel, sheet ou sanfona, na ordem em que estiverem abertos".

       Os campos que tratam Esc por conta própria (nova tag, parcela "outro", a
       calculadora) chamam `stopPropagation`, então nunca chegam aqui. Por isso
       NÃO existe mais uma desistência genérica para `<input>`: ela fazia Esc
       ser um nada em qualquer campo comum — descrição, valor —, que é
       justamente onde o cursor costuma estar quando alguém decide sair. */
    e.preventDefault();
    if (addingTag) { setNewTag(""); setAddingTag(false); return; }
    /* Só o estado ABERTO conta como camada — `cardPanelExiting` e
       `recurrencePanelExiting` ficam DE FORA de propósito. Eles só voltam a
       `false` num `onAnimationEnd`, e esse evento não é garantido: não existe em
       jsdom, some com `prefers-reduced-motion` desligando a animação, e pode se
       perder num quadro descartado. Um "saindo" preso tornaria o Esc
       permanentemente morto — o defeito exato que este handler veio corrigir,
       de volta por outra porta. O preço é dois Esc em 320 ms fecharem o drawer,
       que é o que dois Esc seguidos deveriam mesmo significar. */
    if (cardPanelOpen) { beginCloseCardPanel(); return; }
    if (recurrencePanelOpen) { beginCloseRecurrencePanel(); return; }
    beginClose();
  }, [addingTag, cardPanelOpen, recurrencePanelOpen,
      successOverlay, beginClose, beginCloseCardPanel, beginCloseRecurrencePanel]);

  const [categoryTagId, setCategoryTagId] = useState(null);
  const [categoryTagIsActive, setCategoryTagIsActive] = useState(true);
  const [txSubmitError, setTxSubmitError] = useState("");
  const [txSubmitting, setTxSubmitting] = useState(false);
  // `POST /transactions` agora vai com `Idempotency-Key` e já repete sozinho
  // as falhas transientes (ver `createTransactionForUi` em
  // `transactionsAdapter.js`). O que chega aqui é uma falha que sobreviveu a
  // essas tentativas: o botão vira "Tentar novamente" e o reenvio volta a ser
  // decisão da pessoa — só que agora um reenvio do MESMO lançamento não pode
  // duplicar nada, porque reaproveita a chave da tentativa que falhou.
  const [txCreateFailed, setTxCreateFailed] = useState(false);
  // `true` quando o erro da última criação NÃO prova que nada foi gravado
  // (rede/timeout/5xx — ver `isCreateTransactionErrorMaybePersisted`). Não
  // bloqueia mais o reenvio: serve para decidir se ainda vale avisar sobre o
  // extrato quando a pessoa MUDA os dados antes de reenviar (payload novo =
  // chave nova = lançamento novo, e o anterior pode existir no servidor).
  const [txCreateErrorAmbiguous, setTxCreateErrorAmbiguous] = useState(false);
  // `true` entre o clique que detectou "erro ambíguo + dados alterados" e a
  // pessoa confirmar/cancelar na própria UI. NÃO usa `window.confirm`: o
  // Playwright descarta diálogos por padrão, o Chrome trava diálogos
  // repetidos, WebView sem `onJsConfirm` devolve `false` sempre, e em jsdom
  // a chamada nem existe (undefined) — em qualquer um desses ambientes a
  // pessoa veria um botão que não faz nada. A confirmação inline funciona
  // igual em todo lugar.
  const [txRetryConfirmPending, setTxRetryConfirmPending] = useState(false);
  // Marca que a pessoa já confirmou a faixa acima, para o próximo `handleSave`
  // passar direto pelo portão. É `ref` (não state) porque `confirmAmbiguousRetry`
  // chama `handleSave` no mesmo tick: um `setState` aqui só valeria no render
  // seguinte, e o portão leria o valor velho. É CONSUMIDA no topo de
  // `handleSave` (não no POST): entre os dois há várias guardas que retornam
  // cedo (categoria inativa, tags indisponíveis, ramo de recorrência), e um
  // `true` sobrevivente pularia o aviso num salvamento posterior já com
  // dados diferentes.
  const retryConfirmedRef = useRef(false);
  // Impressões digitais de TODAS as criações que falharam nesta sessão do
  // drawer. Quando o modal descarta o estado de falha (reabrir, resetar,
  // salvar com sucesso), ele solta TODAS elas no adapter. Guardar só a última
  // deixava chave órfã para trás: falha em A, sucesso em B, e a chave de A
  // seguia retida — reentrar A dentro do TTL voltava como replay e a tela
  // dizia "Registrado!" sem nada ter sido criado.
  const failedCreateFingerprintsRef = useRef(new Set());
  // Mensagem de erro da última falha SEM o "pode tentar sem medo". Ao armar a
  // faixa de confirmação, é ela que volta para a tela: a versão tranquilizadora
  // contradiz a faixa logo abaixo ("este envio é um lançamento novo") e,
  // naquele ponto, já é falsa.
  const lastCreateErrorBaseMessageRef = useRef("");
  /**
   * Solta no adapter todas as chaves das tentativas que este drawer abandonou.
   * Chamado sempre que o estado de falha é descartado — a partir daí, um
   * lançamento com os mesmos dados é intenção NOVA, não reenvio, e reusar a
   * chave antiga faria o backend replayar em vez de criar.
   */
  /**
   * `createResendIsProtected`/`createTransactionPayloadFingerprint` passam por
   * `stableStringify`, que LANÇA de propósito em payload não-JSON (número não
   * finito, `Date`, objeto de classe). O caminho de ERRO do `handleSave` não
   * pode depender disso: um throw ali escapa da função, `setTxSubmitting(false)`
   * nunca roda e o drawer trava em "Enviando…" sem nem mostrar a mensagem —
   * pior do que o problema original. Degradar para "não protegido"/`null` é o
   * lado seguro: no máximo pede uma confirmação a mais.
   */
  const resendIsProtectedSafe = (payload) => {
    try {
      return createResendIsProtected(payload);
    } catch {
      return false;
    }
  };
  const payloadFingerprintSafe = (payload) => {
    try {
      return createTransactionPayloadFingerprint(payload);
    } catch {
      return null;
    }
  };

  const releaseFailedCreateKeys = () => {
    for (const fingerprint of failedCreateFingerprintsRef.current) {
      releaseCreateIdempotencyKey(fingerprint);
    }
    failedCreateFingerprintsRef.current.clear();
  };
  const [modalCardsRows, setModalityChoicealCardsRows] = useState([]);
  const [modalCardsLoading, setModalityChoicealCardsLoading] = useState(false);
  const [modalCardsError, setModalityChoicealCardsError] = useState("");
  /**
   * Aviso de "cartão criado, mas a lista não recarregou" — SEPARADO de
   * `modalCardsError`. `modalCardsError` é a ALTERNATIVA à lista no JSX
   * (loading ? … : erro ? … : cards.map(…)): usá-lo aqui derrubava a lista
   * inteira (cartões existentes + "+ Novo cartão") pelo resto da sessão do
   * drawer, incluindo o cartão que acabara de ser selecionado — pior que a
   * falha de recarga que devia só avisar. Este aviso convive com a lista.
   */
  const [modalCardsReloadNotice, setModalCardsReloadNotice] = useState("");
  const appliedModalInitStampRef = useRef(null);
  /**
   * Marca se o `preConfig.cartaoId` já foi reconciliado com a lista
   * carregada nesta sessão do drawer. Sem isso, o efeito de auto-seleção
   * (abaixo) reforça `preConfig.cartaoId` toda vez que `modalCardsRows`
   * muda — inclusive depois que o quick-add cria e seleciona um cartão
   * novo, que a reconciliação desfazia silenciosamente.
   */
  const preConfigCardWantAppliedRef = useRef(false);
  /**
   * Id (string) do cartão que o quick-add acabou de criar e selecionar,
   * enquanto a recarga da lista ainda não confirmou que ele existe em
   * `modalCardsRows`. `setCardId` roda ANTES da recarga (pra fechar o
   * form mesmo se a recarga falhar — achado #2), então por um instante
   * `cardId` aponta pra um id que `realIds` ainda não contém; sem esta
   * trava, o efeito de auto-seleção lia isso como "cardId inválido" e
   * revertia pro primeiro cartão da lista antes da recarga terminar.
   */
  const pendingQuickAddCardIdRef = useRef(null);
  /**
   * `preConfig.refundLinkedTx` pode chegar depois da hidratação inicial (fetch
   * assíncrono da compra original). Uma trava por sessão aplica esse valor
   * tardio uma vez só, sem reagir de novo se o usuário desvincular manualmente.
   */
  const refundLateHydrateAppliedRef = useRef(false);

  const useLiveCategoryTags = Boolean(organizationId && dataMode === "live");
  const categoryTagsData = useCategoryTagsData({
    organizationId,
    transactionType: isRefund ? "refund" : tipo === "receita" ? "income" : "expense",
    enabled: open && useLiveCategoryTags,
  });

  const useLiveDetailTags = Boolean(
    organizationId && dataMode === "live" && useLiveCategoryTags,
  );
  const {
    findByLabel,
    ensureDetailTag,
    labelForDetailId,
    detailTagRowsForCategory,
    error: detailTagsError,
  } = useNovaTransacaoDetailTags({
    organizationId,
    categoryTagId,
    transactionType: isRefund ? "refund" : tipo === "receita" ? "income" : "expense",
    enabled: open && useLiveDetailTags,
  });

  const refund = useRefundPicker({
    open,
    isRefund,
    organizationId,
    method,
    cardId,
    cat,
    categoryTagId,
    setCat,
    setCategoryTagId,
    setMethod,
    setCardId,
  });

  useEffect(() => {
    if (!open || !preConfig?.refundLinkedTx) return;
    if (refundLateHydrateAppliedRef.current) return;
    refundLateHydrateAppliedRef.current = true;
    refund.hydrateFromPreConfig(preConfig);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preConfig?.refundLinkedTx]);

  const {
    mStep,
    mStepAnimating,
    mStepsFlow,
    mCurrentIdx,
    mTotalSteps,
    mNextStep,
    mPrevStep,
    mNextLabel,
    goNext,
    goPrev,
    resetToFirstStep: resetMobileStep,
  } = useMobileStepFlow({ open, isMobile, tipo, method, isRecurring, isRefund });

  // Ref-shim para quebrar a circularidade entre useAmountInput (precisa de
  // `setCalcOpen` pra cancelar a calculadora quando o usuário digita) e
  // useInstallmentCalculator (precisa de `setAmountCents` no onApply).
  const setCalcOpenRef = useRef(null);

  /* Mover um lançamento para conta de OUTRA moeda, no Editar (regra do Owner, opção 1).
     A cotação do dia SUGERE o valor na moeda nova num campo editável; o PUT leva
     `account_id` + esse `value`. Sem cotação o campo fica vazio — nunca taxa 1.
     Mesma moeda: nada muda (só `account_id`). */
  // Moeda GRAVADA do lançamento: a do próprio valor (`value_currency`); senão a da
  // conta gravada — na lista ativa ou, se ela foi desativada, na lista completa.
  const storedFromActive = editingStoredAccountId
    ? (findActiveAccount(editingStoredAccountId, accountOptions)?.currency || null)
    : null;
  const [inactiveStoredCurrency, setInactiveStoredCurrency] = useState({ id: null, currency: null });
  const needsFullAccountList =
    !!editingStoredAccountId && !preConfig?.currency && !storedFromActive && accountsStatus === "ready";
  useEffect(() => {
    if (!needsFullAccountList || !organizationId) return undefined;
    let cancelled = false;
    listAccounts(organizationId, true)
      .then((rows) => {
        if (cancelled) return;
        const hit = (rows || []).find((a) => String(a.id) === editingStoredAccountId);
        setInactiveStoredCurrency({ id: editingStoredAccountId, currency: hit?.currency ?? null });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [needsFullAccountList, organizationId, editingStoredAccountId]);
  const storedAccountCurrency = editingStoredAccountId
    ? (preConfig?.currency ||
      storedFromActive ||
      (inactiveStoredCurrency.id === editingStoredAccountId ? inactiveStoredCurrency.currency : null) ||
      null)
    : null;
  const targetAccountCurrency = findActiveAccount(effectiveAccountId, accountOptions)?.currency || null;
  const moveFrom = storedAccountCurrency ? String(storedAccountCurrency).toUpperCase() : null;
  const moveTo = targetAccountCurrency ? String(targetAccountCurrency).toUpperCase() : null;
  const movingAccount =
    !!editingStoredAccountId &&
    accountTouched &&
    method !== "credito" &&
    liveAccounts &&
    !!effectiveAccountId &&
    String(effectiveAccountId) !== editingStoredAccountId;
  /** Sem saber a moeda de origem não dá para saber se é troca entre moedas: bloqueia. */
  const moveCurrencyUnknown = movingAccount && (!moveFrom || !moveTo);
  const crossCurrencyMove = movingAccount && !!moveFrom && !!moveTo && moveFrom !== moveTo;
  /** Moeda em que o valor do formulário está — o que a revisão e o sucesso escrevem. */
  // A moeda do VALOR digitado — o símbolo do campo, a revisão e o sucesso: o
  // lançamento é gravado na moeda da conta escolhida (ou, ao editar, na dele).
  const formCurrency = (editingStoredAccountId ? moveFrom : null) || (targetAccountCurrency ? String(targetAccountCurrency).toUpperCase() : null) || "BRL";

  const {
    amount,
    cents,
    amountNum,
    amountConflict,
    pasteRefused,
    amountInputRef,
    handleAmountKey,
    handleAmountPaste,
    setAmountCents,
    setAmountFromDecimal,
    resetAmount,
  } = useAmountInput({
    open,
    descFocused,
    onCancelInstallmentCalc: () => setCalcOpenRef.current?.(false),
    currency: formCurrency,
  });
  const amountNote = amountConflict
    ? "Confira o valor: ele não cabe exato nesta moeda. Digite de novo."
    : pasteRefused
      ? "Não entendi o valor colado"
      : null;
  const amountNoteEl = amountNote ? (
    <div role="alert" data-testid="amount-note" style={{ ...G, fontSize:12, fontWeight:600, color: amountConflict ? T.red : T.inkLight, marginTop:4 }}>{amountNote}</div>
  ) : null;

  // Cotação e rascunho POR PAR de moedas, enquanto o drawer está aberto: alternar
  // entre contas não rebusca a cotação nem apaga o valor que a pessoa digitou.
  const movePairKey = crossCurrencyMove ? `${moveFrom}>${moveTo}` : null;
  const [moveQuotes, setMoveQuotes] = useState({});
  const [moveDrafts, setMoveDrafts] = useState({});
  const [moveValueError, setMoveValueError] = useState("");
  const moveQuotesInFlightRef = useRef(new Set());
  const moveQuote = movePairKey ? (moveQuotes[movePairKey] ?? { status: "loading" }) : { status: "idle" };
  // A base da organização orienta a cotação: "1 <estrangeira> = <base>" nos dois sentidos.
  const moveOrgBase = useOrganizationBaseCurrency(organizationId, { enabled: crossCurrencyMove });
  const moveDirection = useMemo(
    () => (crossCurrencyMove && moveOrgBase.status === "ready"
      ? quoteDirection({ from: moveFrom, to: moveTo, base: moveOrgBase.currency })
      : null),
    [crossCurrencyMove, moveOrgBase.status, moveOrgBase.currency, moveFrom, moveTo],
  );
  const moveDraft = movePairKey ? (moveDrafts[movePairKey] ?? { text: "", touched: false }) : { text: "", touched: false };
  const moveValueText = moveDraft.text;
  /** Valor gravado na moeda nova — o sucesso mostra ele, não o da moeda antiga. */
  const [savedMove, setSavedMove] = useState(null);
  const resetMoveState = () => {
    setMoveQuotes({});
    setMoveDrafts({});
    setMoveValueError("");
    moveQuotesInFlightRef.current = new Set();
  };
  useEffect(() => {
    if (!movePairKey || !moveDirection || moveQuotes[movePairKey] || moveQuotesInFlightRef.current.has(movePairKey)) return;
    const key = movePairKey;
    const direction = moveDirection;
    const inFlight = moveQuotesInFlightRef.current;
    inFlight.add(key);
    // UMA cotação, já na direção mostrada (`quoteDirection`: 1 <estrangeira> = <base>).
    // A MESMA taxa é mostrada e usada na conta (× ou ÷ conforme o lado), então a tela
    // fecha. Taxa fora do formato decimal simples (ex.: notação científica) = sem
    // cotação — nunca impressa crua.
    getQuotation(organizationId, direction.base, direction.quote)
      .then((q) => {
        const rate = String(q?.rate ?? "").trim();
        if (!PLAIN_DECIMAL_RE.test(rate) || !/[1-9]/.test(rate)) throw new Error("unusable rate");
        return { status: "ready", rate, quoted_on: q.quoted_on ?? null, direction };
      })
      .catch(() => ({ status: "unavailable" }))
      .then((entry) => {
        // Drawer resetado no meio (nova sessão): a resposta é de outra intenção.
        if (moveQuotesInFlightRef.current !== inFlight) return;
        inFlight.delete(key);
        setMoveQuotes((cur) => ({ ...cur, [key]: entry }));
      });
  }, [movePairKey, moveDirection, moveQuotes, organizationId]);
  // Sugestão = valor ORIGINAL convertido pela taxa em cache. Recalcula quando o valor
  // original muda — mas SÓ enquanto a pessoa não mexeu no campo: o que ela digitou
  // nunca é sobrescrito, nem por uma cotação que chega atrasada.
  const originalAmountFixed = Math.abs(amountNum || 0).toFixed(2);
  useEffect(() => {
    if (!movePairKey || moveQuote.status !== "ready" || moveDraft.touched) return;
    const converted = convertByQuote(originalAmountFixed, moveQuote.rate, moveQuote.direction.op);
    const text = converted != null ? formatMoneyValue(converted, moveTo) : "";
    if (text === moveDraft.text) return;
    setMoveDrafts((cur) => ({ ...cur, [movePairKey]: { text, touched: false } }));
  }, [movePairKey, moveQuote.status, moveQuote.rate, moveQuote.direction, moveDraft.touched, moveDraft.text, originalAmountFixed]);
  const setMoveValueByUser = (text) => {
    if (!movePairKey) return;
    setMoveValueError("");
    setMoveDrafts((cur) => ({ ...cur, [movePairKey]: { text, touched: true } }));
  };
  const moveValueNum = crossCurrencyMove ? parseAmountInput(moveValueText, moveTo) : null;
  const moveValueInvalid = crossCurrencyMove && moneyInputStatus(moveValueText, moveTo) === "invalid";
  const moveCurrencyUnknownMessage = "Não foi possível identificar a moeda deste lançamento. A conta não pode ser trocada agora — mantenha a conta atual ou tente mais tarde.";
  /** Revisar/salvar só com a troca de conta resolvida: moeda conhecida e valor na moeda nova. */
  const moveReadyOrExplain = () => {
    if (moveCurrencyUnknown) {
      setTxSubmitError(moveCurrencyUnknownMessage);
      return false;
    }
    if (crossCurrencyMove && !(moveValueNum > 0)) {
      setMoveValueError(moveValueInvalid ? `Valor inválido em ${currencyInfo(moveTo).symbol}` : `Informe o valor em ${currencyInfo(moveTo).symbol}`);
      return false;
    }
    return true;
  };

  const {
    calcOpen,
    setCalcOpen,
    calcCents,
    setCalcCents,
    calcCount,
    setCalcCount,
    calcCustom,
    setCalcCustom,
    calcCustomInput,
    setCalcCustomInput,
    installmentsCustom,
    setInstallmentsCustom,
    installmentsInput,
    setInstallmentsInput,
    handleCalcKey,
    applyInstallmentCalc,
    resetAll: resetInstallmentCalc,
  } = useInstallmentCalculator({
    onApply: ({ totalCents, installmentCount }) => {
      setAmountCents(totalCents);
      setMethod("credito");
      setCardPanelOpen(true);
      setCardPanelExiting(false);
      setModalityChoice("parcelado");
      setInstallments(installmentCount);
    },
  });
  setCalcOpenRef.current = setCalcOpen;

  const { aiSuggestion, aiApplied, applyAi, resetAi } = useAiSuggestion({
    desc,
    useLiveCategoryTags,
    useLiveDetailTags,
    categoryTagsData,
    // fincla-frontend#109 rodada 4, achado 3: `applyAi` precisa saber a
    // categoria ATUAL pra decidir se mescla (mesma categoria) ou substitui
    // (categoria mudando — mesma convenção de qualquer outra troca manual
    // de categoria neste componente) as tags de detalhe.
    categoryTagId,
    ensureDetailTag,
    setCat,
    setCategoryTagId,
    setDetailTagIds,
    setDetailTagLabelById,
    setTags,
    // fincla-frontend#109 rodada 3, achado 3: mesmo canal de erro que
    // `addQuickDetailTag` já usa — sem isto, uma tag que falha ao aplicar a
    // sugestão de IA falhava 100% em silêncio (clica "Aplicar", nada muda,
    // sem explicação).
    setTxSubmitError,
  });

  const detailTagRowsAvailable = useMemo(() => {
    if (!useLiveDetailTags || !categoryTagId) return [];
    const sel = new Set(detailTagIds.map((id) => String(id)));
    return sortDetailTagRowsByLabelPt(
      detailTagRowsForCategory.filter((row) => row?.id && !sel.has(String(row.id))),
    );
  }, [useLiveDetailTags, categoryTagId, detailTagRowsForCategory, detailTagIds]);

  const addDetailTagByRow = useCallback((row) => {
    if (!row?.id) return;
    const id = String(row.id);
    // `row.name` pode vir cru do seed (ex. "health_plan") — guarda o rótulo já
    // traduzido pro chip, não o nome cru da API.
    const name = resolveDetailTagRowLabel(row);
    setDetailTagIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    if (name) setDetailTagLabelById((prev) => ({ ...prev, [id]: name }));
    setDetailTagMetaById((prev) => ({
      ...prev,
      [id]: { name: name || prev[id]?.name || id, isActive: true },
    }));
  }, []);

  const detailChipLabel = useCallback(
    (id) => {
      const sid = String(id);
      return detailTagMetaById[sid]?.name || detailTagLabelById[sid] || labelForDetailId(sid);
    },
    [detailTagMetaById, detailTagLabelById, labelForDetailId],
  );

  const isDetailTagInactive = useCallback(
    (id) => detailTagMetaById[String(id)]?.isActive === false,
    [detailTagMetaById],
  );

  // Devolve `true`/`false` (nunca lança) — o chamador usa isso pra decidir se
  // pode limpar o campo de texto (fincla-frontend#109 achado 5: ver
  // `commitNewDetailTag` abaixo).
  const addQuickDetailTag = useCallback(
    async (label) => {
      const trimmed = String(label || "").trim();
      if (!trimmed) return false;
      if (!useLiveDetailTags) {
        setTags((tg) => (tg.includes(trimmed) ? tg : [...tg, trimmed]));
        return true;
      }
      setTxSubmitError("");
      try {
        const id = await ensureDetailTag(trimmed);
        // Achado 1, rodada 5 de review #100: `ensureDetailTag` NUNCA
        // resolve pra uma linha arquivada (o hook só busca tags ativas —
        // ver useNovaTransacaoDetailTags.js) — o backend reativa em
        // `createTag` quando bate o mesmo nome de uma tag inativa. Todo id
        // que volta daqui é de uma tag ativa de verdade; não há ramo
        // `isActive` a computar (o que existiu nas rodadas 3/4 provava um
        // estado que o app não consegue produzir).
        const name = resolveQuickAddDetailTagLabel(id, detailTagRowsForCategory, trimmed);
        setDetailTagLabelById((prev) => ({ ...prev, [String(id)]: name }));
        setDetailTagMetaById((prev) => ({
          ...prev,
          [String(id)]: { name, isActive: true },
        }));
        setDetailTagIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        return true;
      } catch (err) {
        setTxSubmitError(
          typeof err?.message === "string"
            ? err.message
            : "Não foi possível adicionar a tag",
        );
        return false;
      }
    },
    [useLiveDetailTags, ensureDetailTag, detailTagRowsForCategory],
  );

  // Trava de envio em voo (fincla-frontend#109 rodada 2, achado 1): manter o
  // campo "+ nova" montado com o texto DURANTE o `await` (achado 5 da rodada
  // 1) abriu uma nova janela de corrida — Enter seguido de blur (ou dois
  // Enters em sequência) chama `commitNewDetailTag` DUAS vezes antes da 1ª
  // resolver; as duas leituras de `allDetail` (ainda sem a tag, que só entra
  // depois que a 1ª chamada termina) não acham nada e as duas criam a MESMA
  // tag — a exata duplicata que a guarda de `loading` do fincla-frontend#101
  // foi corrigida para evitar, só que por outra porta. Um `ref` (não state:
  // precisa valer no MESMO tick da 2ª chamada, antes de qualquer re-render)
  // ignora qualquer chamada enquanto uma já está em voo.
  const committingNewTagRef = useRef(false);

  /**
   * Confirma o campo "+ nova" (Enter ou perder o foco). `addQuickDetailTag`
   * é assíncrono e pode rejeitar de propósito agora (catálogo de tags ainda
   * carregando — fail-closed do fincla-frontend#101); antes desta correção o
   * chamador limpava `newTag`/fechava o campo INCONDICIONALMENTE logo após
   * disparar a chamada (`void addQuickDetailTag(...)`), sem esperar o
   * resultado — uma rejeição virou rotina e o texto digitado sumia toda vez,
   * sem nada pra tentar de novo (fincla-frontend#109 achado 5). Só limpa/fecha
   * quando a tag foi de fato resolvida ou criada.
   */
  const commitNewDetailTag = useCallback(
    async (rawValue) => {
      if (committingNewTagRef.current) return;
      committingNewTagRef.current = true;
      try {
        const ok = await addQuickDetailTag(rawValue);
        if (ok) {
          setNewTag("");
          setAddingTag(false);
        }
      } finally {
        committingNewTagRef.current = false;
      }
    },
    [addQuickDetailTag],
  );

  useEffect(() => {
    if (!open) {
      appliedModalInitStampRef.current = null;
      return;
    }
    const stamp = novaTxModalInitStamp(organizationId, novaRecorrencia, preConfig);
    if (appliedModalInitStampRef.current === stamp) return;
    appliedModalInitStampRef.current = stamp;
    // Novo stamp = nova intenção de preConfig.cartaoId (ou nenhuma) — ainda
    // não reconciliada com a lista de cartões carregada.
    preConfigCardWantAppliedRef.current = false;
    refundLateHydrateAppliedRef.current = false;
    // Reset roda com o drawer ainda ABERTO quando só o preConfig troca (ex.:
    // "novo lançamento" disparado de novo enquanto o drawer já estava
    // montado) — o efeito que zera `drawerSessionRef` só olha `open`, então
    // sem isto um handleQuickAddCard em voo da intenção anterior aplicaria
    // setCardId/setAddingCartao por cima deste formulário recém-resetado.
    drawerSessionRef.current += 1;
    setModalCardsReloadNotice("");

    const isCreatingRecurrence = novaRecorrencia;

    setTxSubmitError("");
    setTxSubmitting(false);
    setSavedMove(null);
    resetMoveState();
    setCategoryTagId(null);
    resetMobileStep();
    setReview(false);
    setSuccess(false);
    setSuccessOverlay(false);
    setCardPanelExiting(false);
    setRecurrencePanelExiting(false);
    setShowImpact(false);
    setMobileReviewImpactOpen(false);
    resetAi();
    setDescFocused(false);
    setAddingCartao(false);
    setQuickAddCardName("");
    setQuickAddCardLast4("");
    setQuickAddCardBrand(CARD_BRAND_OPTIONS[0]);
    setQuickAddCardDueDay("");
    setQuickAddCardClosingDay("");
    setQuickAddCardError("");
    setQuickAddCardSaving(false);
    setNewTag("");
    setAddingTag(false);
    setDetailTagIds([]);
    setDetailTagLabelById({});
    resetInstallmentCalc();
    setInstallments(3);
    setModalityChoice("parcelado");

    const applyValor = (v) => setAmountFromDecimal(v);

    if (isCreatingRecurrence) {
      setTipo(preConfig?.tipo || "despesa");
      applyValor(preConfig?.valorInicial);
      setDesc(preConfig?.desc || "");
      setTags([]);
      setDetailTagIds([]);
      setDetailTagLabelById({});
      // "Adicionar assinatura" no cartão abre com `fc_card`: nova recorrência já no cartão (editar mantém o comportamento de antes).
      const recurrenceCardId = !preConfig?.isEditRecorrencia && preConfig?.cartaoId != null && String(preConfig.cartaoId) ? String(preConfig.cartaoId) : "";
      setMethod(recurrenceCardId ? "credito" : "debito");
      setCardPanelOpen(Boolean(recurrenceCardId));
      setCardPanelExiting(false);
      setRecurrencePanelOpen(true);
      setRecurrencePanelExiting(false);
      setIsRecurring(true);
      setCardId(recurrenceCardId);
      setRecurrenceFrequency(preConfig?.freqRec || "mensal");
      setRecurrenceEndKind(preConfig?.encRec || "sem-fim");
      setRecurrenceValueKind(preConfig?.valorTipoRec || "fixo");
      setSelectedDayOfWeek(preConfig?.selectedDayOfWeek ?? null);
      setSelectedDayOfMonth(preConfig?.selectedDayOfMonth ?? null);
      setCustomRecurrenceInterval(preConfig?.customIntervalRec ?? 1);
      setCustomRecurrenceUnit(preConfig?.customUnitRec || "month");
      setFirstOccurrenceYmd(preConfig?.firstOccurrenceYmd || null);
      setRecurrenceRepetitions(preConfig?.encRepetitionsRec ?? 12);
      setRecurrenceEndDateYmd(preConfig?.encEndDateYmdRec || preConfig?.dataFimRec || null);
      setCat(preConfig?.cat || "");
      setSettleAccountId("");
      setAccountTouched(false);
      setTxDateYmd(initialNovaTransacaoDateYmd(organizationId, preConfig, userToday));
      return;
    }

    if (preConfig) {
      setTipo(preConfig.tipo || "despesa");
      setIsRefund(Boolean(preConfig.isEstorno));
      refund.hydrateFromPreConfig(preConfig);
      applyValor(preConfig.valorInicial);
      setDesc(preConfig.desc || "");
      setTags(Array.isArray(preConfig.tags) ? preConfig.tags : []);
      setDetailTagIds(
        Array.isArray(preConfig.detailTagIds)
          ? preConfig.detailTagIds.map((id) => String(id))
          : [],
      );
      setDetailTagMetaById(
        preConfig.detailTagMetaById && typeof preConfig.detailTagMetaById === "object"
          ? { ...preConfig.detailTagMetaById }
          : {},
      );
      setDetailTagLabelById(
        preConfig.detailTagDisplayById && typeof preConfig.detailTagDisplayById === "object"
          ? { ...preConfig.detailTagDisplayById }
          : {},
      );
      const editingTx =
        preConfig.editingTransactionId != null &&
        String(preConfig.editingTransactionId).trim() !== "";
      const prefsMerge = editingTx ? null : readStoredNovaTransacaoPrefs(organizationId);
      const m = preConfig.method || "pix";
      setMethod(typeof m === "string" ? m : "pix");
      setIsRecurring(!!preConfig.recorre);
      setRecurrenceFrequency(preConfig.freqRec || "mensal");
      setRecurrenceEndKind(preConfig.encRec || "sem-fim");
      setRecurrenceValueKind(preConfig.valorTipoRec || "fixo");
      setSelectedDayOfWeek(preConfig?.selectedDayOfWeek ?? null);
      setSelectedDayOfMonth(preConfig?.selectedDayOfMonth ?? null);
      setCustomRecurrenceInterval(preConfig?.customIntervalRec ?? 1);
      setCustomRecurrenceUnit(preConfig?.customUnitRec || "month");
      setFirstOccurrenceYmd(preConfig?.firstOccurrenceYmd || null);
      setRecurrenceRepetitions(preConfig?.encRepetitionsRec ?? 12);
      setRecurrenceEndDateYmd(preConfig?.encEndDateYmdRec || preConfig?.dataFimRec || null);
      const explicitPcCat =
        preConfig.cat != null && String(preConfig.cat).trim() !== "";
      const explicitPcCatId =
        preConfig.categoryTagId != null &&
        isUuidString(String(preConfig.categoryTagId));

      let mergedCat = "";
      if (editingTx) {
        mergedCat = preConfig.cat || "";
      } else if (explicitPcCat) {
        mergedCat = String(preConfig.cat).trim();
      } else if (prefsMerge?.cat != null) {
        const s = String(prefsMerge.cat).trim();
        if (s) mergedCat = s;
      }

      let mergedCatId = null;
      if (editingTx) {
        mergedCatId = preConfig.categoryTagId ?? null;
      } else if (explicitPcCatId) {
        mergedCatId = preConfig.categoryTagId;
      } else {
        const prefId = prefsMerge?.categoryTagId;
        if (prefId != null && isUuidString(String(prefId))) {
          mergedCatId = prefId;
        }
      }

      setCat(mergedCat);
      setCategoryTagId(mergedCatId);
      setCategoryTagIsActive(preConfig.categoryTagIsActive !== false);

      if (preConfig.modalidade) {
        setModalityChoice(preConfig.modalidade);
      } else if (m === "credito" && prefsMerge) {
        const isAvista = prefsMerge.modalidade === "avista";
        setModalityChoice(isAvista ? "avista" : "parcelado");
      }

      if (preConfig.parcelas) {
        setInstallments(preConfig.parcelas);
      } else if (m === "credito" && prefsMerge) {
        const pp = clampNovaTxPrefsParcelas(prefsMerge.parcelas);
        if (pp != null) setInstallments(pp);
      }
      if (m === "credito") {
        setCardPanelOpen(true);
        setCardPanelExiting(false);
        setRecurrencePanelOpen(!!preConfig.recorre);
        setRecurrencePanelExiting(false);
        setCardId(preConfig.cartaoId != null ? String(preConfig.cartaoId) : "");
      } else {
        setCardPanelOpen(false);
        setCardPanelExiting(false);
        setRecurrencePanelOpen(!!preConfig.recorre);
        setRecurrencePanelExiting(false);
        setCardId("");
      }
      // Editar mostra a conta GRAVADA (#266); sem ela (lançamento novo, duplicar de
      // linha sem conta) volta à padrão — nunca herda a da abertura anterior.
      setSettleAccountId(preConfig.accountId != null ? String(preConfig.accountId) : "");
      setAccountTouched(false);
      setTxDateYmd(initialNovaTransacaoDateYmd(organizationId, preConfig, userToday));
      return;
    }

    const prefs = readStoredNovaTransacaoPrefs(organizationId);
    const prefTipo = prefs.tipo === "receita" ? "receita" : "despesa";
    setTipo(prefTipo);
    setIsRefund(false);
    refund.resetAll();
    applyValor(null);
    setDesc("");
    setTags([]);
    setDetailTagIds([]);
    setDetailTagMetaById({});
    setDetailTagLabelById({});
    const prefMethod =
      normalizeStoredNovaTxPaymentMethod(prefs.method, prefTipo) ?? "pix";
    setMethod(prefMethod);
    setCardPanelOpen(prefMethod === "credito");
    setCardPanelExiting(false);
    setRecurrencePanelOpen(false);
    setRecurrencePanelExiting(false);
    setIsRecurring(false);
    setCardId(
      prefMethod === "credito" && prefs.cartaoId != null
        ? String(prefs.cartaoId)
        : "",
    );
    setRecurrenceFrequency("mensal");
    setRecurrenceEndKind("sem-fim");
    setRecurrenceValueKind("fixo");
    setSelectedDayOfWeek(null);
    setSelectedDayOfMonth(null);
    setCustomRecurrenceInterval(1);
    setCustomRecurrenceUnit("month");
    setFirstOccurrenceYmd(null);
    setRecurrenceRepetitions(12);
    setRecurrenceEndDateYmd(null);
    setCat(
      prefs.cat != null && String(prefs.cat).trim()
        ? String(prefs.cat).trim()
        : "",
    );
    if (prefMethod === "credito") {
      setModalityChoice(prefs.modalidade === "avista" ? "avista" : "parcelado");
      const pp = clampNovaTxPrefsParcelas(prefs.parcelas);
      if (pp != null) setInstallments(pp);
    }
    setSettleAccountId("");
    setAccountTouched(false);
    setTxDateYmd(initialNovaTransacaoDateYmd(organizationId, null, userToday));
  }, [open, novaRecorrencia, preConfig, organizationId]);

  // Data sugerida: acompanha o hoje do usuário até a pessoa escolher uma data (o `today`/fuso pode chegar depois de abrir).
  useEffect(() => { dateTouchedRef.current = false; }, [open, novaRecorrencia, preConfig, organizationId]);
  useEffect(() => {
    if (!open || dateTouchedRef.current) return;
    setTxDateYmd(initialNovaTransacaoDateYmd(organizationId, preConfig, userToday));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o hoje do usuário dispara; o resto tem o efeito de abertura
  }, [userToday]);

  /** Busca a lista de cartões (linhas do picker do drawer). Reusada pelo fetch inicial e pelo quick-add. */
  const fetchModalCardRows = useCallback(async () => {
    const cardRows = await listCreditCards(organizationId);
    return cardRows.map(mapCreditCardToModalPickerRow);
  }, [organizationId]);

  useEffect(() => {
    if (!open) {
      setModalityChoicealCardsRows([]);
      setModalityChoicealCardsLoading(false);
      setModalityChoicealCardsError("");
      return;
    }
    if (!organizationId || dataMode !== "live") return;

    let cancelled = false;
    setModalityChoicealCardsLoading(true);
    setModalityChoicealCardsError("");
    fetchModalCardRows()
      .then((rows) => {
        if (cancelled) return;
        setModalityChoicealCardsRows(rows);
        setModalityChoicealCardsLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setModalityChoicealCardsError(formatCreditCardsApiError(e));
        setModalityChoicealCardsRows([]);
        setModalityChoicealCardsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, organizationId, dataMode, fetchModalCardRows]);

  /** Só existe cartão pra persistir em modo live com organização conhecida — sem isso o quick-add é indisponível (ver JSX). */
  const quickAddCardAvailable = Boolean(organizationId && dataMode === "live");
  const quickAddCardDueDayNum = Number(quickAddCardDueDay);
  const quickAddCardDueDayValid =
    quickAddCardDueDay !== "" &&
    Number.isInteger(quickAddCardDueDayNum) &&
    quickAddCardDueDayNum >= 1 &&
    quickAddCardDueDayNum <= 31;
  const quickAddCardCanSubmit =
    quickAddCardAvailable &&
    Boolean(quickAddCardName) &&
    quickAddCardLast4.length === 4 &&
    quickAddCardDueDayValid &&
    isValidMonthDay(quickAddCardClosingDay) &&
    !quickAddCardSaving;

  /**
   * Cria o cartão via API (era o passo que faltava — ver comentário no
   * estado `quickAddCardSaving` acima). Só existe no modo live com
   * organização conhecida; sem isso não há onde persistir o cartão.
   * Em caso de sucesso: seleciona o cartão novo e fecha o mini-formulário
   * — isso é garantido assim que o POST volta, mesmo que a recarga da
   * lista falhe em seguida (ver comentário no catch da recarga: uma falha
   * ali não é falha de criação, e não pode se disfarçar de uma).
   */
  const handleQuickAddCard = useCallback(async () => {
    if (!quickAddCardCanSubmit) return;
    const session = drawerSessionRef.current;
    const isStale = () => drawerSessionRef.current !== session;
    setQuickAddCardSaving(true);
    setQuickAddCardError("");
    setModalCardsReloadNotice("");
    let created;
    try {
      const payload = buildCreateCreditCardPayload({
        organizationId,
        displayName: quickAddCardName,
        last4Digits: quickAddCardLast4,
        brand: quickAddCardBrand,
        dueDay: quickAddCardDueDay,
        closingDay: quickAddCardClosingDay,
      });
      created = await createCreditCardForUi(payload);
    } catch (e) {
      // Drawer fechou/reabriu (outra transação) enquanto o POST estava em
      // voo — não mexe no estado do drawer novo.
      if (!isStale()) {
        setQuickAddCardError(formatCreditCardsApiError(e));
        setQuickAddCardSaving(false);
      }
      return;
    }
    if (isStale()) return;

    // Cartão já existe no backend a partir daqui — isso não pode mais virar
    // "erro de criação" na tela, então fecha o form e seleciona o cartão já.
    setAddingCartao(false);
    setQuickAddCardName("");
    setQuickAddCardLast4("");
    setQuickAddCardBrand(CARD_BRAND_OPTIONS[0]);
    setQuickAddCardDueDay("");
    setQuickAddCardClosingDay("");
    setCardId(String(created.id));
    // Marca reconciliado: se havia preConfig.cartaoId pendente, o cartão
    // recém-criado (escolha explícita do usuário) já venceu essa disputa —
    // não deixa o efeito de auto-seleção reverter para o cartão do preConfig.
    preConfigCardWantAppliedRef.current = true;
    // `cardId` acima aponta pra um id que `modalCardsRows` ainda não tem
    // (a recarga só termina abaixo) — sem isto, o efeito de auto-seleção
    // lê esse instante como "cardId inválido" e volta pro primeiro cartão
    // da lista antes da recarga confirmar o cartão novo.
    pendingQuickAddCardIdRef.current = String(created.id);

    try {
      const rows = await fetchModalCardRows();
      if (!isStale()) {
        setModalityChoicealCardsRows(rows);
        // Só limpa a trava quando a lista REALMENTE confirma o cartão —
        // se a recarga falhar (catch abaixo), `modalCardsRows` continua sem
        // ele e a trava tem de continuar de pé (ver comentário no `if`
        // logo abaixo do catch).
        pendingQuickAddCardIdRef.current = null;
      }
    } catch (e) {
      // Falha aqui é só de RECARGA — o cartão foi criado e já está
      // selecionado. Não usa o slot de erro do quick-add (que diria
      // "criação falhou", convidando o usuário a criar um duplicado) NEM
      // `modalCardsError` (que substitui a lista inteira — derrubaria o
      // cartão recém-selecionado da tela). Usa um aviso que convive com a
      // lista renderizada normalmente.
      //
      // NÃO limpa `pendingQuickAddCardIdRef` aqui: `modalCardsRows` ainda
      // não tem o cartão criado, então limpar a trava liberaria o efeito de
      // auto-seleção pra rodar de novo (troca Débito→Crédito, preConfig
      // mudando, etc.) achando `cardId` "inválido" — e trocaria o cartão em
      // silêncio pro primeiro da lista velha, sem pista visual nenhuma
      // (o cartão novo nem aparece no picker ainda). A trava só é liberada
      // quando uma recarga (desta função ou de qualquer outra, ver efeito
      // de auto-seleção) finalmente confirmar o cartão na lista.
      if (!isStale()) {
        setModalCardsReloadNotice(
          `Cartão criado, mas não foi possível atualizar a lista agora: ${formatCreditCardsApiError(e)}`,
        );
      }
    } finally {
      if (!isStale()) setQuickAddCardSaving(false);
    }
  }, [
    quickAddCardCanSubmit,
    organizationId,
    quickAddCardName,
    quickAddCardLast4,
    quickAddCardBrand,
    quickAddCardDueDay,
    quickAddCardClosingDay,
    fetchModalCardRows,
  ]);

  const cards = useMemo(() => {
    if (organizationId && dataMode === "live") {
      const rows = [...modalCardsRows];
      rows.push({
        id: "novo",
        banco: "",
        nome: "+ Novo cartão",
        dig: "",
        disp: 0,
        novo: true,
      });
      return rows;
    }
    return MOCK_CARTOES_MODAL;
  }, [organizationId, dataMode, modalCardsRows]);

  useEffect(() => {
    if (!open) return;
    if (!(organizationId && dataMode === "live")) return;
    if (modalCardsLoading) return;
    if (method !== "credito") return;
    const realIds = modalCardsRows.map((r) => String(r.id));
    if (pendingQuickAddCardIdRef.current) {
      if (realIds.includes(pendingQuickAddCardIdRef.current)) {
        // A lista finalmente confirmou o cartão pendente — por QUALQUER
        // recarga, não só a do próprio quick-add (ex.: o usuário reabriu o
        // drawer e o fetch inicial trouxe o cartão que uma recarga anterior
        // não confirmou). Libera a trava; segue para a lógica normal abaixo.
        pendingQuickAddCardIdRef.current = null;
      } else if (cardId === pendingQuickAddCardIdRef.current) {
        // Ainda não confirmado — não mexe (ver comentário no
        // `pendingQuickAddCardIdRef` dentro de `handleQuickAddCard`).
        return;
      }
    }
    if (realIds.length === 0) return;
    const want =
      preConfig?.cartaoId != null && String(preConfig.cartaoId)
        ? String(preConfig.cartaoId)
        : null;
    // Só força `want` (preConfig.cartaoId) UMA vez por sessão do drawer —
    // na primeira vez que a lista carrega. Depois disso, uma escolha nova
    // do usuário (clique manual ou cartão recém-criado pelo quick-add) tem
    // prioridade; sem essa trava, toda recarga da lista (ex.: depois de
    // criar um cartão Y) reaplicava o cartão X do preConfig por cima da
    // seleção que o usuário acabou de fazer, sem aviso nenhum.
    // `want` pode ser o id do picker ou o public_id (URL `fc_card`): o picker sempre usa o id.
    const wantRow = want ? modalCardsRows.find((r) => String(r.id) === want || (r.publicId && String(r.publicId) === want)) : null;
    const wantId = wantRow ? String(wantRow.id) : null;
    if (wantId && !preConfigCardWantAppliedRef.current) {
      preConfigCardWantAppliedRef.current = true;
      if (cardId !== wantId) setCardId(wantId);
      return;
    }
    if (cardId && cardId !== "novo" && realIds.includes(String(cardId))) return;
    setCardId(String(realIds[0]));
  }, [
    open,
    organizationId,
    dataMode,
    modalCardsLoading,
    modalCardsRows,
    method,
    preConfig?.cartaoId,
    cardId,
  ]);

  const modalCategoryChoices = useMemo(() => {
    const FALLBACK = [
      "Alimentação", "Moradia", "Transporte", "Saúde", "Lazer", "Educação", "Vestuário", "Assinaturas", "Outros", "Receita",
    ].map((labelPt) => ({
      id: null,
      labelPt,
      iconKey: labelPt === "Receita" ? "wallet" : null,
    }));
    if (useLiveCategoryTags && categoryTagsData.categories.length > 0) {
      return categoryTagsData.categories.map((c) => ({
        id: c.id,
        labelPt: c.labelPt,
        iconKey: c.iconKey,
      }));
    }
    return FALLBACK;
  }, [useLiveCategoryTags, categoryTagsData.categories]);

  useEffect(() => {
    if (!open) return;
    setTxSubmitError("");
    // Reabrir o drawer (nova transação OU editar outra) nunca deve herdar o
    // "Tentar novamente" de uma falha anterior — senão um clique aqui dispara
    // a ação da transação ERRADA (ex.: PATCH numa edição depois de uma
    // criação que falhou). Ver issue de acompanhamento sobre estado do modal.
    setTxCreateFailed(false);
    setTxCreateErrorAmbiguous(false);
    setTxRetryConfirmPending(false);
    retryConfirmedRef.current = false;
    // Descartar o estado de falha OBRIGA a soltar a chave retida daquela
    // tentativa. Sem isso ela sobreviveria no módulo, e um lançamento com os
    // mesmos dados horas depois (café de manhã, café de tarde: mesmo valor,
    // mesma descrição, mesma data normalizada) reusaria a chave e voltaria
    // como replay — a tela diria "Registrado!" para algo que não foi criado.
    releaseFailedCreateKeys();
    if (!useLiveCategoryTags) {
      setCategoryTagId(null);
      setCategoryTagIsActive(true);
      return;
    }
    const rows = categoryTagsData.categories;
    if (!rows.length) return;
    const editingInactiveCategory =
      preConfig?.editingTransactionId != null &&
      String(preConfig.editingTransactionId).trim() !== "" &&
      preConfig?.categoryTagId &&
      preConfig?.categoryTagIsActive === false;
    if (editingInactiveCategory) {
      setCategoryTagId(String(preConfig.categoryTagId));
      setCategoryTagIsActive(false);
      if (preConfig?.cat) setCat(String(preConfig.cat));
      return;
    }
    const prefs = shouldApplyStoredNovaTxCategoryPrefs(preConfig)
      ? readStoredNovaTransacaoPrefs(organizationId)
      : null;
    const matchById =
      preConfig?.categoryTagId && isUuidString(preConfig.categoryTagId)
        ? rows.find((c) => c.id === preConfig.categoryTagId)
        : prefs?.categoryTagId && isUuidString(prefs.categoryTagId)
          ? rows.find((c) => c.id === prefs.categoryTagId)
          : null;
    const match =
      preConfig?.cat
        ? rows.find((c) => c.labelPt === preConfig.cat)
        : prefs?.cat
          ? rows.find((c) => c.labelPt === prefs.cat)
          : null;
    const row = matchById ?? match ?? rows[0];
    setCategoryTagId(row.id);
    setCat(row.labelPt);
    setCategoryTagIsActive(true);
  }, [
    open,
    useLiveCategoryTags,
    categoryTagsData.categories,
    organizationId,
    preConfig,
    preConfig?.cat,
    preConfig?.categoryTagId,
    preConfig?.categoryTagIsActive,
    preConfig?.editingTransactionId,
  ]);

  const categorySelectRows = useMemo(() => {
    const rows = modalCategoryChoices.filter((r) => r.id);
    if (
      categoryTagId != null &&
      !categoryTagIsActive &&
      cat &&
      !rows.some((r) => String(r.id) === String(categoryTagId))
    ) {
      return [
        {
          id: String(categoryTagId),
          labelPt: `${cat} (indisponível)`,
          iconKey: null,
          isInactive: true,
        },
        ...rows,
      ];
    }
    return rows;
  }, [modalCategoryChoices, categoryTagId, categoryTagIsActive, cat]);

  const inactiveSelectedDetailIds = useMemo(
    () => detailTagIds.filter((id) => isDetailTagInactive(id)),
    [detailTagIds, isDetailTagInactive],
  );

  const skipPersistNovaTxPrefs =
    novaRecorrencia ||
    (preConfig?.editingTransactionId != null &&
      String(preConfig.editingTransactionId).trim() !== "");

  useEffect(() => {
    if (!open || skipPersistNovaTxPrefs) return;
    writeStoredNovaTransacaoPrefs(
      organizationId,
      serializeNovaTxFormStateToStoredPrefs({
        tipo,
        method,
        cat,
        categoryTagId,
        modalidade: modalityChoice,
        parcelas: installments,
        cartao: cardId,
      }),
    );
  }, [
    open,
    skipPersistNovaTxPrefs,
    organizationId,
    tipo,
    method,
    cat,
    categoryTagId,
    modalityChoice,
    installments,
    cardId,
  ]);

  const periodSaldo = useNovaTransacaoPeriodSaldo({
    open,
    organizationId,
    dataMode,
    txDateYmd,
  });
  const effectiveTipo = tipo === "despesa" && isRefund ? "estorno" : tipo;

  // O saldo do período é da organização, na moeda do resumo (a base, já convertida
  // pelo backend); o lançamento é na moeda da conta dele. Noutra moeda, o valor entra
  // CONVERTIDO pela cotação do par (#503) — antes US$ 100 eram somados como R$ 100.
  // Sem cotação não há "Após": a linha diz que falta a cotação, nunca um número errado.
  const draftInBase = useDraftAmountInBase({
    enabled: periodSaldo.live && amountNum > 0,
    organizationId,
    amount: amountNum,
    from: formCurrency,
    base: periodSaldo.currency,
  });
  const saldoAposLancamento =
    draftInBase.value != null
      ? projectedBalanceAfterTx(periodSaldo.periodBalance, effectiveTipo, draftInBase.value)
      : null;
  const aposSemCotacao = draftInBase.status === "unavailable";

  const impactPanelOpen = useMemo(() => {
    if (!open) return false;
    if (isMobile) return mStep === "review" && mobileReviewImpactOpen;
    if (review) {
      return true;
    }
    return showImpact;
  }, [open, isMobile, mStep, mobileReviewImpactOpen, review, showImpact]);

  const financialImpact = useNovaTransacaoFinancialImpact({
    open,
    organizationId,
    dataMode,
    novaRecorrencia,
    recorre: isRecurring,
    impactPanelOpen,
    txDateYmd,
    categoryTagId,
    tipo: effectiveTipo,
    isRefund,
    valorNum: amountNum,
    method,
    modalidade: modalityChoice,
    parcelas: installments,
    cartao: cardId,
    accountId: effectiveAccountId,
  });

  const impactKpis = useMemo(() => {
    const empty = {
      afterVal: "—",
      afterSub: "—",
      projVal: "—",
      projSub: "—",
      projExplain: "",
      marginVal: "—",
      marginSub: "até o limite total",
      displayCat: null,
      catIconKey: null,
      catBefore: null,
      catAfter: null,
      catLimit: null,
      catPct: 0,
      catHasBudget: false,
      catOverBudget: false,
    };
    const p = financialImpact.preview;
    if (!p) return empty;

    const c = p.category;
    const hasBudget =
      c.budget_amount != null && String(c.budget_amount).trim() !== "";

    const after = parseApiDecimal(c.spent_after);
    const pctAfter = c.usage_percent_after;
    const margin = hasBudget
      ? parseApiDecimal(c.remaining_after)
      : parseApiDecimal(p.budgets_summary.total_remaining_after);

    const spentBefore = parseApiDecimal(c.spent_before);
    const spentAfter = parseApiDecimal(c.spent_after);
    const budgetAmt = parseApiDecimal(c.budget_amount);
    const usageAfter = c.usage_percent_after;

    const projMeta = financialImpact.categoryProjectionMeta;
    const projEom = projMeta?.projectedEom ?? null;
    const projInsufficient =
      tipo === "despesa" && projMeta?.projectionKind === "insufficient_history";
    // Absência nunca vira "sem dados": sem o hoje da organização o ritmo está carregando (ou a leitura falhou).
    const orgTodayStatus = financialImpact.orgTodayStatus;
    const orgTodayFailed = tipo === "despesa" && orgTodayStatus === "error";
    const orgTodayWaiting = tipo === "despesa" && !orgTodayFailed && orgTodayStatus != null && orgTodayStatus !== "ready";

    const catRowForImpact =
      categoryTagId != null && String(categoryTagId).length > 0
        ? modalCategoryChoices.find(
            (r) => r.id != null && String(r.id) === String(categoryTagId),
          )
        : modalCategoryChoices.find((r) => r.labelPt === cat);
    const displayCatResolved =
      catRowForImpact?.labelPt ?? (cat ? cat : null) ?? c.tag_name ?? null;
    const catIconKeyResolved = catRowForImpact?.iconKey ?? null;

    return {
      afterVal: fmtImpactMoney(after, financialImpact.currency),
      afterSub:
        pctAfter != null && Number.isFinite(pctAfter)
          ? `${Math.round(pctAfter)}% do orçamento desta categoria`
          : "—",
      projVal:
        tipo === "despesa" && orgTodayWaiting
          ? "…"
          : tipo === "despesa" && projInsufficient
          ? "—"
          : tipo === "despesa" && projEom != null && Number.isFinite(projEom)
            ? fmtImpactMoney(projEom, financialImpact.currency)
            : "—",
      projSub:
        tipo === "receita"
          ? "Não aplicável à receita"
          : orgTodayWaiting
            ? "Carregando…"
            : orgTodayFailed
              ? "Não foi possível carregar o dia da organização."
              : projInsufficient
            ? "Precisa de gasto real antes no mês"
            : projEom != null && Number.isFinite(projEom)
              ? "Tendência se o ritmo continuar"
              : "Sem dados para estimar o ritmo",
      projExplain:
        tipo === "despesa" && projMeta && projMeta.projectionKind !== "insufficient_history"
          ? formatProjectionCardExplain(projMeta)
          : "",
      marginVal: fmtImpactMoney(margin, financialImpact.currency),
      marginSub:
        margin != null && margin < 0
          ? "Acima do orçamento desta categoria"
          : hasBudget
            ? "restante nesta categoria"
            : "restante (visão geral)",
      displayCat: displayCatResolved,
      catIconKey: catIconKeyResolved,
      catBefore: spentBefore,
      catAfter: spentAfter,
      catLimit: budgetAmt,
      catPct: usageAfter ?? 0,
      catHasBudget: hasBudget,
      catOverBudget: (usageAfter ?? 0) >= 100,
    };
  }, [
    financialImpact.preview,
    financialImpact.currency,
    financialImpact.categoryProjectionMeta,
    financialImpact.orgTodayStatus,
    tipo,
    categoryTagId,
    cat,
    modalCategoryChoices,
  ]);

  const impactMobileSummary = useMemo(() => {
    if (!financialImpact.impactLive) return "Preview indisponível";
    if (!(amountNum > 0)) return "Informe um valor";
    if (isMobile && mStep === "review" && !mobileReviewImpactOpen) return "Toque para ver o impacto";
    if (financialImpact.previewLoading) return "Calculando…";
    const p = financialImpact.preview;
    if (!p) return "—";
    const c = p.category;
    const after = parseApiDecimal(c.spent_after);
    const pct = c.usage_percent_after;
    if (after == null) return "—";
    const pctStr =
      pct != null && Number.isFinite(pct) ? ` · ${Math.round(pct)}%` : "";
    return `${fmtImpactMoney(after, financialImpact.currency)}${pctStr}`;
  }, [
    financialImpact.impactLive,
    financialImpact.previewLoading,
    financialImpact.preview,
    financialImpact.currency,
    amountNum,
    isMobile,
    mStep,
    mobileReviewImpactOpen,
  ]);

  // Estorno (despesa + isRefund) = dinheiro voltando → verde como receita.
  const effectiveTypeIsMoneyIn = tipo === "receita" || (tipo === "despesa" && isRefund);
  const typeColor  = effectiveTypeIsMoneyIn ? T.green : T.red;
  const typeLight  = effectiveTypeIsMoneyIn ? T.greenLight : T.redLight;
  const expenseTabLabel = isRefund ? "↺ Estorno" : "↑ Despesa";
  const expenseTabColor = isRefund ? T.green : T.red;

  useEffect(() => {
    if (!isRefund) return;
    setIsRecurring(false);
    if (method === "credito") {
      setModalityChoice("avista");
      setInstallments(1);
      setCalcOpen(false);
    }
  }, [isRefund, method, setCalcOpen]);


  // Painel Recorrência — valores derivados a partir da data da transação
  // se o usuário ainda não tiver setado seus próprios.
  const firstOccurrenceDate = firstOccurrenceYmd || txDateYmd;
  const effectiveDayOfWeek = useMemo(() => {
    if (selectedDayOfWeek != null) return selectedDayOfWeek;
    if (!firstOccurrenceDate) return null;
    const d = new Date(`${firstOccurrenceDate}T12:00:00`);
    return Number.isNaN(d.getTime()) ? null : d.getDay();
  }, [selectedDayOfWeek, firstOccurrenceDate]);
  const effectiveDayOfMonth = useMemo(() => {
    if (selectedDayOfMonth != null) return selectedDayOfMonth;
    if (!firstOccurrenceDate) return null;
    const n = Number.parseInt(String(firstOccurrenceDate).slice(8, 10), 10);
    return Number.isFinite(n) ? n : null;
  }, [selectedDayOfMonth, firstOccurrenceDate]);

  /** Linha 1 do resumo: descrição da regra ("Todo dia 5", "Toda terça-feira", etc.). */
  const recurrenceRuleSummary = useMemo(() => {
    if (recurrenceFrequency === "semanal" && effectiveDayOfWeek != null) return `Toda ${DOW_LABELS_FULL[effectiveDayOfWeek]}`;
    if (recurrenceFrequency === "quinzenal" && effectiveDayOfWeek != null) return `A cada 2 semanas, ${DOW_LABELS_FULL[effectiveDayOfWeek]}`;
    if (recurrenceFrequency === "mensal" && effectiveDayOfMonth != null) return `Todo dia ${effectiveDayOfMonth} de cada mês`;
    if (recurrenceFrequency === "anual" && firstOccurrenceDate) {
      const d = new Date(`${firstOccurrenceDate}T12:00:00`);
      if (!Number.isNaN(d.getTime())) return `Todo dia ${d.getDate()} de ${MONTH_NAMES[d.getMonth()]}`;
    }
    if (recurrenceFrequency === "personalizado") {
      const n = Math.max(1, Number(customRecurrenceInterval) || 1);
      const [sing, plur] = CUSTOM_UNIT_LABEL[customRecurrenceUnit] || ["unidade","unidades"];
      return `A cada ${n} ${n === 1 ? sing : plur}`;
    }
    return FREQ_LABELS[recurrenceFrequency] || "";
  }, [recurrenceFrequency, effectiveDayOfWeek, effectiveDayOfMonth, firstOccurrenceDate, customRecurrenceInterval, customRecurrenceUnit]);

  /**
   * 1ª ocorrência que o backend vai gravar (espelha compute_first_occurrence).
   * Para monthly avança ao próximo mês se day_of_month já passou no mês corrente.
   * Para weekly/biweekly/yearly/custom usa firstOccurrenceDate como âncora literal.
   */
  const recurrenceNextOccurrence = useMemo(() => {
    if (!firstOccurrenceDate) return null;
    const anchor = new Date(`${firstOccurrenceDate}T12:00:00`);
    if (Number.isNaN(anchor.getTime())) return firstOccurrenceDate;
    const apiFreq = (
      recurrenceFrequency === "semanal" ? "weekly" :
      recurrenceFrequency === "quinzenal" ? "biweekly" :
      recurrenceFrequency === "mensal" ? "monthly" :
      recurrenceFrequency === "anual" ? "yearly" :
      recurrenceFrequency === "personalizado" ? "custom" : "monthly"
    );
    const result = computeFirstOccurrenceMath(anchor, apiFreq, {
      dayOfMonth: effectiveDayOfMonth,
      dayOfWeek: effectiveDayOfWeek,
    });
    if (!(result instanceof Date)) return firstOccurrenceDate;
    const y = result.getFullYear();
    const m = String(result.getMonth() + 1).padStart(2, "0");
    const d = String(result.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, [firstOccurrenceDate, recurrenceFrequency, effectiveDayOfMonth, effectiveDayOfWeek]);

  /** end_date calculada quando recurrenceEndKind=repeticoes (apenas para exibir no resumo). */
  const recurrenceComputedEndDate = useMemo(() => {
    if (recurrenceEndKind !== "repeticoes") return null;
    const n = Number(recurrenceRepetitions);
    if (!Number.isFinite(n) || n < 1) return null;
    const apiFreq = (
      recurrenceFrequency === "semanal" ? "weekly" :
      recurrenceFrequency === "quinzenal" ? "biweekly" :
      recurrenceFrequency === "mensal" ? "monthly" :
      recurrenceFrequency === "anual" ? "yearly" :
      recurrenceFrequency === "personalizado" ? "custom" : "monthly"
    );
    return computeEndDateFromOccurrencesMath({
      startDateYmd: firstOccurrenceDate,
      frequency: apiFreq,
      n,
      dayOfMonth: effectiveDayOfMonth,
      dayOfWeek: effectiveDayOfWeek,
      interval: customRecurrenceInterval,
      intervalUnit: customRecurrenceUnit,
    });
  }, [recurrenceEndKind, recurrenceRepetitions, recurrenceFrequency, firstOccurrenceDate, effectiveDayOfMonth, effectiveDayOfWeek, customRecurrenceInterval, customRecurrenceUnit]);

  const fmtDateBr = (ymd) => {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(String(ymd))) return "—";
    const [y, m, d] = ymd.split("-");
    return `${d}/${m}/${y}`;
  };

  const ymdFromDate = (d) => {
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return null;
    const y = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${mm}-${dd}`;
  };

  useEffect(() => {
    if (!firstOccurrenceAutoAdjustNote) return undefined;
    const id = setTimeout(() => setFirstOccurrenceAutoAdjustNote(null), 3500);
    return () => clearTimeout(id);
  }, [firstOccurrenceAutoAdjustNote]);

  /**
   * Variante A: ao mudar dia-da-semana, avança automaticamente a 1ª ocorrência
   * para o próximo dia-da-semana selecionado, garantindo que a série gravada no
   * backend já comece no dia "certo". Mostra um aviso curto para o usuário.
   */
  const handleSelectDayOfWeek = (idx) => {
    setSelectedDayOfWeek(idx);
    if (!firstOccurrenceDate) return;
    const anchor = new Date(`${firstOccurrenceDate}T12:00:00`);
    if (Number.isNaN(anchor.getTime())) return;
    if (anchor.getDay() === idx) return;
    const targetMs = anchor.getTime() + ((idx - anchor.getDay() + 7) % 7 || 7) * 24 * 60 * 60 * 1000;
    const target = new Date(targetMs);
    const nextYmd = ymdFromDate(target);
    if (nextYmd && nextYmd !== firstOccurrenceYmd) {
      setFirstOccurrenceYmd(nextYmd);
      setFirstOccurrenceAutoAdjustNote(`Primeira ocorrência ajustada para ${fmtDateBr(nextYmd)} (próxima ${DOW_LABELS_FULL[idx]}).`);
    }
  };

  /**
   * Variante A para mensal: ao mudar dia-do-mês, recalcula a 1ª ocorrência
   * espelhando o backend (mesmo mês se ainda futuro, próximo mês caso contrário).
   */
  const handleSelectDayOfMonth = (n) => {
    setSelectedDayOfMonth(n);
    if (!firstOccurrenceDate || n == null) return;
    const anchor = new Date(`${firstOccurrenceDate}T12:00:00`);
    if (Number.isNaN(anchor.getTime())) return;
    const next = computeFirstOccurrenceMath(anchor, "monthly", { dayOfMonth: n });
    const nextYmd = ymdFromDate(next);
    if (nextYmd && nextYmd !== firstOccurrenceYmd) {
      setFirstOccurrenceYmd(nextYmd);
      setFirstOccurrenceAutoAdjustNote(`Primeira ocorrência ajustada para ${fmtDateBr(nextYmd)} (próximo dia ${n}).`);
    }
  };

  const customUnitOpts = [
    { id: "day",   label: "dias" },
    { id: "week",  label: "semanas" },
    { id: "month", label: "meses" },
  ];


  /** Conta de liquidação + toggle "já paguei?" (settlement). Só p/ métodos não-cartão. */
  const renderAccountSettlement = () => {
    if (method === "credito") return null;
    const copy = settlementCopy(tipo);
    return (
      <div>
        <div style={{ ...G, fontSize: 12, fontWeight: 600, color: T.inkMid, marginBottom: 8 }}>Conta</div>
        <select
          aria-label="Conta"
          value={accountOptions.length > 0 ? effectiveAccountId : ""}
          disabled={accountOptions.length === 0}
          onChange={(e) => { setSettleAccountId(e.target.value); setAccountTouched(true); }}
          style={{ ...G, width: "100%", fontSize: 13, color: T.ink, background: T.surface, border: `1.5px solid ${T.border}`, borderRadius: 10, padding: "10px 12px", outline: "none", boxSizing: "border-box", marginBottom: 10 }}
        >
          {/* Sem lista (carregando, erro, modo demonstração): uma opção só, com o
              MESMO texto que a revisão mostra. */}
          {accountOptions.length === 0 ? <option value="">{accountLabel}</option> : null}
          {accountOptions.map((a) => (
            <option key={a.account_id} value={a.account_id}>{a.name}</option>
          ))}
          {/* Lançamento gravado numa conta que já não está na lista (desativada):
              sem esta opção o <select> exibiria a primeira conta enquanto o estado
              guarda outra — a mesma mentira do #266 por outra porta. */}
          {accountOptions.length > 0 && effectiveAccountId && !findActiveAccount(effectiveAccountId, accountOptions)
            ? <option value={effectiveAccountId}>{accountDisplayName(effectiveAccountId, accountOptions)}</option>
            : null}
        </select>
        {accountsStatus === "error" ? (
          <div role="alert" style={{ ...G, fontSize: 12, color: T.red, background: T.redLight, borderRadius: 9, padding: "7px 10px", marginBottom: 10 }}>
            Não foi possível carregar as contas.{" "}
            <button type="button" onClick={() => setAccountsReloadNonce((n) => n + 1)}
              style={{ ...G, fontSize: 12, fontWeight: 700, color: T.red, background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline" }}>
              Tentar de novo
            </button>
          </div>
        ) : null}
        {crossCurrencyMove ? (
          <AccountMoveValue
            from={moveFrom}
            to={moveTo}
            quote={moveQuote.status === "ready" ? moveQuote : null}
            loading={moveQuote.status === "loading"}
            value={moveValueText}
            onChange={setMoveValueByUser}
            onNormalize={(text) => setMoveDrafts((cur) => ({ ...cur, [movePairKey]: { text, touched: cur[movePairKey]?.touched ?? false } }))}
            originalAmount={Math.abs(amountNum || 0)}
            onUseSameNumber={() => setMoveValueByUser(formatMoneyValue(Math.abs(amountNum || 0), moveTo))}
            error={moveValueError}
          />
        ) : null}
        {moveCurrencyUnknown ? (
          <div role="alert" style={{ ...G, fontSize: 12, color: T.red, background: T.redLight, borderRadius: 9, padding: "7px 10px", marginBottom: 10 }}>
            {moveCurrencyUnknownMessage}
          </div>
        ) : null}
        <div
          role="switch"
          aria-checked={settled}
          aria-label={copy.settledToggle}
          tabIndex={0}
          onClick={() => setSettled((s) => !s)}
          onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); setSettled((s) => !s); } }}
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", background: settled ? T.greenLight : T.bg, borderRadius: 10, border: `1px solid ${settled ? T.green : T.border}`, cursor: "pointer", transition: "all 0.15s" }}
        >
          <div>
            {/* The label is the question ("Já recebi?"); the switch is the answer. It used to flip to
                "Ainda não recebi" when off, which read as the switch being ON for "not received". */}
            <div style={{ ...G, fontSize: 13, fontWeight: 600, color: T.ink }}>{copy.settledToggle}</div>
            <div data-spec="2.6.subtexto" style={{ ...G, fontSize: 11, color: T.inkLight, marginTop: 1 }}>
              {settled
                ? (paidFlowApplies ? settledSubtext({ date: txDateYmd, orgToday }) : "")
                : copy.pendingHint}
            </div>
          </div>
          <div style={{ width: 42, height: 24, borderRadius: 12, background: settled ? T.green : T.inkFaint, position: "relative", transition: "background 0.2s", flexShrink: 0 }}>
            <div style={{ position: "absolute", top: 3, left: settled ? 21 : 3, width: 18, height: 18, borderRadius: 9999, background: "#fff", transition: "left 0.2s", boxShadow: T.sm }} />
          </div>
        </div>
      </div>
    );
  };

  /** Bloco completo do painel "Recorrência" — delegado a `RecurrenceConfigPanel.jsx`. */
  const renderRecurrenceConfigBody = (compact) => (
    <RecurrenceConfigPanel
      compact={compact}
      recurrenceFrequency={recurrenceFrequency}
      setRecurrenceFrequency={setRecurrenceFrequency}
      customRecurrenceInterval={customRecurrenceInterval}
      setCustomRecurrenceInterval={setCustomRecurrenceInterval}
      customRecurrenceUnit={customRecurrenceUnit}
      setCustomRecurrenceUnit={setCustomRecurrenceUnit}
      effectiveDayOfWeek={effectiveDayOfWeek}
      effectiveDayOfMonth={effectiveDayOfMonth}
      onSelectDayOfWeek={handleSelectDayOfWeek}
      onSelectDayOfMonth={handleSelectDayOfMonth}
      firstOccurrenceDate={firstOccurrenceDate}
      setFirstOccurrenceYmd={setFirstOccurrenceYmd}
      firstOccurrenceAutoAdjustNote={firstOccurrenceAutoAdjustNote}
      setFirstOccurrenceAutoAdjustNote={setFirstOccurrenceAutoAdjustNote}
      recurrenceEndKind={recurrenceEndKind}
      setRecurrenceEndKind={setRecurrenceEndKind}
      recurrenceRepetitions={recurrenceRepetitions}
      setRecurrenceRepetitions={setRecurrenceRepetitions}
      recurrenceEndDateYmd={recurrenceEndDateYmd}
      setRecurrenceEndDateYmd={setRecurrenceEndDateYmd}
      recurrenceRuleSummary={recurrenceRuleSummary}
      recurrenceNextOccurrence={recurrenceNextOccurrence}
      recurrenceComputedEndDate={recurrenceComputedEndDate}
      fmtDateBr={fmtDateBr}
    />
  );

  // Methods by tipo
  const methodsList = tipo === "receita" ? METHODS_RECEITA : METHODS_DESPESA;

  // Fix method when tipo changes to receita; reset isRefund when leaving despesa.
  const handleSetTipo = (t) => {
    setTipo(t);
    if (t !== "despesa") {
      setIsRefund(false);
      refund.resetAll();
    }
    if (t === "receita" && (method === "credito" || method === "boleto")) setMethod("pix");
  };

  /**
   * Bloco "🔗 Linkar à compra estornada" — só renderiza quando `isRefund && tipo==='despesa'`.
   * Sub-componente em `./RefundLinkPanel.jsx`; aqui plumamos o estado/handlers.
   */
  const renderRefundLinkBlock = (variant = "desktop") => {
    if (!isRefund || tipo !== "despesa") return null;
    return (
      <RefundLinkPanel
        variant={variant}
        refundLinkedTx={refund.refundLinkedTx}
        refundPickerOpen={refund.refundPickerOpen}
        refundPickerQuery={refund.refundPickerQuery}
        refundPickerCandidates={refund.refundPickerCandidates}
        refundPickerLoading={refund.refundPickerLoading}
        onOpenPicker={refund.openPicker}
        onCloseAndReset={refund.closePickerAndReset}
        onQueryChange={refund.setRefundPickerQuery}
        onLink={refund.handleLink}
        onUnlink={refund.handleUnlink}
        currency={formCurrency}
      />
    );
  };

  const handleSave = async () => {
    // Consome a confirmação AQUI, no primeiro instante da função — não junto
    // do POST. Entre o topo e o POST existem guardas que retornam cedo
    // (categoria inativa, tags indisponíveis, valor inválido, cartão não
    // escolhido, o ramo de recorrência inteiro); consumindo lá embaixo, uma
    // delas deixava a flag `true` até reabrir o drawer, e o portão do aviso
    // era pulado num salvamento posterior que a pessoa nunca confirmou.
    // Hoje toda guarda dessas roda ANTES do portão, então o vazamento não é
    // alcançável pela UI — mas isso é ordem de linhas, não invariante: manter
    // a leitura e a limpeza colada ao `true` elimina a classe do bug.
    const retryConfirmed = retryConfirmedRef.current;
    retryConfirmedRef.current = false;
    const rawEditTxId = preConfig?.editingTransactionId;
    const editingTransactionId =
      rawEditTxId != null && Number.isFinite(Number(rawEditTxId))
        ? Number(rawEditTxId)
        : null;
    const editingTransactionIdStr =
      rawEditTxId != null && isUuidString(String(rawEditTxId))
        ? String(rawEditTxId)
        : null;

    const isEditSeries =
      Boolean(preConfig?.isEditRecorrencia) &&
      preConfig?.recId &&
      isUuidString(String(preConfig.recId));

    const shouldSaveLiveSeries =
      organizationId &&
      dataMode === "live" &&
      editingTransactionId == null &&
      editingTransactionIdStr == null &&
      (novaRecorrencia || isRecurring || isEditSeries);

    const detailIdsForApi = useLiveDetailTags ? detailTagIds : [];

    if (shouldSaveLiveSeries) {
      if (categoryTagId && !categoryTagIsActive) {
        setTxSubmitError("Selecione uma nova categoria ativa antes de salvar.");
        return;
      }
      if (inactiveSelectedDetailIds.length > 0) {
        setTxSubmitError("Remova ou substitua as tags indisponíveis antes de salvar.");
        return;
      }
      if (!categoryTagId) {
        setTxSubmitError("Escolha uma categoria da lista.");
        return;
      }
      if (!(amountNum > 0)) {
        setTxSubmitError(amountConflict ? "Confira o valor." : "Informe um valor válido.");
        return;
      }
      if (method === "credito") {
        const idNum = Number(cardId);
        if (!cardId || cardId === "novo" || !Number.isFinite(idNum)) {
          setTxSubmitError("Selecione um cartão de crédito.");
          return;
        }
      }
      setTxSubmitting(true);
      setTxSubmitError("");
      try {
        const selectedCardId = cardId;
        const cardIdNum =
          method === "credito" && selectedCardId && selectedCardId !== "novo"
            ? Number(selectedCardId)
            : null;
        const endYmd =
          recurrenceEndKind === "data" && recurrenceEndDateYmd &&
          /^\d{4}-\d{2}-\d{2}$/.test(String(recurrenceEndDateYmd))
            ? String(recurrenceEndDateYmd)
            : undefined;
        const recurrenceSharedPayload = {
          description: desc,
          value: amountNum,
          paymentMethodKey: method,
          categoryTagId,
          detailTagIds: detailIdsForApi,
          startDateYmd: firstOccurrenceDate,
          freqRec: recurrenceFrequency,
          encRec: recurrenceEndKind,
          endDateYmd: endYmd,
          valorTipoRec: recurrenceValueKind,
          categoryLabel: cat,
          cardId: Number.isFinite(cardIdNum) ? cardIdNum : null,
          dayOfWeek: effectiveDayOfWeek,
          dayOfMonth: effectiveDayOfMonth,
          interval: customRecurrenceInterval,
          intervalUnit: customRecurrenceUnit,
          repetitions: recurrenceEndKind === "repeticoes" ? Number(recurrenceRepetitions) : null,
        };
        if (isEditSeries) {
          await updateRecurringSeriesForUi(
            String(preConfig.recId),
            organizationId,
            buildUpdateRecurringSeriesPayload(recurrenceSharedPayload),
          );
        } else {
          await createRecurringSeriesForUi(
            organizationId,
            buildCreateRecurringSeriesPayload({ tipo, ...recurrenceSharedPayload }),
          );
        }
        clearNovaTransacaoSummaryCache();
        onTransactionSaved?.();
      } catch (err) {
        setTxSubmitError(formatRecurringTransactionsApiError(err));
        setTxSubmitting(false);
        return;
      }
      setTxSubmitting(false);
      setSuccessOverlay(true);
      // Auto-close: para série recorrente o overlay só tem "Fechar"
      // (não tem botão de continuação como "Nova transação"), então o usuário
      // sempre precisaria fechar na mão — o que bloqueia a interação com a
      // sidebar e com a própria lista de recorrências por causa do backdrop.
      window.setTimeout(() => { onClose(); }, 1500);
      return;
    }

    const liveOneShot =
      organizationId &&
      dataMode === "live" &&
      !novaRecorrencia &&
      (!isRecurring ||
        editingTransactionId != null ||
        editingTransactionIdStr != null);

    if (liveOneShot) {
      // Editar um lançamento cuja categoria foi apagada é permitido: o backend aceita a categoria apagada de volta em
      // `tag_ids` quando o lançamento já a tem. Para CRIAR, a categoria apagada nem aparece na lista.
      const isEditingExisting = editingTransactionIdStr != null || editingTransactionId != null;
      if (categoryTagId && !categoryTagIsActive && !isEditingExisting) {
        setTxSubmitError("Selecione uma nova categoria ativa antes de salvar.");
        return;
      }
      if (inactiveSelectedDetailIds.length > 0) {
        setTxSubmitError("Remova ou substitua as tags indisponíveis antes de salvar.");
        return;
      }
      if (!categoryTagId) {
        setTxSubmitError("Escolha uma categoria da lista.");
        return;
      }
      // Com as contas ainda chegando, o select e a revisão dizem "Carregando contas…":
      // salvar agora gravaria numa conta que a pessoa não viu.
      if (method !== "credito" && accountsStatus === "loading") {
        setTxSubmitError("Aguarde as contas carregarem para salvar.");
        return;
      }
      setTxSubmitting(true);
      setTxSubmitError("");
      setTxCreateFailed(false);
      setTxCreateErrorAmbiguous(false);
      setTxRetryConfirmPending(false);
      // Preenchido logo antes do POST; o catch usa para lembrar QUAL payload
      // falhou. Fica fora do `try` porque um erro pode acontecer antes dele.
      let attemptedCreatePayload = null;
      let createdRefund = null;
      try {
        if (method === "credito") {
          const idNum = Number(cardId);
          if (!cardId || cardId === "novo" || !Number.isFinite(idNum)) {
            setTxSubmitError("Selecione um cartão de crédito.");
            setTxSubmitting(false);
            return;
          }
        }
        let modality = null;
        let installmentsCount = null;
        if (method === "credito" && modalityChoice === "parcelado" && installments > 1) {
          modality = "installment";
          installmentsCount = installments;
        } else if (method === "credito") {
          modality = "cash";
        }
        const selectedCardId = cardId;
        const cardIdNum =
          method === "credito" && selectedCardId && selectedCardId !== "novo"
            ? Number(selectedCardId)
            : null;
        const dateIso = transactionDateIsoFromYmd(txDateYmd, userToday);
        if (isEditingExisting) {
          const effectiveTipoEdit = tipo === "despesa" && isRefund ? "estorno" : tipo;
          if (moveCurrencyUnknown) {
            setTxSubmitError(moveCurrencyUnknownMessage);
            setTxSubmitting(false);
            return;
          }
          if (crossCurrencyMove && !(moveValueNum > 0)) {
            setTxSubmitError(`Informe o valor em ${currencyInfo(moveTo).symbol} para mover para esta conta.`);
            setTxSubmitting(false);
            return;
          }
          // Update endpoint não aceita refund_of_transaction_id (backend preserva o existente).
          const updatePayload = buildUpdateTransactionPayload({
            tipo: effectiveTipoEdit,
            description: desc,
            value: amountNum,
            paymentMethodKey: method,
            categoryTagId,
            detailTagIds: detailIdsForApi,
            dateIso,
            installmentsCount,
            modality,
            cardId: Number.isFinite(cardIdNum) ? cardIdNum : null,
            recurring: isRecurring,
            // Só envia conta se a PESSOA trocou no select; sem isso o valor fica o do
            // baseline e não entra no diff (lançamento legado sem conta não ganha uma
            // em silêncio). Cartão não troca de conta: a conta dele é a do cartão.
            accountId:
              method !== "credito" && accountTouched
                ? (effectiveAccountId || null)
                : (preConfig?.editBaseline?.accountId ?? null),
            moveValue: crossCurrencyMove ? moveValueNum : null,
            moveCurrency: crossCurrencyMove ? moveTo : null,
            // Envia só o que mudou. Sem baseline (edição aberta sem hidratação da API)
            // o payload sai completo, como antes.
            baseline: editBaselineDropped ? null : (preConfig?.editBaseline ?? null),
          });
          await updateTransactionForUi(
            editingTransactionIdStr ?? editingTransactionId,
            organizationId,
            updatePayload,
          );
          setSavedMove(crossCurrencyMove ? { amount: moveValueNum, currency: moveTo } : null);
        } else {
          const createPayload = buildCreateTransactionPayload({
            organizationId,
            tipo: effectiveTipo,
            description: desc,
            value: amountNum,
            paymentMethodKey: method,
            categoryTagId,
            detailTagIds: detailIdsForApi,
            dateIso,
            installmentsCount,
            modality,
            cardId: Number.isFinite(cardIdNum) ? cardIdNum : null,
            refundOfTransactionId: isRefund ? refund.refundOfTransactionId : null,
            accountId: effectiveAccountId || null,
            // F-L5: `paid_on` = o dia escolhido (dia civil), nunca um instante; o mesmo lançamento gera o mesmo payload (chave de idempotência estável).
            paidOn: method !== "credito" && settled ? txDateYmd : null,
          });
          // Portão da confirmação inline. Pergunta ao ADAPTER se este reenvio
          // é garantidamente um replay. O modal já teve a própria conta (comparar fingerprints num `ref`),
          // e ela divergia sempre que a proteção caía por fora da mudança de
          // payload: TTL vencido, backend sem suporte, chave liberada. Nessas
          // divergências a UI escolhia o lado inseguro — prometia "não
          // duplica" e pulava a confirmação que a `main` sempre armava.
          const resendIsProtected = resendIsProtectedSafe(createPayload);
          if (txCreateFailed && txCreateErrorAmbiguous && !retryConfirmed && !resendIsProtected) {
            // Este clique não chegou a enviar nada: desfaz o "limpou o estado
            // de falha" feito no início desta função (tudo no mesmo tick
            // síncrono, então o React agrupa e a tela não pisca). Volta a
            // mensagem BASE, sem o "pode tentar sem medo": ele contradiria a
            // faixa logo abaixo e já não é verdade neste ponto.
            setTxSubmitError(lastCreateErrorBaseMessageRef.current || txSubmitError);
            setTxCreateFailed(true);
            setTxCreateErrorAmbiguous(true);
            setTxRetryConfirmPending(true);
            setTxSubmitting(false);
            return;
          }
          attemptedCreatePayload = createPayload;
          const created = await createTransactionForUi(createPayload);
          if (isRefund) createdRefund = created ?? null;
          // Sucesso: esta tentativa acabou e qualquer outra que tenha falhado
          // nesta sessão foi abandonada junto — soltar as chaves delas evita
          // que um lançamento igual, reentrado dentro do TTL, volte como
          // replay e "suma" do extrato.
          releaseFailedCreateKeys();
          lastCreateErrorBaseMessageRef.current = "";
        }
      } catch (err) {
        // Troca de conta entre moedas recusada pelo servidor (422: aporte de meta,
        // estorno, valor/moeda faltando): a mensagem vai NO campo do valor da moeda
        // nova — é ali que a pessoa decide — e também no rodapé, sem tela de sucesso.
        if (isEditingExisting && crossCurrencyMove && err?.response?.status === 422) {
          const message = formatTransactionsApiError(err);
          setMoveValueError(message);
          setTxSubmitError(message);
          setTxSubmitting(false);
          return;
        }
        // Erro na ESCRITA principal (create/update em si): a operação que a
        // pessoa pediu não foi confirmada nem depois das tentativas
        // automáticas. Guarda se o erro foi AMBÍGUO (5xx/rede: pode ter
        // gravado) — não para travar o reenvio, que a chave já protege, mas
        // para o portão acima avisar caso os dados mudem antes dele.
        const ambiguous = !isEditingExisting && isCreateTransactionErrorMaybePersisted(err);
        // A chave sobrevive ao erro? Se o adapter a liberou (mismatch, ou
        // in-flight órfão), o próximo envio é lançamento NOVO e a promessa de
        // "não duplica" deixaria de ser verdade — a mensagem específica desses
        // erros já manda conferir o extrato.
        const keyStillProtects =
          attemptedCreatePayload != null &&
          !createErrorReleasedIdempotencyKey(err) &&
          resendIsProtectedSafe(attemptedCreatePayload);
        const baseMessage = formatTransactionsApiError(err);
        lastCreateErrorBaseMessageRef.current = baseMessage;
        setTxSubmitError(
          ambiguous && keyStillProtects
            ? `${baseMessage} Pode tentar de novo sem medo: o reenvio reaproveita a mesma chave e não duplica o lançamento.`
            : baseMessage,
        );
        if (!isEditingExisting) {
          setTxCreateFailed(true);
          setTxCreateErrorAmbiguous(ambiguous);
          // Registra a tentativa para soltar a chave dela quando este drawer
          // descartar a falha. Só quando houve payload E a chave sobreviveu —
          // liberar o que o adapter já liberou não teria efeito.
          if (attemptedCreatePayload != null && !createErrorReleasedIdempotencyKey(err)) {
            const fingerprint = payloadFingerprintSafe(attemptedCreatePayload);
            if (fingerprint != null) failedCreateFingerprintsRef.current.add(fingerprint);
          }
        }
        setTxSubmitting(false);
        return;
      }
      // A escrita principal teve sucesso confirmado pelo servidor a partir
      // daqui. `clearNovaTransacaoSummaryCache`/`onTransactionSaved` são
      // side-effects locais (cache, refetch da lista do pai) — um throw
      // deles NUNCA deve fazer a tela dizer "Tentar novamente": a transação
      // já existe no servidor, reenviar duplicaria.
      try {
        clearNovaTransacaoSummaryCache();
        // `await`: mesmo sendo síncrono hoje (`bumpTransactionsList`), a prop
        // é uma costura pública — sem `await`, um callback do pai que
        // devolvesse uma promise rejeitada escaparia como unhandled
        // rejection em vez de cair neste catch. `await` num valor não-promise
        // é um no-op, então não muda o comportamento atual.
        await onTransactionSaved?.();
        if (createdRefund) await onRefundCreated?.(createdRefund);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error(
          "Falha em efeito pós-salvamento (cache/callback) — a transação já foi salva no servidor:",
          err,
        );
      }
      setTxSubmitting(false);
    }

    setSuccessOverlay(true);
  };

  // Rótulo do botão principal quando a última criação falhou. Um só, para
  // qualquer classe de erro: com `Idempotency-Key`, reenviar o mesmo
  // lançamento é tão seguro quanto qualquer "tentar de novo" — não existe
  // mais o "mesmo assim" cheio de dedos. A faixa de confirmação continua
  // existindo, mas só é armada dentro de `handleSave` quando ela ainda
  // protege alguma coisa (erro ambíguo + dados alterados desde a falha).
  const retryLabel = "Tentar novamente";
  // Clique no botão principal. `handleSave` é async; o wrapper existe para não
  // devolver a promise ao `onClick` do React.
  const handlePrimarySave = () => {
    handleSave();
  };
  const cancelAmbiguousRetry = () => setTxRetryConfirmPending(false);
  const confirmAmbiguousRetry = () => {
    setTxRetryConfirmPending(false);
    retryConfirmedRef.current = true;
    handleSave();
  };

  // Desktop-only helpers
  const goReview = () => {
    if (!moveReadyOrExplain()) return;
    setReviewDir("forward"); setReview(true);
  };
  const goBack   = () => { setReviewDir("back");    setReview(false); };

  const handleNewTransaction = () => {
    // Reset roda com o drawer ainda ABERTO (sucesso → "Nova transação",
    // sem passar por `open` virar false) — mesmo motivo do bump em cima:
    // invalida qualquer handleQuickAddCard em voo da transação anterior
    // antes de zerar o formulário.
    drawerSessionRef.current += 1;
    setModalCardsReloadNotice("");
    const prefs = readStoredNovaTransacaoPrefs(organizationId);
    const prefTipo = prefs.tipo === "receita" ? "receita" : "despesa";
    const prefMethod = normalizeStoredNovaTxPaymentMethod(prefs.method, prefTipo) ?? "pix";
    const storedCategorySelection = useLiveCategoryTags
      ? resolveStoredNovaTxCategorySelection(prefs, modalCategoryChoices, { fallbackToFirst: true })
      : {
          categoryTagId: null,
          cat:
            prefs.cat != null && String(prefs.cat).trim()
              ? String(prefs.cat).trim()
              : "",
        };
    setTipo(prefTipo);
    setIsRefund(false);
    refund.resetAll();
    resetAmount();
    setDesc(""); setTags([]); setDetailTagIds([]); setDetailTagLabelById({});
    setDetailTagMetaById({});
    setMethod(prefMethod);
    setCardPanelOpen(prefMethod === "credito"); setCardPanelExiting(false);
    setRecurrencePanelOpen(false); setRecurrencePanelExiting(false);
    setIsRecurring(false);
    setCardId(prefMethod === "credito" && prefs.cartaoId != null ? String(prefs.cartaoId) : "");
    setRecurrenceFrequency("mensal"); setRecurrenceEndKind("sem-fim"); setRecurrenceValueKind("fixo");
    setSelectedDayOfWeek(null); setSelectedDayOfMonth(null);
    setCustomRecurrenceInterval(1); setCustomRecurrenceUnit("month");
    setFirstOccurrenceYmd(null);
    setRecurrenceRepetitions(12); setRecurrenceEndDateYmd(null);
    setCat(storedCategorySelection.cat);
    setCategoryTagId(storedCategorySelection.categoryTagId);
    setCategoryTagIsActive(true);
    if (prefMethod === "credito") {
      setModalityChoice(prefs.modalidade === "avista" ? "avista" : "parcelado");
      const pp = clampNovaTxPrefsParcelas(prefs.parcelas);
      if (pp != null) setInstallments(pp);
    } else {
      setModalityChoice("parcelado"); setInstallments(3);
    }
    setSettleAccountId("");
    setAccountTouched(false);
    setSavedMove(null);
    resetMoveState();
    setTxDateYmd(initialNovaTransacaoDateYmd(organizationId, null, userToday));
    setReview(false); resetMobileStep(); setSuccess(false); setSuccessOverlay(false);
    setTxSubmitError(""); setTxSubmitting(false); setTxCreateFailed(false); setTxCreateErrorAmbiguous(false); setTxRetryConfirmPending(false); setDescError(false);
    retryConfirmedRef.current = false;
    releaseFailedCreateKeys();
    setMobileReviewImpactOpen(false); resetAi();
    setDescFocused(false); setAddingCartao(false); setQuickAddCardName(""); setQuickAddCardLast4("");
    setQuickAddCardBrand(CARD_BRAND_OPTIONS[0]); setQuickAddCardDueDay(""); setQuickAddCardClosingDay("");
    setQuickAddCardError(""); setQuickAddCardSaving(false);
    setNewTag(""); setAddingTag(false); resetInstallmentCalc(); setShowImpact(false);
    setEditBaselineDropped(true);
  };

  const PanelHeader = ({ icon: Icon, title, onCollapse }) => (
    <div style={{ padding:"15px 18px", borderBottom:`1px solid ${T.border}`, display:"flex", alignItems:"center", justifyContent:"space-between", flexShrink:0 }}>
      <div style={{ display:"flex", alignItems:"center", gap:8 }}>
        <Icon size={15} color={T.ink} />
        <span style={{ ...G, fontSize:14, fontWeight:700, color:T.ink }}>{title}</span>
      </div>
      <button onClick={onCollapse} style={{ background:"none", border:"none", cursor:"pointer", padding:4, borderRadius:6, display:"flex", alignItems:"center", justifyContent:"center" }}
        onMouseEnter={e => e.currentTarget.style.background = T.bg}
        onMouseLeave={e => e.currentTarget.style.background = "none"}>
        <X size={15} color={T.inkLight} />
      </button>
    </div>
  );

  /* ── MobileImpact — collapsible in review ── */
  const MobileImpact = () => (
      <div style={{ border:`1px solid ${T.amber}33`, borderRadius:12, overflow:"hidden" }}>
        <button onClick={() => setMobileReviewImpactOpen((v) => !v)}
          style={{ ...G, width:"100%", display:"flex", alignItems:"center", gap:8, padding:"10px 13px", background:T.amberLight, border:"none", cursor:"pointer" }}>
          <Zap size={13} color={T.amber} fill={T.amber} style={{ flexShrink:0 }} />
          <div style={{ flex:1, textAlign:"left" }}>
            <span style={{ ...G, fontSize:12, fontWeight:700, color:T.ink }}>Impacto financeiro</span>
            <span style={{ ...G, fontSize:11, color:T.amber, marginLeft:8 }}>{impactMobileSummary}</span>
          </div>
          <ChevronDown size={14} color={T.amber} style={{ transition:"transform 0.22s", transform: mobileReviewImpactOpen ? "rotate(180deg)" : "rotate(0deg)", flexShrink:0 }} />
        </button>
        {mobileReviewImpactOpen && (
          <div style={{ padding:"12px 14px", background:T.surface, borderTop:`1px solid ${T.amber}22`, display:"flex", flexDirection:"column", gap:12 }}>
            <NovaTransacaoImpactPanel
              impactLive={financialImpact.impactLive}
              financialImpact={financialImpact}
              impactKpis={impactKpis}
              amountNum={amountNum}
              modalCategoryChoices={modalCategoryChoices}
              cat={cat}
              chartHeight={64}
              marginBottom={10}
              kpiValSize={13}
              kpiTitleSize={7}
              categoryNumSize={10}
            />
          </div>
        )}
      </div>
  );

  /* ── ReviewBody (shared desktop + mobile) ── */
  const ReviewBody = ({ mobile = false } = {}) => (
    <div style={mobile ? {} : { animation: reviewDir === "forward" ? "revSlideIn 0.26s ease-out" : "revSlideBack 0.26s ease-out" }}>
      <div style={{ background: typeLight, borderBottom:`1px solid ${typeColor}18`, padding: mobile ? "14px 18px" : "14px 20px" }}>
        <div style={{ display:"flex", alignItems:"center", gap:7, marginBottom:6 }}>
          <div style={{ width:18, height:18, borderRadius:9999, background:typeColor, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
            <Check size={10} color="#fff" strokeWidth={3} />
          </div>
          <span style={{ ...G, fontSize: 11, fontWeight:700, color:typeColor, textTransform:"uppercase", letterSpacing:"0.09em" }}>
            {novaRecorrencia || isRecurring ? "Recorrência pronta para confirmar" : "Pronto para registrar"}
          </span>
        </div>
        <div style={{ ...G, fontSize:18, fontWeight:800, color:T.ink, letterSpacing:"-0.01em" }}>{desc || "(sem descrição)"}</div>
        <div style={{ display:"flex", alignItems:"baseline", gap:5, marginTop:4 }}>
          <span style={{ ...G, ...NUM, fontSize:28, fontWeight:800, color:typeColor, letterSpacing:"-0.02em" }}>
            {effectiveTypeIsMoneyIn ? "+" : "−"}{crossCurrencyMove
              ? formatMoneyPlainSpace(moveValueNum ?? 0, moveTo)
              : formatMoneyPlainSpace(amountNum || 0, formCurrency)}
          </span>
          {crossCurrencyMove && moveValueNum > 0 ? (
            <span data-testid="review-original-amount" style={{ ...G, fontSize:11, color:T.inkLight }}>
              era {formatMoneyPlainSpace(Math.abs(amountNum || 0), moveFrom)}
            </span>
          ) : null}
          {(novaRecorrencia || isRecurring) && (
            <span style={{ ...G, fontSize:12, color:typeColor, opacity:0.7 }}>
              / {FREQ_LABELS[recurrenceFrequency]?.toLowerCase() || "mês"}
            </span>
          )}
        </div>
        {(novaRecorrencia || isRecurring) && (
          <div style={{ ...G, fontSize:11, color:typeColor, opacity:0.65, marginTop:3 }}>
            {recurrenceRuleSummary || FREQ_LABELS[recurrenceFrequency]} · {ENC_LABELS[recurrenceEndKind]}
          </div>
        )}
      </div>
      <div style={{ padding: mobile ? "14px 18px" : "16px 20px", display:"flex", flexDirection:"column", gap:14 }}>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:1, background:T.border, borderRadius:12, overflow:"hidden", border:`1px solid ${T.border}` }}>
          {[
            { label:"TIPO",        val: tipo === "despesa" ? (isRefund ? "↺ Estorno" : "Despesa") : "Receita", valColor: typeColor },
            { label:"CATEGORIA",   val: cat    },
            { label:"FORMA PAG.",  val: MET_LABELS[method] || method },
            { label:"DATA",        val: formatYmdToLocaleDisplay(txDateYmd, APP_UI_LOCALE) },
            ...(isRecurring || novaRecorrencia ? [
              { label:"FREQUÊNCIA",   val: FREQ_LABELS[recurrenceFrequency] || recurrenceFrequency },
              { label:"ENCERRAMENTO", val: ENC_LABELS[recurrenceEndKind] || recurrenceEndKind },
              { label:"TIPO DE VALOR", val: recurrenceValueKind === "estimado" ? "≈ Estimado" : "Fixo" },
            ] : [
              { label:"MODALIDADE", val: method === "credito" ? (isRefund ? "Estorno em cartão (1×)" : (modalityChoice === "avista" ? "À vista (1×)" : `${installments}× de ${fmtAbs(amountNum/installments, formCurrency)}`)) : "—" },
              // Cartão: o cartão escolhido. Fora dele, a conta onde o lançamento cai (#266).
              method === "credito"
                ? { label:"CARTÃO", val: cards.find(c=>c.id===cardId)?.nome || "—" }
                : { label:"CONTA",  val: accountLabel },
            ]),
          ].map((f,i) => (
            <div key={i} style={{ background:T.surface, padding:"10px 14px" }}>
              <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:3 }}>{f.label}</div>
              <div style={{ ...G, fontSize:12, fontWeight:600, color:f.valColor || T.ink }}>{f.val}</div>
            </div>
          ))}
        </div>
        {((useLiveDetailTags && detailTagIds.length > 0) || (!useLiveDetailTags && tags.length > 0)) && (
          <div>
            <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:8 }}>Tags</div>
            <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
              {useLiveDetailTags
                ? detailTagIds.map((id) => (
                    <span key={id} style={{ ...G, fontSize:11, fontWeight:600, color:"#fff", background:isDetailTagInactive(id) ? T.amber : T.purple, padding:"4px 10px", borderRadius:9999 }}>+ {detailChipLabel(id)}{isDetailTagInactive(id) ? " (indisponível)" : ""}</span>
                  ))
                : tags.map((tag) => (
                    <span key={tag} style={{ ...G, fontSize:11, fontWeight:600, color:"#fff", background:T.purple, padding:"4px 10px", borderRadius:9999 }}>+ {tag}</span>
                  ))}
            </div>
          </div>
        )}
        {/* Impact — full on desktop, compact on mobile */}
        {!mobile && (
          <div style={{ border:`1px solid ${T.amber}33`, borderRadius:12, overflow:"hidden" }}>
            <div style={{ display:"flex", alignItems:"center", gap:7, padding:"11px 14px", background:T.amberLight, borderBottom:`1px solid ${T.amber}22` }}>
              <Zap size={13} color={T.amber} fill={T.amber} />
              <span style={{ ...G, fontSize:12, fontWeight:700, color:T.ink }}>Impacto financeiro</span>
            </div>
            <div style={{ padding:"12px 14px", background:T.surface }}>
              <NovaTransacaoImpactPanel
                impactLive={financialImpact.impactLive}
                financialImpact={financialImpact}
                impactKpis={impactKpis}
                amountNum={amountNum}
                modalCategoryChoices={modalCategoryChoices}
                cat={cat}
                chartHeight={72}
                marginBottom={12}
                kpiValSize={14}
                kpiTitleSize={8}
                categoryNumSize={11}
              />
            </div>
          </div>
        )}
        {/* Mobile impact — collapsible */}
        {mobile && MobileImpact()}
      </div>
    </div>
  );

  if (!open && !drawerClosing) return null;

  const isRecurrence = novaRecorrencia || isRecurring;

  /* ════════════════════════════════════════════════════════════
     MOBILE — Bottom sheet with dynamic steps
  ════════════════════════════════════════════════════════════ */
  if (isMobile) {
    const stepLabel = {
      1: "Valor",
      2: "Detalhes",
      card: "Cartão",
      recurrence: "Recorrência",
      review: "Confirmação",
    };
    const mobileStepInStyle = mStepAnimating
      ? { animation: "stepIn 0.22s ease-out" }
      : {};

    return (
      <div ref={shellRef} tabIndex={-1} role="dialog" aria-modal="true"
        onKeyDown={fecharComEsc}
        aria-label={preConfig ? "Editar transação" : "Nova transação"}
        style={{ position:"fixed", inset:0, zIndex:300, overflow:"hidden", display:"flex", flexDirection:"column", justifyContent:"flex-end", outline:"none", pointerEvents: successOverlay ? "none" : "auto" }}>
        <style>{`
          @keyframes sheetUp { from { transform:translateY(100%) } to { transform:translateY(0) } }
          @keyframes sheetDown { from { transform:translateY(0) } to { transform:translateY(100%) } }
          @keyframes stepIn  { from { opacity:0; transform:translateX(20px) } to { opacity:1; transform:translateX(0) } }
          @keyframes stepBack{ from { opacity:0; transform:translateX(-20px) } to { opacity:1; transform:translateX(0) } }
          @keyframes overlayContentIn { from { opacity:0; transform:translateY(14px) } to { opacity:1; transform:translateY(0) } }
          @keyframes checkBounce { from { opacity:0; transform:scale(0.4) } to { opacity:1; transform:scale(1) } }
        `}</style>
        {/* Backdrop */}
        <div onClick={beginClose} style={{ position:"absolute", inset:0, background:"rgba(15,23,35,0.5)" }} />

        {/* Sheet — re-habilita pointer-events caso o container externo esteja
            com `pointer-events:none` durante o overlay de sucesso. */}
        <div style={{ position:"relative", background:T.surface, borderRadius:"24px 24px 0 0", maxHeight:`min(94dvh, calc(100dvh - ${SAFE_TOP} - 8px))`, display:"flex", flexDirection:"column", pointerEvents: "auto", animation: drawerClosing ? "sheetDown 0.32s cubic-bezier(0.32,0.72,0,1) forwards" : "sheetUp 0.5s cubic-bezier(0.32,0.72,0,1) both", boxShadow:"0 -2px 0 rgba(0,0,0,0.05), 0 -8px 32px rgba(0,0,0,0.14), 0 -24px 80px rgba(0,0,0,0.08)" }}>

          {successOverlay && (
            <div style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:`40px 28px calc(36px + ${SAFE_BOTTOM})` }}>
              <div style={{ display:"flex", flexDirection:"column", alignItems:"center", width:"100%", animation:"overlayContentIn 0.3s cubic-bezier(0.32,0.72,0,1)" }}>
                <div style={{ width:80, height:80, borderRadius:"50%", background:T.greenLight, display:"flex", alignItems:"center", justifyContent:"center", marginBottom:22, animation:"checkBounce 0.55s cubic-bezier(0.34,1.56,0.64,1) 0.1s both" }}>
                  <Check size={36} color={T.green} strokeWidth={2.5} />
                </div>
                <div style={{ ...G, fontSize:22, fontWeight:800, color:T.ink, textAlign:"center", marginBottom:6 }}>
                  {isRecurrence ? "Recorrência salva!" : (tipo==="despesa" ? (isRefund ? "Estorno registrado!" : "Despesa registrada!") : "Receita registrada!")}
                </div>
                <div style={{ ...G, ...NUM, fontSize:28, fontWeight:800, color:typeColor, marginBottom:8 }}>
                  {tipo==="despesa" ? "−" : "+"}{savedMove ? formatMoneyPlainSpace(savedMove.amount, savedMove.currency) : formatMoneyPlainSpace(amountNum || 0, formCurrency)}
                </div>
                {desc && <div style={{ ...G, fontSize:13, color:T.inkMid, textAlign:"center", marginBottom:36, maxWidth:280, lineHeight:1.5 }}>{desc}</div>}
                <div style={{ display:"flex", flexDirection:"column", gap:10, width:"100%", maxWidth:320 }}>
                  {!isRecurrence && (
                    <button onClick={handleNewTransaction}
                      style={{ ...G, width:"100%", padding:"14px", borderRadius:12, border:"none", background:T.ink, fontSize:14, fontWeight:700, color:"#fff", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:8, transition:"opacity 0.15s" }}
                      onMouseEnter={e=>e.currentTarget.style.opacity="0.85"} onMouseLeave={e=>e.currentTarget.style.opacity="1"}>
                      <Plus size={15}/> Nova transação
                    </button>
                  )}
                  <button onClick={beginClose}
                    style={{ ...G, width:"100%", padding:"13px", borderRadius:12, border:`1px solid ${T.border}`, background:T.surface, fontSize:14, fontWeight:600, color:T.inkMid, cursor:"pointer", transition:"background 0.15s" }}
                    onMouseEnter={e=>e.currentTarget.style.background=T.bg} onMouseLeave={e=>e.currentTarget.style.background=T.surface}>
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          )}

          {!successOverlay && <>
          {/* Handle */}
          <div style={{ display:"flex", justifyContent:"center", padding:"10px 0 4px" }}>
            <div style={{ width:36, height:4, borderRadius:99, background:T.inkFaint }} />
          </div>

          {/* Step dots + header */}
          <div style={{ padding:"4px 20px 12px", borderBottom:`1px solid ${T.border}`, flexShrink:0 }}>
            {/* Progress dots */}
            <div style={{ display:"flex", justifyContent:"center", gap:5, marginBottom:10 }}>
              {mStepsFlow.map((s, i) => (
                <div key={s} style={{ width: s === mStep ? 18 : 6, height:6, borderRadius:99, background: i < mCurrentIdx ? T.inkFaint : s === mStep ? T.ink : T.border, transition:"all 0.25s" }} />
              ))}
            </div>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
              <div>
                <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em" }}>
                  Step {mCurrentIdx + 1} de {mTotalSteps}
                </div>
                <div style={{ ...G, fontSize:16, fontWeight:800, color:T.ink, marginTop:1 }}>{stepLabel[mStep]}</div>
              </div>
              <button onClick={beginClose} style={{ background:T.grayLight, border:"none", cursor:"pointer", padding:7, borderRadius:9, display:"flex" }}>
                <X size={16} color={T.inkMid} />
              </button>
            </div>
          </div>

          <ClientAccountStrip kind="entry" isMobile />
          {/* Scrollable step content */}
          <div style={{ flex:1, overflowY:"auto" }}>

            {/* ── STEP 1: Tipo + Valor + Descrição ── */}
            {mStep === 1 && (
              <div style={{ padding:"18px 20px", display:"flex", flexDirection:"column", gap:16, ...mobileStepInStyle }}>
                {/* Tipo tabs */}
                <div style={{ display:"flex", background:T.grayLight, borderRadius:11, padding:3, gap:2 }}>
                  {[["despesa", expenseTabLabel, expenseTabColor], ["receita", "↓ Receita", T.green]].map(([t, label, color]) => (
                    <button key={t} onClick={() => handleSetTipo(t)}
                      style={{ ...G, flex:1, padding:"10px 0", borderRadius:9, border:"none", fontSize:13, fontWeight:700, cursor:"pointer",
                        background: tipo === t ? T.surface : "transparent",
                        color: tipo === t ? color : T.inkMid,
                        boxShadow: tipo === t ? T.sm : "none",
                        transition:"all 0.18s" }}>
                      {label}
                    </button>
                  ))}
                </div>

                {/* Valor — hero */}
                <div style={{ textAlign:"center" }}>
                  <div style={{ ...G, fontSize:13, fontWeight:600, color:T.inkLight, marginBottom:4 }}>Valor</div>
                  <div style={{ display:"flex", alignItems:"baseline", justifyContent:"center", gap:6 }}>
                    <span data-testid="amount-currency-symbol" style={{ ...G, fontSize:22, fontWeight:700, color:T.inkLight }}>{currencyInfo(formCurrency).symbol}</span>
                    <input
                      ref={amountInputRef}
                      value={amount}
                      onChange={() => {}}
                      onKeyDown={handleAmountKey}
                      onPaste={handleAmountPaste}
                      placeholder="0,00"
                      inputMode="numeric"
                      style={{
                        ...G,
                        ...NUM,
                        fontSize: 48,
                        fontWeight: 800,
                        color: cents === 0 ? T.inkGhost : T.ink,
                        border: "none",
                        outline: "none",
                        background: "transparent",
                        letterSpacing: "-0.02em",
                        width: "100%",
                        maxWidth: 240,
                        textAlign: "center",
                      }}
                    />
                  </div>
                  {amountNoteEl}
                  {/* Parcela + saldo — same row, pill style */}
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:8, marginTop:6, flexWrap:"wrap" }}>
                    {!isRefund && method === "credito" && modalityChoice === "parcelado" && installments > 1 && amountNum > 0 && (
                      <span style={{ ...G, ...NUM, display:"inline-flex", alignItems:"center",
                        fontSize:13, fontWeight:700, color:T.blue,
                        background:T.blueLight, padding:"3px 10px", borderRadius:99 }}>
                        {installments}× {currencyInfo(formCurrency).symbol} {(amountNum/installments).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}
                      </span>
                    )}
                    {periodSaldo.live ? (
                      <span style={{ ...G, fontSize:11, color:T.inkLight }}>
                        {periodSaldo.loading ? (
                          <>Resultado do mês: …</>
                        ) : periodSaldo.error ? (
                          <>Resultado do mês indisponível</>
                        ) : (
                          <>
                            Resultado do mês:{" "}
                            <span style={{ color:T.blue, fontWeight:600 }}>{fmtSaldoLine(periodSaldo.periodBalance, periodSaldo.currency)}</span>
                            {amountNum > 0 && saldoAposLancamento != null ? (
                              <>
                                {" · "}
                                Após:{" "}
                                <span
                                  style={{
                                    color: saldoAposLancamento >= 0 ? T.green : T.red,
                                    fontWeight: 600,
                                  }}
                                >
                                  {fmtSaldoLine(saldoAposLancamento, periodSaldo.currency)}
                                </span>
                              </>
                            ) : amountNum > 0 && aposSemCotacao ? (
                              <>{" · "}Após: sem cotação {currencyInfo(formCurrency).symbol} → {currencyInfo(periodSaldo.currency).symbol}</>
                            ) : null}
                          </>
                        )}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Toggle Estorno — só na aba Despesa, abaixo do VALOR (mobile) */}
                {tipo === "despesa" && (
                  <button
                    type="button"
                    onClick={() => setIsRefund((v) => !v)}
                    style={{
                      ...G,
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "12px 14px",
                      borderRadius: 12,
                      border: `1px solid ${isRefund ? T.green : T.border}`,
                      background: isRefund ? T.greenLight : T.surface,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <RotateCcw size={16} color={isRefund ? T.green : T.inkMid} />
                    <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: isRefund ? T.green : T.ink }}>
                      {isRefund ? "Lançando como estorno" : "Isto é um estorno?"}
                    </span>
                    <span
                      aria-hidden
                      style={{
                        width: 32,
                        height: 18,
                        borderRadius: 9999,
                        background: isRefund ? T.green : T.border,
                        position: "relative",
                      }}
                    >
                      <span
                        style={{
                          position: "absolute",
                          top: 2,
                          left: isRefund ? 16 : 2,
                          width: 14,
                          height: 14,
                          borderRadius: 9999,
                          background: "#fff",
                          transition: "left 0.15s",
                        }}
                      />
                    </span>
                  </button>
                )}

                {renderRefundLinkBlock("mobile")}

                {/* Descrição */}
                <div>
                  <div style={{ ...G, fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:8, display:"flex", alignItems:"center", gap:6 }}>
                    Descrição
                    <span style={{ ...G, fontSize: 11, fontWeight:700, color:T.purple, background:T.purpleLight, padding:"1px 7px", borderRadius:99, display:"flex", alignItems:"center", gap:3 }}>
                      <Star size={8} fill={T.purple} /> IA
                    </span>
                  </div>
                  <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Ex: Mercado Extra, academia..."
                    style={{ ...G, width:"100%", padding:"13px 14px", borderRadius:12, border:`1px solid ${T.border}`, fontSize:15, color:T.ink, outline:"none", background:T.surface, transition:"border-color 0.15s" }}
                    onFocus={e => e.target.style.borderColor = T.blue}
                    onBlur={e => e.target.style.borderColor = T.border} />

                  {/* AI chip */}
                  {aiSuggestion && !aiApplied && (
                    <button onClick={applyAi}
                      style={{ ...G, marginTop:8, width:"100%", display:"flex", alignItems:"center", gap:8, padding:"10px 14px", background:T.purpleLight, border:`1px solid ${T.purple}33`, borderRadius:10, cursor:"pointer", textAlign:"left" }}>
                      <Star size={12} fill={T.purple} color={T.purple} style={{ flexShrink:0 }} />
                      <div style={{ flex:1 }}>
                        <span style={{ ...G, fontSize:11, color:T.purple, fontWeight:700 }}>IA identificou: </span>
                        <span style={{ ...G, fontSize:11, color:T.ink }}>{aiSuggestion.cat}</span>
                        <span style={{ ...G, fontSize:11, color:T.inkMid }}> · {aiSuggestion.tags.map(t => `#${t}`).join(" ")}</span>
                      </div>
                      <span style={{ ...G, fontSize: 11, fontWeight:700, color:T.purple }}>Aplicar →</span>
                    </button>
                  )}
                  {aiApplied && (
                    <div style={{ ...G, marginTop:8, display:"flex", alignItems:"center", gap:6, padding:"8px 12px", background:T.greenLight, borderRadius:9 }}>
                      <Check size={11} color={T.green} strokeWidth={2.5} />
                      <span style={{ fontSize:11, color:T.green, fontWeight:600 }}>Categoria e tags aplicadas automaticamente</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── STEP 2: Categoria + Método + Recorrência ── */}
            {mStep === 2 && (
              <div style={{ padding:"18px 20px", display:"flex", flexDirection:"column", gap:18, ...mobileStepInStyle }}>

                {/* Categoria */}
                <div>
                  <div style={{ ...G, fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:10 }}>Categoria</div>
                  <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
                    {(categorySelectRows.some((r) => r.isInactive) ? categorySelectRows : modalCategoryChoices).map((row) => {
                      // A categoria apagada (edição) aparece como chip selecionado; sem ela a lista é a de sempre (inclusive a de demonstração, de ids nulos).
                      const selected = row.isInactive || cat === row.labelPt;
                      return (
                      <button key={row.id || row.labelPt} onClick={() => { if (row.isInactive) return; setCat(row.labelPt); setCategoryTagId(row.id); setCategoryTagIsActive(true); setDetailTagIds([]); setDetailTagLabelById({}); }}
                        style={{ ...G, display:"flex", alignItems:"center", gap:5, padding:"8px 12px", borderRadius:99, border:`1.5px solid ${selected ? T.ink : T.border}`, background:selected ? T.ink : T.surface, color:selected ? "#fff" : T.inkMid, fontSize:12, fontWeight:600, cursor:"pointer", transition:"all 0.15s" }}>
                        <CategoryLucideIcon iconKey={row.iconKey} labelPt={row.labelPt} size={15} color={selected ? "#fff" : T.inkMid} />
                        {row.labelPt}
                      </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div style={{ ...G, fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:10 }}>{preConfig?.purchaseDateEdit ? "Data da compra" : "Data"}</div>
                  <LocaleDatePicker
                    id="nova-tx-date-mobile"
                    variant="mobile"
                    locale={APP_UI_LOCALE}
                    value={txDateYmd}
                    onChange={(v) => {
                      dateTouchedRef.current = true; setTxDateYmd(v);
                      writeStoredNovaTransacaoDate(organizationId, v, userToday);
                    }}
                  />
                  <InstallmentDueNote preConfig={preConfig} />
                  {paidFlowApplies ? <OrgDayHint date={txDateYmd} settled={settled} method={method} /> : null}
                </div>

                {/* Método de pagamento */}
                <div>
                  <div style={{ ...G, fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:10 }}>Forma de pagamento</div>
                  <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                    {methodsList.map(([id, label]) => (
                      <button key={id} onClick={() => setMethod(id)}
                        style={{ ...G, flex:1, minWidth:70, padding:"10px 8px", borderRadius:10, border:`1.5px solid ${method === id ? T.ink : T.border}`, background:method === id ? T.ink : T.surface, color:method === id ? "#fff" : T.inkMid, fontSize:12, fontWeight:600, cursor:"pointer", textAlign:"center", transition:"all 0.15s" }}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Conta de liquidação + "já paguei?" (Fase 0) */}
                {renderAccountSettlement()}

                {/* Recorrência toggle — escondido em modo estorno (v1: refund não pode ser recorrente) */}
                {!isRefund && (
                  <div onClick={() => { setIsRecurring(r => { if (!r) setModalityChoice("avista"); return !r; }); }}
                    style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"14px 16px", background:isRecurring ? T.blueLight : T.bg, borderRadius:12, border:`1px solid ${isRecurring ? T.blue : T.border}`, cursor:"pointer", transition:"all 0.18s" }}>
                    <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                      <Repeat size={16} color={isRecurring ? T.blue : T.inkLight} />
                      <div>
                        <div style={{ ...G, fontSize:13, fontWeight:600, color:T.ink }}>Transação recorrente</div>
                        <div style={{ ...G, fontSize:11, color:T.inkLight, marginTop:1 }}>Repetir automaticamente</div>
                      </div>
                    </div>
                    <div style={{ width:42, height:24, borderRadius:12, background:isRecurring ? T.blue : T.inkFaint, position:"relative", transition:"background 0.2s", flexShrink:0 }}>
                      <div style={{ position:"absolute", top:3, left:isRecurring ? 21 : 3, width:18, height:18, borderRadius:9999, background:"#fff", transition:"left 0.2s", boxShadow:T.sm }} />
                    </div>
                  </div>
                )}

                {/* Tags */}
                <div>
                  <div style={{ ...G, fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:10 }}>Tags</div>
                  {detailTagsError ? (
                    <div style={{ ...G, fontSize:11, color:T.red, marginBottom:8 }}>{detailTagsError}</div>
                  ) : null}
                  <div style={{ display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}>
                    {useLiveDetailTags
                      ? detailTagIds.map((id) => (
                          <span key={id} onClick={() => {
                            const sid = String(id);
                            setDetailTagIds((prev) => prev.filter((x) => String(x) !== sid));
                            setDetailTagLabelById((prev) => {
                              const next = { ...prev };
                              delete next[sid];
                              return next;
                            });
                            setDetailTagMetaById((prev) => {
                              const next = { ...prev };
                              delete next[sid];
                              return next;
                            });
                          }}
                            style={{ ...G, fontSize:12, fontWeight:600, color:"#fff", background:isDetailTagInactive(id) ? T.amber : T.purple, padding:"5px 11px", borderRadius:9999, cursor:"pointer", display:"flex", alignItems:"center", gap:5 }}>
                            + {detailChipLabel(id)}{isDetailTagInactive(id) ? " (indisponível)" : ""} <span style={{ opacity:0.7, fontSize: 11 }}>✕</span>
                          </span>
                        ))
                      : tags.map((tag) => (
                          <span key={tag} onClick={() => setTags((ts) => ts.filter((t) => t !== tag))}
                            style={{ ...G, fontSize:12, fontWeight:600, color:"#fff", background:T.purple, padding:"5px 11px", borderRadius:9999, cursor:"pointer", display:"flex", alignItems:"center", gap:5 }}>
                            + {tag} <span style={{ opacity:0.7, fontSize: 11 }}>✕</span>
                          </span>
                        ))}
                    {detailTagRowsAvailable.map((row) => (
                      <span
                        key={row.id}
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.preventDefault();
                          addDetailTagByRow(row);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            addDetailTagByRow(row);
                          }
                        }}
                        style={{ ...G, fontSize:12, color:T.inkMid, background:T.grayLight, padding:"5px 11px", borderRadius:9999, cursor:"pointer" }}
                      >
                        {resolveDetailTagRowLabel(row)}
                      </span>
                    ))}
                    {NOVA_TX_QUICK_DETAIL_LABELS.filter((t) => {
                      if (!useLiveDetailTags) return !tags.includes(t);
                      if (findByLabel(t)) return false;
                      return true;
                    }).map((t) => (
                      <span key={t} role="button" tabIndex={0}
                        onClick={(e) => { e.preventDefault(); void addQuickDetailTag(t); }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void addQuickDetailTag(t); } }}
                        style={{ ...G, fontSize:12, color:T.inkMid, background:T.grayLight, padding:"5px 11px", borderRadius:9999, cursor:"pointer" }}>{t}</span>
                    ))}
                    {addingTag ? (
                      <input autoFocus value={newTag} onChange={e => setNewTag(e.target.value)}
                        onKeyDown={e => { if(e.key==="Enter"&&newTag.trim()){ void commitNewDetailTag(newTag); } if(e.key==="Escape"){e.stopPropagation();setNewTag("");setAddingTag(false);} }}
                        onBlur={() => { if(newTag.trim()){ void commitNewDetailTag(newTag); } else { setNewTag(""); setAddingTag(false); } }}
                        style={{ ...G, fontSize:12, color:T.blue, border:`1px dashed ${T.blue}`, padding:"4px 10px", borderRadius:9999, outline:"none", width:90, background:"transparent" }} />
                    ) : (
                      <span onClick={() => setAddingTag(true)} style={{ ...G, fontSize:12, color:T.blue, border:`1px dashed ${T.blue}`, padding:"4px 10px", borderRadius:9999, cursor:"pointer" }}>+ nova</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── STEP CARTÃO ── */}
            {mStep === "card" && (
              <div style={{ padding:"18px 20px", display:"flex", flexDirection:"column", gap:16, ...mobileStepInStyle }}>
                <div>
                  <div style={{ ...G, fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:10 }}>Selecionar cartão</div>
                  {modalCardsReloadNotice && (
                    <div style={{ ...G, fontSize:11, color:T.amber, background:T.amberLight, border:`1px solid ${T.amber}33`, borderRadius:9, padding:"8px 10px", marginBottom:8, lineHeight:1.5 }}>
                      {modalCardsReloadNotice}
                    </div>
                  )}
                  <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                    {organizationId && dataMode === "live" && modalCardsLoading && modalCardsRows.length === 0 ? (
                      <div style={{ ...G, fontSize:12, color:T.inkLight, padding:"12px 0" }}>Carregando cartões…</div>
                    ) : organizationId && dataMode === "live" && modalCardsError ? (
                      <div style={{ ...G, fontSize:12, color:T.red, padding:"12px 0" }}>{modalCardsError}</div>
                    ) : cards.filter(c => !c.novo).length === 0 ? (
                      <div style={{ ...G, fontSize:12, color:T.inkLight, padding:"12px 0" }}>
                        Nenhum cartão cadastrado. Use &quot;+ Novo cartão&quot; no painel desktop ou cadastre em Cartões.
                      </div>
                    ) : null}
                    {!(organizationId && dataMode === "live" && modalCardsLoading && modalCardsRows.length === 0) &&
                      !modalCardsError &&
                      cards.filter(c => !c.novo).map(c => (
                      <div key={c.id} onClick={() => setCardId(c.id)}
                        style={{ display:"flex", alignItems:"center", gap:12, padding:"14px 16px", borderRadius:14, border:`2px solid ${cardId === c.id ? T.ink : T.border}`, background:cardId === c.id ? T.ink : T.surface, cursor:"pointer", transition:"all 0.15s" }}>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ ...G, fontSize: 11, fontWeight:700, color:cardId===c.id?"rgba(255,255,255,0.5)":T.inkLight, letterSpacing:"0.08em", marginBottom:2 }}>{c.banco}</div>
                          <div style={{ ...G, fontSize:14, fontWeight:700, color:cardId===c.id?"#fff":T.ink }}>{c.nome}</div>
                          <div style={{ ...G, ...NUM, fontSize: 11, color:cardId===c.id?"rgba(255,255,255,0.5)":T.inkLight, marginTop:1 }}>···· {c.dig}</div>
                        </div>
                        <div style={{ textAlign:"right" }}>
                          {cardHasNoLimit(c)
                            ? <div style={{ ...G, fontSize: 11, color:cardId===c.id?"rgba(255,255,255,0.6)":T.inkLight }}>Limite não informado</div>
                            : <>
                              <div style={{ ...G, ...NUM, fontSize:13, fontWeight:700, color:cardId===c.id?"#86efac":T.green }}>{fmtCardAvailable(c)}</div>
                              <div style={{ ...G, fontSize: 11, color:cardId===c.id?"rgba(255,255,255,0.4)":T.inkLight }}>disponível</div>
                            </>}
                        </div>
                        {cardId===c.id && <div style={{ width:16, height:16, borderRadius:9999, background:"#fff", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}><Check size={10} color={T.ink} /></div>}
                      </div>
                    ))}
                  </div>
                </div>
                {!isRefund && (
                  <div>
                    <div style={{ ...G, fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:10 }}>Modalidade</div>
                    <div style={{ display:"flex", gap:8 }}>
                      {[["avista","À vista","1× sem juros"],["parcelado","Parcelado","Dividir em parcelas"]].map(([id, label, sub]) => {
                        const disabled = id === "parcelado" && isRecurring;
                        const selected = modalityChoice === id;
                        return (
                          <button key={id} onClick={() => !disabled && setModalityChoice(id)}
                            style={{ flex:1, padding:"12px", borderRadius:12,
                              border:`1.5px solid ${disabled ? T.border : selected ? T.ink : T.border}`,
                              background: disabled ? T.grayLight : selected ? T.ink : T.surface,
                              cursor: disabled ? "not-allowed" : "pointer",
                              textAlign:"left", transition:"all 0.15s", opacity: disabled ? 0.5 : 1 }}>
                            <div style={{ ...G, fontSize:13, fontWeight:700, color: disabled ? T.inkFaint : selected?"#fff":T.ink }}>{label}</div>
                            <div style={{ ...G, fontSize: 11, color: disabled ? T.inkFaint : selected?"rgba(255,255,255,0.5)":T.inkLight, marginTop:2 }}>
                              {disabled ? "Indisponível com recorrência" : sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {isRefund && (
                  <div style={{ ...G, fontSize:11, color:T.inkMid, padding:"10px 12px", background:T.greenLight, borderRadius:10, border:`1px solid ${T.green}33` }}>
                    <strong style={{ color:T.green }}>↺ Estorno em cartão:</strong> sempre 1 parcela na fatura cuja janela contém a data — sem opção de parcelamento.
                  </div>
                )}
                {!isRefund && modalityChoice === "parcelado" && (
                  <div>
                    <div style={{ ...G, fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:10 }}>Parcelas</div>
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:8 }}>
                      {PARCELA_PRESETS.map(p => (
                        <button key={p} onClick={() => setInstallments(p)} style={{ padding:"10px 4px", borderRadius:10, border:`1.5px solid ${installments===p ? T.ink : T.border}`, background:installments===p ? T.ink : T.surface, cursor:"pointer", textAlign:"center", transition:"all 0.15s" }}>
                          <div style={{ ...G, fontSize:13, fontWeight:700, color:installments===p?"#fff":T.ink }}>{p}×</div>
                          <div style={{ ...G, ...NUM, fontSize: 11, color:installments===p?"rgba(255,255,255,0.5)":T.inkLight, marginTop:1 }}>{amountNum > 0 ? `${currencyInfo(formCurrency).symbol}${(amountNum/p).toFixed(0)}` : "—"}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {/* Aviso academia */}
                {isRecurring && modalityChoice === "avista" && (
                  <div style={{ display:"flex", gap:8, padding:"10px 12px", background:T.amberLight, border:`1px solid ${T.amber}44`, borderRadius:10 }}>
                    <span style={{ fontSize:14, flexShrink:0 }}>⚠️</span>
                    <span style={{ ...G, fontSize:11, color:T.inkMid, lineHeight:1.55 }}>Recorrente + à vista: será cobrado <strong style={{ color:T.ink }}>1× por mês</strong> no cartão selecionado.</span>
                  </div>
                )}
              </div>
            )}

            {/* ── STEP RECORRÊNCIA ── */}
            {mStep === "recurrence" && (
              <div style={{ padding:"18px 20px", ...mobileStepInStyle }}>
                {renderRecurrenceConfigBody(true)}
              </div>
            )}

            {/* ── REVIEW ── */}
            {mStep === "review" && ReviewBody({ mobile: true })}

          </div>

          {/* Footer with navigation. A barrinha de início do iPhone (área segura de baixo) fica FORA do botão. */}
          <div style={{ padding:"14px 20px", paddingBottom:`calc(14px + ${SAFE_BOTTOM})`, borderTop:`1px solid ${T.border}`, background:T.surface, flexShrink:0 }}>
            {txSubmitError && (
              <div style={{ ...G, fontSize:12, fontWeight:600, color:T.red, marginBottom:10, textAlign:"center" }}>{txSubmitError}</div>
            )}
            {mStep === "review" ? (
              <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                {!desc.trim() && (
                  <div style={{ ...G, fontSize:12, fontWeight:600, color:T.red, display:"flex", alignItems:"center", gap:6, padding:"8px 12px", background:`${T.red}11`, borderRadius:8 }}>
                    <AlertTriangle size={13} color={T.red} /> Volte e adicione uma descrição para confirmar.
                  </div>
                )}
                {txRetryConfirmPending ? (
                  <div style={{ display:"flex", flexDirection:"column", gap:8, padding:"10px 12px", background:T.amberLight, border:`1px solid ${T.amberBorder}`, borderRadius:10 }}>
                    <span style={{ ...G, fontSize:12, fontWeight:600, color:T.ink, lineHeight:1.4 }}>
                      Este envio é um lançamento novo, e o anterior pode ter sido registrado. Confira seu extrato antes de continuar.
                    </span>
                    <div style={{ display:"flex", gap:8 }}>
                      <button onClick={cancelAmbiguousRetry}
                        style={{ ...G, flex:1, padding:"11px", borderRadius:10, border:`1px solid ${T.border}`, background:T.surface, fontSize:13, fontWeight:600, color:T.inkMid, cursor:"pointer" }}>
                        Cancelar
                      </button>
                      <button onClick={confirmAmbiguousRetry}
                        style={{ ...G, flex:1, padding:"11px", borderRadius:10, border:"none", background:T.amber, fontSize:13, fontWeight:700, color:T.ink, cursor:"pointer" }}>
                        Registrar assim mesmo
                      </button>
                    </div>
                  </div>
                ) : (
                <div style={{ display:"flex", gap:10 }}>
                <button onClick={goPrev} style={{ ...G, display:"flex", alignItems:"center", gap:5, padding:"13px 16px", borderRadius:12, border:`1px solid ${T.border}`, background:T.surface, fontSize:14, fontWeight:600, color:T.inkMid, cursor:"pointer" }}>
                  <ChevronLeft size={16} /> Editar
                </button>
                <button onClick={handlePrimarySave} disabled={txSubmitting || !desc.trim()}
                  style={{ ...G, flex:1, padding:"13px", borderRadius:12, border:"none",
                    background:success ? T.green : (txSubmitting || !desc.trim()) ? T.inkFaint : typeColor,
                    fontSize:14, fontWeight:800,
                    color:"#fff",
                    cursor:(txSubmitting || !desc.trim()) ? "not-allowed" : "pointer", opacity:(txSubmitting || !desc.trim()) ? 0.75 : 1, display:"flex", alignItems:"center", justifyContent:"center", gap:7, transition:"background 0.25s" }}>
                  {success ? <><Check size={16} /> {isRecurring || novaRecorrencia ? "Recorrência salva!" : "Registrado!"}</> : (isRecurring || novaRecorrencia ? "Confirmar recorrência" : (txSubmitting ? "Enviando…" : txCreateFailed ? retryLabel : `Confirmar ${tipo === "despesa" ? (isRefund ? "estorno" : "despesa") : "receita"}`))}
                </button>
              </div>
              )}
              </div>
            ) : (
              <div style={{ display:"flex", gap:10 }}>
                {mPrevStep !== null && (
                  <button onClick={goPrev} style={{ ...G, width:48, height:50, borderRadius:12, border:`1px solid ${T.border}`, background:T.surface, display:"flex", alignItems:"center", justifyContent:"center", cursor:"pointer", flexShrink:0 }}>
                    <ChevronLeft size={18} color={T.inkMid} />
                  </button>
                )}
                <button onClick={() => { if (mNextStep === "review" && !moveReadyOrExplain()) return; goNext(); }} disabled={mStep === 1 && !amountNum}
                  style={{ ...G, flex:1, padding:"13px", borderRadius:12, border:"none", background: (mStep === 1 && !amountNum) ? T.inkFaint : T.ink, fontSize:14, fontWeight:800, color:"#fff", cursor:(mStep===1&&!amountNum)?"not-allowed":"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:7, transition:"background 0.2s" }}>
                  {mNextLabel()}
                </button>
              </div>
            )}
          </div>
          </>}
        </div>
      </div>
    );
  }

  /* ════════════════════════════════════════════════════════════
     DESKTOP — original drawer (preserved)
  ════════════════════════════════════════════════════════════ */
  return (
    <div ref={shellRef} tabIndex={-1} role="dialog" aria-modal="true"
      onKeyDown={fecharComEsc}
      aria-label={preConfig ? "Editar transação" : "Nova transação"}
      style={{ position:"fixed", inset:0, zIndex:200, overflow:"hidden", display:"flex", justifyContent:"flex-end", outline:"none", pointerEvents: successOverlay ? "none" : "auto" }}>
      <style>{`
        @keyframes drawerIn    { from { transform:translateX(100%); opacity:0 } to { transform:translateX(0); opacity:1 } }
        @keyframes drawerOut   { from { transform:translateX(0); opacity:1 } to { transform:translateX(100%); opacity:1 } }
        @keyframes novaSidePanelContentIn { from { opacity:0; transform:translateX(22px) } to { opacity:1; transform:translateX(0) } }
        @keyframes novaSidePanelContentOut { from { opacity:1; transform:translateX(0) } to { opacity:0; transform:translateX(22px) } }
        @keyframes novaSideShellIn250 { from { max-width:0 } to { max-width:250px } }
        @keyframes novaSideShellOut250 { from { max-width:250px } to { max-width:0 } }
        @keyframes novaSideShellIn280 { from { max-width:0 } to { max-width:280px } }
        @keyframes novaSideShellOut280 { from { max-width:280px } to { max-width:0 } }
        @keyframes revSlideIn  { from { transform:translateX(28px); opacity:0 } to { transform:translateX(0); opacity:1 } }
        @keyframes revSlideBack{ from { transform:translateX(-28px); opacity:0 } to { transform:translateX(0); opacity:1 } }
        @keyframes successPop  { 0%{transform:scale(1)} 40%{transform:scale(1.04)} 100%{transform:scale(1)} }
        @keyframes overlayContentIn { from { opacity:0; transform:translateY(14px) } to { opacity:1; transform:translateY(0) } }
        @keyframes checkBounce  { from { opacity:0; transform:scale(0.4) } to { opacity:1; transform:scale(1) } }
      `}</style>
      <div onClick={beginClose} style={{ position:"absolute", inset:0, background:"rgba(15,23,35,0.18)" }} />
      {/* Drawer panel: re-habilita pointer-events caso o container externo
          esteja com `pointer-events:none` durante o overlay de sucesso, pra
          que a celebração + botão "Fechar" continuem clicáveis. */}
      <div style={{ position:"relative", display:"flex", height:"100dvh", boxShadow:T.dark, pointerEvents: "auto", animation: drawerClosing ? `drawerOut ${DRAWER_CLOSE_MS}ms cubic-bezier(0.32,0.72,0,1) forwards` : "drawerIn 0.22s ease-out" }}>

        {/* SUB-PANEL: Recorrência — shell colapsa no flex (evita “fantasma” de borda); conteúdo faz fade+slide */}
        {(recurrencePanelOpen || recurrencePanelExiting) && (
          <div
            style={{
              flexShrink: 0,
              minWidth: 0,
              overflow: "hidden",
              boxSizing: "border-box",
              alignSelf: "stretch",
              animation: recurrencePanelExiting
                ? `novaSideShellOut250 ${SIDE_PANEL_MS}ms cubic-bezier(0.32,0.72,0,1) forwards`
                : `novaSideShellIn250 ${SIDE_PANEL_MS}ms cubic-bezier(0.32,0.72,0,1) both`,
            }}
            onAnimationEnd={(e) => {
              if (e.target !== e.currentTarget) return;
              setRecurrencePanelExiting((ex) => (ex ? false : ex));
            }}
          >
            <div
              style={{
                width: 250,
                boxSizing: "border-box",
                background: T.surface,
                borderLeft: `1px solid ${T.border}`,
                display: "flex",
                flexDirection: "column",
                minHeight: "100%",
                animation: recurrencePanelExiting
                  ? `novaSidePanelContentOut ${SIDE_PANEL_MS}ms cubic-bezier(0.32,0.72,0,1) forwards`
                  : `novaSidePanelContentIn ${SIDE_PANEL_MS}ms cubic-bezier(0.32,0.72,0,1) both`,
              }}
            >
            <PanelHeader icon={Repeat} title="Recorrência" onCollapse={beginCloseRecurrencePanel} />
            <div style={{ flex:1, overflowY:"auto", padding:"16px 18px", display:"flex", flexDirection:"column", gap:18 }}>
              {renderRecurrenceConfigBody(false)}
              {/* Tipo de valor */}
              <div>
                <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:8 }}>Tipo de valor</div>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:6 }}>
                  {[
                    { id:"fixo",     label:"Valor fixo",      sub:"Mesmo valor todo mês",             icon:"🔒" },
                    { id:"estimado", label:"Valor estimado",   sub:"Varia, mas use como referência",   icon:"≈"  },
                  ].map(opt => (
                    <button key={opt.id} onClick={() => setRecurrenceValueKind(opt.id)}
                      style={{ padding:"10px 12px", borderRadius:9, textAlign:"left", cursor:"pointer",
                        border:`1.5px solid ${recurrenceValueKind===opt.id ? T.ink : T.border}`,
                        background:recurrenceValueKind===opt.id ? T.ink : T.surface,
                        transition:"all 0.15s" }}>
                      <div style={{ ...G, fontSize:13, marginBottom:2 }}>{opt.icon}</div>
                      <div style={{ ...G, fontSize:12, fontWeight:700, color:recurrenceValueKind===opt.id?"#fff":T.ink }}>{opt.label}</div>
                      <div style={{ ...G, fontSize: 11, color:recurrenceValueKind===opt.id?"rgba(255,255,255,0.55)":T.inkLight, marginTop:2, lineHeight:1.4 }}>{opt.sub}</div>
                    </button>
                  ))}
                </div>
                {recurrenceValueKind==="estimado" && (
                  <div style={{ display:"flex", alignItems:"flex-start", gap:7, background:T.amberLight,
                    border:`1px solid ${T.amber}33`, borderRadius:9, padding:"8px 11px", marginTop:8 }}>
                    <AlertTriangle size={12} color={T.amber} style={{ flexShrink:0, marginTop:1 }} />
                    <span style={{ ...G, fontSize:11, color:T.inkMid, lineHeight:1.55 }}>
                      O valor informado serve como referência nas projeções. Você pode atualizar o valor real a qualquer momento diretamente na tela de Recorrências.
                    </span>
                  </div>
                )}
              </div>
              {!novaRecorrencia && (
                <button onClick={beginCloseRecurrencePanel} style={{ ...G, width:"100%", padding:"11px", borderRadius:10, border:"none", background:T.ink, color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer" }}>
                  Confirmar recorrência
                </button>
              )}
            </div>
            </div>
          </div>
        )}

        {/* SUB-PANEL: Cartão — mesmo padrão: shell + conteúdo (recorrência acompanha no flex ao fechar o cartão) */}
        {(cardPanelOpen || cardPanelExiting) && (
          <div
            style={{
              flexShrink: 0,
              minWidth: 0,
              overflow: "hidden",
              boxSizing: "border-box",
              alignSelf: "stretch",
              animation: cardPanelExiting
                ? `novaSideShellOut280 ${SIDE_PANEL_MS}ms cubic-bezier(0.32,0.72,0,1) forwards`
                : `novaSideShellIn280 ${SIDE_PANEL_MS}ms cubic-bezier(0.32,0.72,0,1) both`,
            }}
            onAnimationEnd={(e) => {
              if (e.target !== e.currentTarget) return;
              setCardPanelExiting((ex) => (ex ? false : ex));
            }}
          >
            <div
              style={{
                width: 280,
                boxSizing: "border-box",
                background: T.surface,
                borderLeft: `1px solid ${T.border}`,
                display: "flex",
                flexDirection: "column",
                minHeight: "100%",
                animation: cardPanelExiting
                  ? `novaSidePanelContentOut ${SIDE_PANEL_MS}ms cubic-bezier(0.32,0.72,0,1) forwards`
                  : `novaSidePanelContentIn ${SIDE_PANEL_MS}ms cubic-bezier(0.32,0.72,0,1) both`,
              }}
            >
            <PanelHeader icon={CreditCard} title="Cartão de crédito" onCollapse={beginCloseCardPanel} />
            <div style={{ flex:1, overflowY:"auto", padding:"16px 18px", display:"flex", flexDirection:"column", gap:16 }}>
              <div>
                <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:10 }}>Selecionar Cartão</div>
                {modalCardsReloadNotice && (
                  <div style={{ ...G, fontSize:11, color:T.amber, background:T.amberLight, border:`1px solid ${T.amber}33`, borderRadius:9, padding:"8px 10px", marginBottom:8, lineHeight:1.5 }}>
                    {modalCardsReloadNotice}
                  </div>
                )}
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
                  {organizationId && dataMode === "live" && modalCardsLoading && modalCardsRows.length === 0 ? (
                    <div style={{ ...G, gridColumn:"1 / -1", fontSize:12, color:T.inkLight, padding:"16px 8px" }}>Carregando cartões…</div>
                  ) : organizationId && dataMode === "live" && modalCardsError ? (
                    <div style={{ ...G, gridColumn:"1 / -1", fontSize:12, color:T.red, padding:"16px 8px" }}>{modalCardsError}</div>
                  ) : (
                  cards.map(c => (
                    <div key={c.id} onClick={() => !c.novo && setCardId(c.id)}
                      style={{ padding:"12px", borderRadius:10, border:`2px solid ${cardId===c.id&&!c.novo ? T.ink : T.border}`, cursor:"pointer", background:c.novo ? T.bg : cardId===c.id ? T.ink : T.surface, transition:"all 0.12s", position:"relative", display:"flex", flexDirection:"column", gap:3, alignItems:c.novo?"center":"flex-start", justifyContent:c.novo?"center":"flex-start", minHeight:72 }}>
                      {c.novo ? (
                        <div onClick={e=>{e.stopPropagation();setAddingCartao(true);}}
                          style={{ ...G, fontSize:11, color:T.blue, display:"flex", alignItems:"center", gap:5,
                            fontWeight:700, cursor:"pointer" }}>
                          <Plus size={12} color={T.blue}/> Novo cartão
                        </div>
                      ) : (
                        <>
                          <div style={{ ...G, fontSize: 11, fontWeight:700, color:cardId===c.id?"rgba(255,255,255,0.6)":T.inkLight, letterSpacing:"0.08em" }}>{c.banco}</div>
                          <div style={{ ...G, fontSize:12, fontWeight:700, color:cardId===c.id?"#fff":T.ink }}>{c.nome}</div>
                          <div style={{ ...G, ...NUM, fontSize: 11, color:cardId===c.id?"rgba(255,255,255,0.5)":T.inkLight }}>···· {c.dig}</div>
                          {cardHasNoLimit(c)
                            ? <div style={{ ...G, fontSize: 11, color:cardId===c.id?"rgba(255,255,255,0.6)":T.inkLight, marginTop:2 }}>Limite não informado</div>
                            : <div style={{ ...G, ...NUM, fontSize: 11, fontWeight:700, color:cardId===c.id?"#86efac":T.green, marginTop:2 }}>{fmtCardAvailable(c)} disp.</div>}
                          {cardId===c.id && <div style={{ position:"absolute", top:7, right:7, width:14, height:14, borderRadius:9999, background:"#fff", display:"flex", alignItems:"center", justifyContent:"center" }}><Check size={9} color={T.ink} /></div>}
                        </>
                      )}
                    </div>
                  )))}
                </div>
              </div>
              {addingCartao && (
                <div style={{ background:T.bg, border:`1px solid ${T.blue}33`, borderRadius:10, padding:"12px 14px",
                  animation:"revSlideIn 0.18s ease-out" }}>
                  <div style={{ ...G, fontSize:11, fontWeight:700, color:T.blue, marginBottom:10 }}>
                    Adicionar cartão
                  </div>
                  {!quickAddCardAvailable ? (
                    // Sem organização/modo live não há onde persistir o cartão — o form
                    // ficava visível e o botão "Adicionar" clicava sem fazer nada (achado
                    // #4 da revisão). Em vez de abrir um formulário morto, avisa e fecha.
                    <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                      <div style={{ ...G, fontSize:11, color:T.inkMid, lineHeight:1.5 }}>
                        Cadastro de cartão indisponível no modo demonstração.
                      </div>
                      <button onClick={()=>setAddingCartao(false)}
                        style={{ ...G, padding:"7px", borderRadius:8, border:`1px solid ${T.border}`,
                          background:T.surface, fontSize:11, fontWeight:600, color:T.inkMid, cursor:"pointer" }}>
                        Fechar
                      </button>
                    </div>
                  ) : (
                  <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                    <input value={quickAddCardName} onChange={e=>setQuickAddCardName(e.target.value)}
                      placeholder="Nome (ex: Nubank Roxinho)" disabled={quickAddCardSaving}
                      style={{ ...G, padding:"8px 10px", borderRadius:8, border:`1px solid ${T.border}`,
                        fontSize:12, color:T.ink, outline:"none", background:T.surface,
                        transition:"border-color 0.15s" }}
                      onFocus={e=>e.target.style.borderColor=T.blue}
                      onBlur={e=>e.target.style.borderColor=T.border}/>
                    <div data-testid="quick-card-last4-brand-row" style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(min(100%, 130px), 1fr))", gap:8 }}>
                      <input value={quickAddCardLast4}
                        onChange={e=>setQuickAddCardLast4(e.target.value.replace(/\D/g, "").slice(0,4))}
                        placeholder="4 últimos dígitos" maxLength={4} disabled={quickAddCardSaving}
                        style={{ ...G, ...NUM, minWidth:0, width:"100%", boxSizing:"border-box", padding:"8px 8px", borderRadius:8, border:`1px solid ${T.border}`,
                          fontSize:12, color:T.ink, outline:"none", background:T.surface,
                          transition:"border-color 0.15s" }}
                        onFocus={e=>e.target.style.borderColor=T.blue}
                        onBlur={e=>e.target.style.borderColor=T.border}/>
                      <select title={quickAddCardBrand} value={quickAddCardBrand} onChange={e=>setQuickAddCardBrand(e.target.value)}
                        disabled={quickAddCardSaving}
                        style={{ ...G, minWidth:0, width:"100%", boxSizing:"border-box", padding:"8px 6px", borderRadius:8, border:`1px solid ${T.border}`,
                          fontSize:12, color:T.ink, outline:"none", background:T.surface, cursor:"pointer" }}>
                        {CARD_BRAND_OPTIONS.map((b) => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </div>
                    {/* Dia de vencimento — obrigatório aqui (não tem default seguro): o
                        o fechamento também é obrigatório (com sugestão em um toque); um dia
                        errado bota a compra na fatura errada. Bandeira também é pedida
                        agora — ficava fixa em "Visa" pra sempre no picker senão. */}
                    <input value={quickAddCardDueDay}
                      onChange={e=>setQuickAddCardDueDay(e.target.value.replace(/\D/g, "").slice(0,2))}
                      placeholder="Dia do vencimento (1-31)" inputMode="numeric" disabled={quickAddCardSaving}
                      style={{ ...G, ...NUM, padding:"8px 10px", borderRadius:8, border:`1px solid ${T.border}`,
                        fontSize:12, color:T.ink, outline:"none", background:T.surface,
                        transition:"border-color 0.15s" }}
                      onFocus={e=>e.target.style.borderColor=T.blue}
                      onBlur={e=>e.target.style.borderColor=T.border}/>
                    <input value={quickAddCardClosingDay}
                      onChange={e=>setQuickAddCardClosingDay(e.target.value.replace(/\D/g, "").slice(0,2))}
                      placeholder="Dia do fechamento (1-31)" inputMode="numeric" disabled={quickAddCardSaving}
                      style={{ ...G, ...NUM, padding:"8px 10px", borderRadius:8, border:`1px solid ${T.border}`,
                        fontSize:12, color:T.ink, outline:"none", background:T.surface,
                        transition:"border-color 0.15s" }}
                      onFocus={e=>e.target.style.borderColor=T.blue}
                      onBlur={e=>e.target.style.borderColor=T.border}/>
                    <ClosingDaySuggestion dueDay={quickAddCardDueDay} closingDay={quickAddCardClosingDay} onUse={setQuickAddCardClosingDay} />
                    <div style={{ ...G, fontSize: 11, color:T.inkLight, lineHeight:1.5 }}>
                      Limite fica zerado por enquanto — edite em Cartões quando quiser definir o valor.
                    </div>
                    {quickAddCardError && (
                      <div style={{ ...G, fontSize:11, fontWeight:600, color:T.red }}>{quickAddCardError}</div>
                    )}
                    <div style={{ display:"flex", gap:6 }}>
                      <button onClick={()=>{
                          setAddingCartao(false);
                          setQuickAddCardName("");
                          setQuickAddCardLast4("");
                          setQuickAddCardBrand(CARD_BRAND_OPTIONS[0]);
                          setQuickAddCardDueDay("");
                          setQuickAddCardClosingDay("");
                          setQuickAddCardError("");
                        }}
                        disabled={quickAddCardSaving}
                        style={{ ...G, flex:1, padding:"7px", borderRadius:8, border:`1px solid ${T.border}`,
                          background:T.surface, fontSize:11, fontWeight:600, color:T.inkMid,
                          cursor:quickAddCardSaving?"not-allowed":"pointer" }}>
                        Cancelar
                      </button>
                      <button
                        disabled={!quickAddCardCanSubmit}
                        onClick={handleQuickAddCard}
                        style={{ ...G, flex:1, padding:"7px", borderRadius:8, border:"none",
                          background:quickAddCardCanSubmit?T.blue:T.inkFaint,
                          fontSize:11, fontWeight:700, color:"#fff",
                          cursor:quickAddCardCanSubmit?"pointer":"not-allowed", transition:"background 0.15s" }}>
                        {quickAddCardSaving ? "Adicionando…" : "Adicionar"}
                      </button>
                    </div>
                  </div>
                  )}
                </div>
              )}
              {!isRefund && (
                <div>
                  <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:8 }}>Modalidade</div>
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:6 }}>
                    {[["avista","À vista","1× sem juros"],["parcelado","Parcelado","Dividir em parcelas"]].map(([id,label,sub]) => {
                      const disabled = id === "parcelado" && isRecurring;
                      const selected = modalityChoice === id;
                      return (
                        <button key={id} onClick={() => !disabled && setModalityChoice(id)}
                          style={{ padding:"10px 12px", borderRadius:9,
                            border:`1.5px solid ${disabled ? T.border : selected ? T.ink : T.border}`,
                            background: disabled ? T.grayLight : selected ? T.ink : T.surface,
                            cursor: disabled ? "not-allowed" : "pointer",
                            textAlign:"left", opacity: disabled ? 0.5 : 1, transition:"all 0.15s" }}>
                          <div style={{ ...G, fontSize:12, fontWeight:700, color: disabled ? T.inkFaint : selected?"#fff":T.ink }}>{label}</div>
                          <div style={{ ...G, fontSize: 11, color: disabled ? T.inkFaint : selected?"rgba(255,255,255,0.6)":T.inkLight, marginTop:2 }}>
                            {disabled ? "Indisponível com recorrência" : sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {isRefund && (
                <div style={{ ...G, fontSize:11, color:T.inkMid, padding:"10px 12px", background:T.greenLight, borderRadius:9, border:`1px solid ${T.green}33` }}>
                  <strong style={{ color:T.green }}>↺ Estorno em cartão:</strong> sempre 1 parcela na fatura cuja janela contém a data.
                </div>
              )}
              {!isRefund && modalityChoice==="parcelado" && (
                <div>
                  <div style={{ display:"flex", justifyContent:"space-between", marginBottom:8 }}>
                    <span style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em" }}>Parcelas</span>
                    <span style={{ ...G, ...NUM, fontSize:11, color:T.inkLight }}>{fmtAbs(amountNum, formCurrency)} total</span>
                  </div>
                  <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:6 }}>
                    {PARCELA_PRESETS.map(p => (
                      <button key={p} onClick={() => setInstallments(p)} style={{ padding:"8px 4px", borderRadius:8, border:`1.5px solid ${installments===p ? T.ink : T.border}`, background:installments===p ? T.ink : T.surface, cursor:"pointer", textAlign:"center" }}>
                        <div style={{ ...G, fontSize:12, fontWeight:700, color:installments===p?"#fff":T.ink }}>{p}×</div>
                        <div style={{ ...G, ...NUM, fontSize: 11, color:installments===p?"rgba(255,255,255,0.6)":T.inkLight, marginTop:2 }}>{fmtInstallmentCell(amountNum/p)}</div>
                      </button>
                    ))}
                    {installmentsCustom ? (
                      <div style={{ padding:"4px", borderRadius:8, border:`1.5px solid ${T.ink}`,
                        background:T.ink, display:"flex", flexDirection:"column",
                        alignItems:"center", justifyContent:"center", gap:2 }}>
                        <input
                          autoFocus
                          value={installmentsInput}
                          onChange={e => {
                            const raw = e.target.value.replace(/\D/g,"");
                            setInstallmentsInput(raw);
                            const n = parseInt(raw);
                            if (n >= 1 && n <= 360) setInstallments(n);
                          }}
                          onBlur={() => {
                            if (!installmentsInput || parseInt(installmentsInput) < 1) {
                              setInstallmentsCustom(false); setInstallmentsInput("");
                            }
                          }}
                          onKeyDown={e => { if (e.key === "Enter" || e.key === "Escape") { e.stopPropagation(); setInstallmentsCustom(false); } }}
                          placeholder="N"
                          maxLength={3}
                          style={{ ...G, ...NUM, width:"100%", background:"transparent", border:"none",
                            outline:"none", textAlign:"center", fontSize:12, fontWeight:700,
                            color:"#fff" }} />
                        <div style={{ ...G, ...NUM, fontSize: 11, color:"rgba(255,255,255,0.55)" }}>
                          {installmentsInput && amountNum > 0
                            ? fmtInstallmentCell(amountNum/parseInt(installmentsInput||1))
                            : `${currencyInfo(formCurrency).symbol}/parc`}
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => { setInstallmentsCustom(true); setInstallmentsInput(""); }}
                        style={{ padding:"8px 4px", borderRadius:8,
                          border:`1.5px solid ${!PARCELA_PRESETS.includes(installments)?T.ink:T.border}`,
                          background:!PARCELA_PRESETS.includes(installments)?T.ink:T.surface,
                          cursor:"pointer", textAlign:"center" }}>
                        <div style={{ ...G, fontSize:11, fontWeight:700,
                          color:!PARCELA_PRESETS.includes(installments)?"#fff":T.inkMid }}>
                          {!PARCELA_PRESETS.includes(installments) ? `${installments}×` : "outro"}
                        </div>
                        {!PARCELA_PRESETS.includes(installments) && amountNum > 0 && (
                          <div style={{ ...G, ...NUM, fontSize: 11, color:"rgba(255,255,255,0.55)", marginTop:2 }}>
                            {fmtInstallmentCell(amountNum/installments)}
                          </div>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            </div>
          </div>
        )}
        <div style={{ width:400, background:T.surface, borderLeft:`1px solid ${T.border}`, display:"flex", flexDirection:"column", height:"100%", overflow:"hidden" }}>
          {successOverlay && (
            <div style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"40px 32px" }}>
              <div style={{ display:"flex", flexDirection:"column", alignItems:"center", width:"100%", animation:"overlayContentIn 0.3s cubic-bezier(0.32,0.72,0,1)" }}>
                <div style={{ width:80, height:80, borderRadius:"50%", background:T.greenLight, display:"flex", alignItems:"center", justifyContent:"center", marginBottom:22, animation:"checkBounce 0.55s cubic-bezier(0.34,1.56,0.64,1) 0.1s both" }}>
                  <Check size={36} color={T.green} strokeWidth={2.5} />
                </div>
                <div style={{ ...G, fontSize:22, fontWeight:800, color:T.ink, textAlign:"center", marginBottom:6 }}>
                  {isRecurrence ? "Recorrência salva!" : (tipo==="despesa" ? (isRefund ? "Estorno registrado!" : "Despesa registrada!") : "Receita registrada!")}
                </div>
                <div style={{ ...G, ...NUM, fontSize:28, fontWeight:800, color:typeColor, marginBottom:8 }}>
                  {tipo==="despesa" ? "−" : "+"}{savedMove ? formatMoneyPlainSpace(savedMove.amount, savedMove.currency) : formatMoneyPlainSpace(amountNum || 0, formCurrency)}
                </div>
                {desc && <div style={{ ...G, fontSize:13, color:T.inkMid, textAlign:"center", marginBottom:36, maxWidth:280, lineHeight:1.5 }}>{desc}</div>}
                <div style={{ display:"flex", flexDirection:"column", gap:10, width:"100%", maxWidth:320 }}>
                  {!isRecurrence && (
                    <button onClick={handleNewTransaction}
                      style={{ ...G, width:"100%", padding:"13px", borderRadius:12, border:"none", background:T.ink, fontSize:14, fontWeight:700, color:"#fff", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:8, transition:"opacity 0.15s" }}
                      onMouseEnter={e=>e.currentTarget.style.opacity="0.85"} onMouseLeave={e=>e.currentTarget.style.opacity="1"}>
                      <Plus size={15}/> Nova transação
                    </button>
                  )}
                  <button onClick={beginClose}
                    style={{ ...G, width:"100%", padding:"12px", borderRadius:12, border:`1px solid ${T.border}`, background:T.surface, fontSize:14, fontWeight:600, color:T.inkMid, cursor:"pointer", transition:"background 0.15s" }}
                    onMouseEnter={e=>e.currentTarget.style.background=T.bg} onMouseLeave={e=>e.currentTarget.style.background=T.surface}>
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          )}
          {!successOverlay && <>
          <div style={{ display:"flex", flexShrink:0, borderBottom:`1px solid ${T.border}` }}>
            {[["despesa",expenseTabLabel,expenseTabColor],["receita","↓ Receita",T.green]].map(([t,label,color]) => (
              <button key={t} onClick={() => !review && handleSetTipo(t)} style={{ ...G, flex:1, padding:"15px 16px", border:"none", cursor:review?"default":"pointer", fontSize:13, fontWeight:600, background:tipo===t ? T.surface : T.bg, color:tipo===t ? color : T.inkMid, borderBottom:tipo===t ? `2px solid ${color}` : "2px solid transparent", transition:"all 0.12s" }}>
                {label}
              </button>
            ))}
            <button onClick={beginClose} style={{ background:"none", border:"none", borderBottom:"2px solid transparent", padding:"0 16px", cursor:"pointer", flexShrink:0 }}>
              <X size={16} color={T.inkLight} />
            </button>
          </div>
          <ClientAccountStrip kind="entry" />
          <div style={{ flex:1, overflowY:"auto", overflowX:"hidden" }}>
            {review ? ReviewBody() : (
              <div style={{ padding:"18px 20px", display:"flex", flexDirection:"column", gap:16, animation:"revSlideBack 0.26s ease-out", minWidth:0, width:"100%" }}>
                <div>
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8 }}>
                    <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em" }}>Valor</div>
                    {!isRefund && <button onClick={() => { setCalcOpen(m=>!m); if(calcOpen){ setCalcCents(0); } }}
                      style={{ ...G, fontSize: 11, fontWeight:700, color:calcOpen?T.purple:T.inkMid,
                        background:calcOpen?T.purpleLight:"none", border:`1px dashed ${calcOpen?T.purple:T.border}`,
                        borderRadius:7, padding:"3px 9px", cursor:"pointer", display:"flex", alignItems:"center", gap:5,
                        transition:"all 0.15s" }}>
                      ÷ {calcOpen ? "Cancelar cálculo" : "Calcular por parcela"}
                    </button>}
                  </div>
                  {/* Main valor input — banking style */}
                  <div style={{ display:"flex", alignItems:"baseline", gap:6, marginBottom:6 }}>
                    <span data-testid="amount-currency-symbol" style={{ ...G, fontSize:18, fontWeight:700, color:T.inkLight, flexShrink:0 }}>{currencyInfo(formCurrency).symbol}</span>
                    <input
                      ref={amountInputRef}
                      value={amount}
                      onChange={() => {}}
                      onKeyDown={handleAmountKey}
                      onPaste={handleAmountPaste}
                      placeholder="0,00"
                      inputMode="numeric"
                      tabIndex={0}
                      style={{ ...G, ...NUM, flex:1, fontSize:38, fontWeight:800,
                        color: cents===0 ? T.inkGhost : T.ink,
                        border:"none", outline:"none", background:"transparent",
                        letterSpacing:"-0.02em", caretColor:T.ink, cursor:"text",
                        minWidth:0 }} />
                  </div>
                  {amountNoteEl}
                  {!isRefund && method === "credito" && modalityChoice === "parcelado" && installments > 1 && amountNum > 0 && (
                    <div style={{ display:"flex", alignItems:"baseline", gap:5, marginTop:4 }}>
                      <span style={{ ...G, fontSize:11, color:T.inkGhost, fontWeight:400 }}>em</span>
                      <span style={{ ...G, ...NUM, fontSize:13, fontWeight:700, color:T.inkMid }}>{installments}×</span>
                      <span style={{ ...G, ...NUM, fontSize:13, fontWeight:600, color:T.blue, opacity:.8 }}>
                        {currencyInfo(formCurrency).symbol} {(amountNum/installments).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}
                      </span>
                    </div>
                  )}
                  {/* Parcela calculator */}
                  {!isRefund && calcOpen && (
                    <div style={{ background:T.purpleLight, border:`1px solid ${T.purple}22`,
                      borderRadius:10, padding:"12px 14px", marginBottom:8,
                      animation:"successPop 0.18s ease-out",
                      display:"flex", flexDirection:"column", gap:10 }}>
                      <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.purple,
                        textTransform:"uppercase", letterSpacing:"0.09em" }}>
                        Calculadora de parcela
                      </div>
                      {/* Row: parcela input × N selector */}
                      <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                        <div style={{ display:"flex", alignItems:"baseline", gap:5, flex:"0 0 auto" }}>
                          <span style={{ ...G, fontSize:13, fontWeight:700, color:T.purple, flexShrink:0 }}>{currencyInfo(formCurrency).symbol}</span>
                          <input
                            value={calcCents===0 ? "" : formatMoneyMinor(String(calcCents), formCurrency)}
                            onChange={() => {}}
                            onKeyDown={handleCalcKey}
                            placeholder="0,00"
                            inputMode="numeric"
                            tabIndex={0}
                            autoFocus
                            style={{ ...G, ...NUM, width:100, fontSize:22, fontWeight:800, color:T.purple,
                              border:"none", outline:"none", background:"transparent",
                              letterSpacing:"-0.01em", cursor:"text", caretColor:T.purple }} />
                        </div>
                        <span style={{ ...G, fontSize:15, fontWeight:700, color:T.inkMid, flexShrink:0 }}>×</span>
                        <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
                          {[2,3,4,6,8,10,12].map(n => (
                            <button key={n} onClick={()=>{setCalcCount(n);setCalcCustom(false);}}
                              style={{ ...G, ...NUM, width:32, height:32, borderRadius:8,
                                border:`1.5px solid ${calcCount===n&&!calcCustom?T.purple:T.border}`,
                                background:calcCount===n&&!calcCustom?T.purple:T.surface,
                                color:calcCount===n&&!calcCustom?"#fff":T.inkMid,
                                fontSize:12, fontWeight:700, cursor:"pointer", transition:"all 0.12s" }}>
                              {n}×
                            </button>
                          ))}
                          {calcCustom ? (
                            <input
                              autoFocus
                              value={calcCustomInput}
                              onChange={e => {
                                const raw = e.target.value.replace(/[^0-9]/g, "");
                                setCalcCustomInput(raw);
                                const n = parseInt(raw);
                                if (n >= 1 && n <= 360) setCalcCount(n);
                              }}
                              onBlur={() => {
                                if (!calcCustomInput || parseInt(calcCustomInput) < 1) {
                                  setCalcCustom(false);
                                  setCalcCustomInput("");
                                  setCalcCount(2);
                                }
                              }}
                              onKeyDown={e => {
                                if (e.key === "Enter") e.target.blur();
                                if (e.key === "Escape") { e.stopPropagation(); setCalcCustom(false); setCalcCustomInput(""); setCalcCount(2); }
                              }}
                              placeholder="ex: 18"
                              maxLength={3}
                              style={{ ...G, ...NUM, width:64, height:32, borderRadius:8, textAlign:"center",
                                border:`1.5px solid ${T.purple}`, outline:"none", fontSize:13, fontWeight:700,
                                color:T.purple, background:T.purpleLight }} />
                          ) : (
                            <button onClick={() => { setCalcCustom(true); setCalcCustomInput(""); }}
                              style={{ ...G, width:46, height:32, borderRadius:8,
                                border:`1.5px solid ${T.border}`, background:T.surface,
                                color:T.inkMid, fontSize:11, fontWeight:600, cursor:"pointer" }}>
                              +…
                            </button>
                          )}
                        </div>
                      </div>
                      {/* Result row + confirm */}
                      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
                        paddingTop:8, borderTop:`1px solid ${T.purple}22` }}>
                        <div>
                          {calcCents > 0 ? (
                            <div style={{ ...G, fontSize:13, color:T.inkMid }}>
                              Total: <strong style={{ color:T.ink, ...NUM, fontSize:14 }}>
                                {currencyInfo(formCurrency).symbol}{formatMoneyMinor(String(calcCents*calcCount), formCurrency)}
                              </strong>
                            </div>
                          ) : (
                            <div style={{ ...G, fontSize:11, color:T.inkLight }}>
                              Digite o valor de cada parcela
                            </div>
                          )}
                        </div>
                        <button onClick={applyInstallmentCalc} disabled={calcCents===0}
                          style={{ ...G, fontSize:12, fontWeight:700,
                            color:"#fff",
                            background: calcCents>0 ? T.purple : T.inkFaint,
                            border:"none", borderRadius:8, padding:"8px 16px",
                            cursor: calcCents>0 ? "pointer" : "not-allowed",
                            transition:"all 0.15s", flexShrink:0 }}>
                          Usar este valor →
                        </button>
                      </div>
                    </div>
                  )}
                  {periodSaldo.live ? (
                    <div style={{ ...G, fontSize:11, color:T.inkLight, marginTop:4 }}>
                      {periodSaldo.loading ? (
                        <>Resultado do mês: …</>
                      ) : periodSaldo.error ? (
                        <>Resultado do mês indisponível</>
                      ) : (
                        <>
                          Resultado do mês:{" "}
                          <span style={{ color:T.blue, fontWeight:600 }}>{fmtSaldoLine(periodSaldo.periodBalance, periodSaldo.currency)}</span>
                          {amountNum > 0 && saldoAposLancamento != null ? (
                            <>
                              {" · "}
                              Após:{" "}
                              <span
                                style={{
                                  color: saldoAposLancamento >= 0 ? T.green : T.red,
                                  fontWeight: 600,
                                }}
                              >
                                {fmtSaldoLine(saldoAposLancamento, periodSaldo.currency)}
                              </span>
                            </>
                          ) : amountNum > 0 && aposSemCotacao ? (
                            <>{" · "}Após: sem cotação {currencyInfo(formCurrency).symbol} → {currencyInfo(periodSaldo.currency).symbol}</>
                          ) : null}
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
                {/* Toggle Estorno — só na aba Despesa, abaixo do VALOR */}
                {tipo === "despesa" && (
                  <button
                    type="button"
                    onClick={() => setIsRefund((v) => !v)}
                    style={{
                      ...G,
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: `1px solid ${isRefund ? T.green : T.border}`,
                      background: isRefund ? T.greenLight : T.surface,
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "all 0.15s",
                    }}
                  >
                    <RotateCcw size={14} color={isRefund ? T.green : T.inkMid} />
                    <span style={{ flex: 1, fontSize: 12, fontWeight: 600, color: isRefund ? T.green : T.ink }}>
                      {isRefund ? "Lançando como estorno" : "Isto é um estorno?"}
                    </span>
                    <span
                      aria-hidden
                      style={{
                        width: 28,
                        height: 16,
                        borderRadius: 9999,
                        background: isRefund ? T.green : T.border,
                        position: "relative",
                        transition: "background 0.15s",
                      }}
                    >
                      <span
                        style={{
                          position: "absolute",
                          top: 2,
                          left: isRefund ? 14 : 2,
                          width: 12,
                          height: 12,
                          borderRadius: 9999,
                          background: "#fff",
                          transition: "left 0.15s",
                        }}
                      />
                    </span>
                  </button>
                )}
                {renderRefundLinkBlock("desktop")}
                <div>
                  <div style={{ display:"flex", alignItems:"center", gap:7, marginBottom:8 }}>
                    <span style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em" }}>Descrição</span>
                    <span style={{ ...G, fontSize: 11, fontWeight:600, color:T.purple, background:T.purpleLight, padding:"1px 7px", borderRadius:99, display:"flex", alignItems:"center", gap:3 }}>
                      <Star size={8} fill={T.purple} /> IA
                    </span>
                  </div>
                  <div style={{ position:"relative" }}>
                    <textarea ref={descRef} value={desc} onChange={e => { setDesc(e.target.value); if (e.target.value.trim()) setDescError(false); }} rows={3}
                      onFocus={() => setDescFocused(true)}
                      onBlur={() => setDescFocused(false)}
                      style={{ ...G, width:"100%", boxSizing:"border-box", padding:"10px 12px 30px", borderRadius:10, border:`1px solid ${descError ? T.red : T.border}`, fontSize:13, color:T.ink, resize:"none", outline:"none", background:T.surface, lineHeight:1.5, transition:"border-color 0.15s" }} />
                    <button style={{ ...G, position:"absolute", bottom:8, right:8, display:"flex", alignItems:"center", gap:4, background:T.purpleLight, border:`1px solid ${T.purple}33`, borderRadius:7, padding:"4px 9px", fontSize: 11, fontWeight:600, color:T.purple, cursor:"pointer" }}>
                      <Star size={9} fill={T.purple} /> Sugerir com IA
                    </button>
                  </div>
                  {descError && (
                    <div style={{ ...G, fontSize:11, fontWeight:600, color:T.red, marginTop:5, display:"flex", alignItems:"center", gap:5 }}>
                      <AlertTriangle size={11} color={T.red} /> Descrição obrigatória para registrar a transação.
                    </div>
                  )}
                  {aiSuggestion && !aiApplied && (
                    <button type="button" onClick={applyAi}
                      style={{ ...G, marginTop:8, width:"100%", display:"flex", alignItems:"center", gap:8, padding:"10px 14px", background:T.purpleLight, border:`1px solid ${T.purple}33`, borderRadius:9, cursor:"pointer", textAlign:"left" }}>
                      <Star size={12} fill={T.purple} color={T.purple} style={{ flexShrink:0 }} />
                      <span style={{ ...G, fontSize:11, color:T.inkMid, flex:1 }}>
                        IA identificou: categoria <strong style={{ color:T.purple }}>{aiSuggestion.cat}</strong>
                        {aiSuggestion.tags?.length ? (
                          <> com tags {aiSuggestion.tags.map((t, i) => (
                            <React.Fragment key={t}>
                              {i > 0 && (i === aiSuggestion.tags.length - 1 ? " e " : ", ")}
                              <strong style={{ color:T.green }}>{t}</strong>
                            </React.Fragment>
                          ))}</>
                        ) : null}
                        {" "}— toque para aplicar.
                      </span>
                      <span style={{ ...G, fontSize: 11, fontWeight:700, color:T.purple, flexShrink:0 }}>Aplicar →</span>
                    </button>
                  )}
                  {aiSuggestion && aiApplied && (
                    <div style={{ ...G, marginTop:8, display:"flex", alignItems:"center", gap:6, padding:"8px 12px", background:T.greenLight, borderRadius:9 }}>
                      <Check size={11} color={T.green} strokeWidth={2.5} />
                      <span style={{ fontSize:11, color:T.green, fontWeight:600 }}>Categoria e tags aplicadas</span>
                    </div>
                  )}
                </div>
                <div>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                  <div>
                    <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:8 }}>Categoria</div>
                    {useLiveCategoryTags && modalCategoryChoices.some((r) => r.id) ? (
                      <select
                        value={categoryTagId || ""}
                        onChange={(e) => {
                          const id = e.target.value;
                          const row = categorySelectRows.find((r) => String(r.id) === String(id));
                          setCategoryTagId(id || null);
                          setCategoryTagIsActive(row?.isInactive !== true);
                          if (row?.labelPt) setCat(row.labelPt);
                          setDetailTagIds([]);
                          setDetailTagLabelById({});
                          setDetailTagMetaById({});
                        }}
                        style={{ ...G, width:"100%", boxSizing:"border-box", padding:"9px 12px", border:`1.5px solid ${T.blue}`, borderRadius:9, background:"#EFF6FF", fontSize:12, fontWeight:600, color:T.ink, cursor:"pointer" }}>
                        {categorySelectRows.map((r) => (
                          <option key={r.id} value={r.id}>{r.labelPt}</option>
                        ))}
                      </select>
                    ) : (
                      <div style={{ display:"flex", alignItems:"center", gap:7, padding:"9px 12px", border:`1.5px solid ${T.blue}`, borderRadius:9, background:"#EFF6FF", cursor:"pointer" }}>
                        <CategoryLucideIcon
                          iconKey={modalCategoryChoices.find((r) => r.labelPt === cat)?.iconKey}
                          labelPt={cat}
                          size={14}
                          color={T.ink}
                        />
                        <span style={{ ...G, fontSize:12, fontWeight:600, color:T.ink }}>{cat}</span>
                        <ChevronDown size={11} color={T.inkLight} style={{ marginLeft:"auto" }} />
                      </div>
                    )}
                    {!categoryTagIsActive && categoryTagId ? (
                      <div style={{ ...G, fontSize:11, color:T.amber, marginTop:6 }}>
                        {preConfig?.editingTransactionId != null && String(preConfig.editingTransactionId).trim() !== ""
                          ? "Esta categoria foi removida. Você pode mantê-la e salvar, ou escolher outra."
                          : "Esta categoria foi removida e precisa ser substituida antes de salvar."}
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:8 }}>{preConfig?.purchaseDateEdit ? "Data da compra" : "Data"}</div>
                    <LocaleDatePicker
                      id="nova-tx-date-desktop"
                      variant="desktop"
                      locale={APP_UI_LOCALE}
                      value={txDateYmd}
                      onChange={(v) => {
                        dateTouchedRef.current = true; setTxDateYmd(v);
                        writeStoredNovaTransacaoDate(organizationId, v, userToday);
                      }}
                    />
                  <InstallmentDueNote preConfig={preConfig} />
                  </div>
                </div>
                {/* Painel: o aviso ocupa a linha inteira, 10 px abaixo de Categoria | Data (a coluna da Data é estreita demais). */}
                {paidFlowApplies ? <OrgDayHint date={txDateYmd} settled={settled} method={method} /> : null}
                </div>
                <div>
                  <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:8 }}>Tags</div>
                  {detailTagsError ? (
                    <div style={{ ...G, fontSize:11, color:T.red, marginBottom:8 }}>{detailTagsError}</div>
                  ) : null}
                  <div style={{ display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}>
                    {useLiveDetailTags
                      ? detailTagIds.map((id) => (
                          <span key={id} onClick={() => {
                            const sid = String(id);
                            setDetailTagIds((prev) => prev.filter((x) => String(x) !== sid));
                            setDetailTagLabelById((prev) => {
                              const next = { ...prev };
                              delete next[sid];
                              return next;
                            });
                            setDetailTagMetaById((prev) => {
                              const next = { ...prev };
                              delete next[sid];
                              return next;
                            });
                          }}
                            style={{ ...G, fontSize:11, fontWeight:600, color:"#fff", background:isDetailTagInactive(id) ? T.amber : T.purple, padding:"4px 9px", borderRadius:9999, cursor:"pointer", display:"flex", alignItems:"center", gap:4 }}>
                            + {detailChipLabel(id)}{isDetailTagInactive(id) ? " (indisponível)" : ""} <span style={{ opacity:0.7, fontSize: 11 }}>✕</span>
                          </span>
                        ))
                      : tags.map((tag) => (
                          <span key={tag} onClick={() => setTags((tg) => tg.filter((t) => t !== tag))}
                            style={{ ...G, fontSize:11, fontWeight:600, color:"#fff", background:T.purple, padding:"4px 9px", borderRadius:9999, cursor:"pointer", display:"flex", alignItems:"center", gap:4 }}>
                            + {tag} <span style={{ opacity:0.7, fontSize: 11 }}>✕</span>
                          </span>
                        ))}
                    {detailTagRowsAvailable.map((row) => (
                      <span
                        key={row.id}
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.preventDefault();
                          addDetailTagByRow(row);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            addDetailTagByRow(row);
                          }
                        }}
                        style={{ ...G, fontSize:11, color:T.inkMid, background:T.grayLight, padding:"4px 9px", borderRadius:9999, cursor:"pointer" }}
                      >
                        {resolveDetailTagRowLabel(row)}
                      </span>
                    ))}
                    {NOVA_TX_QUICK_DETAIL_LABELS.filter((t) => {
                      if (!useLiveDetailTags) return !tags.includes(t);
                      if (findByLabel(t)) return false;
                      return true;
                    }).map((t) => (
                      <span key={t} role="button" tabIndex={0}
                        onClick={(e) => { e.preventDefault(); void addQuickDetailTag(t); }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void addQuickDetailTag(t); } }}
                        style={{ ...G, fontSize:11, color:T.inkMid, background:T.grayLight, padding:"4px 9px", borderRadius:9999, cursor:"pointer" }}>{t}</span>
                    ))}
                    {addingTag ? (
                      <input autoFocus value={newTag} onChange={e => setNewTag(e.target.value)}
                        onKeyDown={e => { if(e.key==="Enter"&&newTag.trim()){ void commitNewDetailTag(newTag); } if(e.key==="Escape"){e.stopPropagation();setNewTag("");setAddingTag(false);} }}
                        onBlur={() => { if(newTag.trim()){ void commitNewDetailTag(newTag); } else { setNewTag(""); setAddingTag(false); } }}
                        style={{ ...G, fontSize:11, color:T.blue, border:`1px dashed ${T.blue}`, padding:"3px 9px", borderRadius:9999, outline:"none", width:80, background:"transparent" }} />
                    ) : (
                      <span onClick={() => setAddingTag(true)} style={{ ...G, fontSize:11, color:T.blue, border:`1px dashed ${T.blue}`, padding:"3px 9px", borderRadius:9999, cursor:"pointer" }}>+ nova</span>
                    )}
                  </div>
                </div>
                <div>
                  <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:8 }}>Forma de Pagamento</div>
                  <div style={{ display:"flex", gap:6, flexWrap:"wrap", width:"100%", minWidth:0 }}>
                    {methodsList.map(([id, label]) => (
                      <button key={id} onClick={() => {
                        setMethod(id);
                        if (id !== "credito") beginCloseCardPanel();
                        else if (cardPanelExiting) {
                          setCardPanelOpen(true);
                          setCardPanelExiting(false);
                        } else if (cardPanelOpen) beginCloseCardPanel();
                        else {
                          setCardPanelOpen(true);
                          setCardPanelExiting(false);
                        }
                      }}
                        style={{
                          ...G,
                          flex: id === "credito" ? "0 0 auto" : "1 1 0",
                          minWidth: id === "credito" ? 90 : 56,
                          ...(id === "credito" ? { width: 90 } : {}),
                          display:"flex",
                          alignItems:"center",
                          justifyContent:"center",
                          gap: id === "credito" ? 5 : 0,
                          padding:"7px 8px",
                          borderRadius:9,
                          border:`1.5px solid ${method===id ? T.ink : T.border}`,
                          background:method===id ? T.ink : T.surface,
                          color:method===id ? "#fff" : T.inkMid,
                          fontSize:12,
                          fontWeight:600,
                          cursor:"pointer",
                        }}>
                        {id === "credito" ? (
                          <>
                            <CreditCard size={11} style={{ flexShrink:0 }} />
                            <span style={{ whiteSpace:"nowrap" }}>{label}</span>
                            <span
                              aria-hidden
                              style={{
                                width:5,
                                height:5,
                                borderRadius:9999,
                                flexShrink:0,
                                background: method === "credito" ? (cardPanelOpen && !cardPanelExiting ? T.green : T.purple) : "transparent",
                              }}
                            />
                          </>
                        ) : (
                          <span style={{ whiteSpace:"nowrap" }}>{label}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                {renderAccountSettlement()}
                {!isRefund && (
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 14px", background:T.bg, borderRadius:10, border:`1px solid ${isRecurring ? T.blue : T.border}`, cursor:"pointer", transition:"border-color 0.15s" }}
                    onClick={() => {
                      setIsRecurring((r) => {
                        if (!r) setModalityChoice("avista");
                        return !r;
                      });
                      if (!isRecurring) {
                        setRecurrencePanelOpen(true);
                        setRecurrencePanelExiting(false);
                      } else beginCloseRecurrencePanel();
                    }}>
                    <div style={{ display:"flex", alignItems:"center", gap:9 }}>
                      <Repeat size={14} color={isRecurring ? T.blue : T.inkLight} />
                      <div>
                        <div style={{ ...G, fontSize:12, fontWeight:600, color:T.ink }}>Transação recorrente</div>
                        <div style={{ ...G, fontSize: 11, color:T.inkLight }}>Repetir automaticamente</div>
                      </div>
                    </div>
                    <div style={{ width:38, height:22, borderRadius:11, background:isRecurring ? T.blue : T.inkFaint, position:"relative", transition:"background 0.2s", flexShrink:0 }}>
                      <div style={{ position:"absolute", top:3, left:isRecurring?18:3, width:16, height:16, borderRadius:9999, background:"#fff", transition:"left 0.2s", boxShadow:T.sm }} />
                    </div>
                  </div>
                )}
                {!novaRecorrencia && (
                  <div style={{ border:`1px solid ${T.border}`, borderRadius:12 }}>
                    <div onClick={() => setShowImpact(s => !s)}
                      style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 16px", cursor:"pointer", userSelect:"none", borderRadius:12, transition:"background 0.12s" }}
                      onMouseEnter={e => e.currentTarget.style.background = T.bg}
                      onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                      <div style={{ display:"flex", alignItems:"center", gap:7 }}>
                        <Zap size={14} color={T.amber} fill={T.amber} />
                        <span style={{ ...G, fontSize:13, fontWeight:700, color:T.ink }}>Impacto financeiro</span>
                      </div>
                      <span style={{ ...G, display:"flex", alignItems:"center", gap:4, fontSize:11, fontWeight:600, color:T.blue }}>
                        {showImpact ? "Recolher" : "Ver detalhes"} {showImpact ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                      </span>
                    </div>
                    {showImpact && (
                      <div style={{ padding:"0 16px 16px", borderTop:`1px solid ${T.border}` }}>
                        <NovaTransacaoImpactPanel
                          impactLive={financialImpact.impactLive}
                          financialImpact={financialImpact}
                          impactKpis={impactKpis}
                          amountNum={amountNum}
                          modalCategoryChoices={modalCategoryChoices}
                          cat={cat}
                          chartHeight={90}
                          marginBottom={14}
                          kpiValSize={14}
                          kpiTitleSize={8}
                          categoryNumSize={11}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <div style={{ flexShrink:0, padding:"14px 20px", borderTop:`1px solid ${T.border}`, background:T.surface }}>
            {txSubmitError && (
              <div style={{ ...G, fontSize:12, fontWeight:600, color:T.red, marginBottom:10, textAlign:"center" }}>{txSubmitError}</div>
            )}
            {review ? (
              txRetryConfirmPending ? (
                <div style={{ display:"flex", flexDirection:"column", gap:8, padding:"10px 12px", background:T.amberLight, border:`1px solid ${T.amberBorder}`, borderRadius:10 }}>
                  <span style={{ ...G, fontSize:12, fontWeight:600, color:T.ink, lineHeight:1.4 }}>
                    Este envio é um lançamento novo, e o anterior pode ter sido registrado. Confira seu extrato antes de continuar.
                  </span>
                  <div style={{ display:"flex", gap:8 }}>
                    <button onClick={cancelAmbiguousRetry}
                      style={{ ...G, flex:1, padding:"9px", borderRadius:8, border:`1px solid ${T.border}`, background:T.surface, fontSize:12, fontWeight:600, color:T.inkMid, cursor:"pointer" }}>
                      Cancelar
                    </button>
                    <button onClick={confirmAmbiguousRetry}
                      style={{ ...G, flex:1, padding:"9px", borderRadius:8, border:"none", background:T.amber, fontSize:12, fontWeight:700, color:T.ink, cursor:"pointer" }}>
                      Registrar assim mesmo
                    </button>
                  </div>
                </div>
              ) : (
              <div style={{ display:"flex", gap:8 }}>
                <button onClick={goBack}
                  style={{ ...G, display:"flex", alignItems:"center", gap:6, padding:"11px 16px", borderRadius:10, border:`1px solid ${T.border}`, background:T.surface, fontSize:13, fontWeight:600, color:T.inkMid, cursor:"pointer" }}
                  onMouseEnter={e => e.currentTarget.style.background = T.bg}
                  onMouseLeave={e => e.currentTarget.style.background = T.surface}>
                  <ChevronLeft size={14} /> Editar
                </button>
                <button onClick={handlePrimarySave} disabled={txSubmitting}
                  style={{ ...G, flex:1, padding:"11px", borderRadius:10, border:"none",
                    background:success ? T.green : typeColor,
                    fontSize:13, fontWeight:700,
                    color:"#fff",
                    cursor:txSubmitting ? "not-allowed" : "pointer", opacity:txSubmitting ? 0.75 : 1, display:"flex", alignItems:"center", justifyContent:"center", gap:6, transition:"background 0.25s", animation:success?"successPop 0.35s ease-out":"none" }}>
                  {success
                    ? <><Check size={14} /> {novaRecorrencia || isRecurring ? "Recorrência salva!" : "Registrado!"}</>
                    : novaRecorrencia || isRecurring ? "Confirmar recorrência" : (txSubmitting ? "Enviando…" : txCreateFailed ? retryLabel : `Confirmar ${tipo === "despesa" ? (isRefund ? "estorno" : "despesa") : "receita"}`)
                  }
                </button>
              </div>
              )
            ) : (
              <div style={{ display:"flex", gap:8 }}>
                <Btn variant="outGray" onClick={beginClose}>Cancelar</Btn>
                {novaRecorrencia || isRecurring ? (
                  <button onClick={() => { if (!desc.trim()) { setDescError(true); descRef.current?.focus(); return; } goReview(); }}
                    style={{ ...G, flex:1, padding:"11px", borderRadius:10, border:"none", background:typeColor, fontSize:13, fontWeight:700, color:"#fff", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
                    Revisar recorrência <ChevronRight size={14} />
                  </button>
                ) : (
                  <button onClick={() => { if (!desc.trim()) { setDescError(true); descRef.current?.focus(); return; } goReview(); }} disabled={!amountNum}
                    style={{ ...G, flex:1, padding:"11px", borderRadius:10, border:"none", background:!amountNum ? T.inkFaint : typeColor, fontSize:13, fontWeight:700, color:"#fff", cursor:!amountNum ? "not-allowed" : "pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:6, transition:"background 0.2s" }}>
                      Revisar {tipo==="despesa" ? (isRefund ? "estorno" : "despesa") : "receita"} <ChevronRight size={14} />
                  </button>
                )}
              </div>
            )}
          </div>
          </>}
        </div>
      </div>
    </div>
  );
};
