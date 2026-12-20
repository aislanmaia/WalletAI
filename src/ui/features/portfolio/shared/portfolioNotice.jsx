import React, { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

import { newUndoKey, replayUndo } from "../../../../api/debts";
import { SAVE_FAILED_NOTICE } from "../../cards/model/hooks/useUndoNotice.js";
import { UndoToast } from "../../transactions/UndoToast.jsx";
import { fmtDate } from "../model/portfolioFormat.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";

/**
 * O aviso com Desfazer da Carteira que sobrevive à troca de tela (molde `debtNotice.jsx`, B8/B10): depois de salvar uma
 * conferência a pessoa volta para Meus Investimentos e o aviso continua lá, sem cronômetro (R-CF15, R-AV9). Vive numa raiz
 * própria no `body`. Um só aviso por vez; sai ao clicar em “Desfazer”, quando outro entra, quando a rota sai de
 * `arrivePath` (próxima ação) ou quando a organização muda.
 */
/** F31: o E14 só desfaz a conferência mais nova da instituição (409 `NEWER_CHECK_EXISTS`). */
const NEWER_CHECK_NOTICE = "Desfaça primeiro a conferência mais recente desta instituição.";

/** F32: o desfazer de uma declaração (E16) já coberta por uma conferência posterior (409 `FLOW_COVERED_BY_CHECK`). */
const COVERED_BY_CHECK_NOTICE = "Esta movimentação já entrou numa conferência. Desfaça a conferência primeiro.";
const UNDO_REFUSED_TEXT = Object.freeze({ NEWER_CHECK_EXISTS: NEWER_CHECK_NOTICE, FLOW_COVERED_BY_CHECK: COVERED_BY_CHECK_NOTICE });

let host = null;
let root = null;
let stopRouter = null;

function render(toast, onUndo, isMobile, dataSpec) {
  if (!host) {
    host = document.createElement("div");
    host.setAttribute("data-portfolio-notice-host", "");
    document.body.appendChild(host);
    root = createRoot(host);
  }
  root.render(<UndoToast toast={toast} onUndo={onUndo} ttlMs={null} variant="cards" isMobile={isMobile} dataSpec={dataSpec} wrap />);
}

/** Tira o aviso da tela. */
export function clearPortfolioNotice() {
  stopRouter?.();
  stopRouter = null;
  if (!root) return;
  const r = root;
  const h = host;
  root = null;
  host = null;
  queueMicrotask(() => { r.unmount(); h?.remove(); });
}

/** O aviso de uma organização nunca atravessa para outra (o Desfazer dele é da anterior). */
export function useClearPortfolioNoticeOnOrganizationChange(organizationId) {
  const previous = useRef(organizationId);
  useEffect(() => {
    if (previous.current !== organizationId) clearPortfolioNotice();
    previous.current = organizationId;
  }, [organizationId]);
}

/**
 * `undo`: `{ run }` ou o `undo{method, path, body}` cru do servidor (com `organizationId`): o aviso cria UMA chave de
 * idempotência quando nasce e a reusa em todo toque em “Desfazer”. Desfeito com sucesso → `notifyPortfolioChanged`
 * (`accountId`/`positionId` estreitam a releitura); `onUndone()` roda depois. Falha → “Não foi possível salvar” sem Desfazer.
 */
export function showPortfolioNotice({ id, text, undo = null, isMobile = false, onUndone = null, router = null, arrivePath = null, organizationId = null, accountId = null, positionId = null, dataSpec = undefined }) {
  stopRouter?.();
  stopRouter = null;
  const toast = { id, label: text };
  const watchRouter = () => {
    stopRouter?.();
    stopRouter = null;
    if (router?.subscribe && arrivePath) {
      stopRouter = router.subscribe("onResolved", () => {
        const path = router.state?.location?.pathname;
        if (path && path !== arrivePath) clearPortfolioNotice();
      });
    }
  };
  const failed = (error) => {
    const refused = UNDO_REFUSED_TEXT[error?.response?.data?.detail?.error];
    render({ id: `${id}:undo-failed`, label: refused ?? SAVE_FAILED_NOTICE }, undefined, isMobile, dataSpec);
    watchRouter();
  };
  const undoKey = undo && !undo.run && undo.path ? newUndoKey() : null;
  const run = undo?.run ? () => undo.run() : undoKey ? () => replayUndo(organizationId, undo, { idempotencyKey: undoKey }) : null;
  const onUndo = run
    ? async () => {
        clearPortfolioNotice();
        try {
          await run();
          if (organizationId) notifyPortfolioChanged(organizationId, { accountId, positionId });
          onUndone?.();
        } catch (error) {
          failed(error);
        }
      }
    : undefined;
  render(toast, onUndo, isMobile, dataSpec);
  watchRouter();
}

// ---------------------------------------------------------------- erros de escrita (A8)

const GENERIC = "Não foi possível salvar. Tente de novo.";

const REQUIRED_TEXT = Object.freeze({
  value: "Informe o valor de hoje.",
  applied_amount: "Informe quanto você aplicou.",
  applied_on: "Informe quando você aplicou.",
  ticker: "Informe o código.",
  quantity: "Informe a quantidade.",
  name: "Informe o nome.",
  account: "Informe onde está o dinheiro.",
  items: "Informe pelo menos um investimento ou marque que o resto está parado mesmo.",
  flow_answer: "Escolha uma resposta.",
  // E16 (declaração de dinheiro colocado/tirado): os campos do corpo.
  direction: "Escolha uma resposta.",
  occurred_on: "Informe quando.",
});

/** “rows[0].as_of” → “as_of”: o campo da linha, que é o nome que a janela usa. */
const fieldName = (field) => (typeof field === "string" ? field.replace(/^.*\./, "") : null);

/**
 * A8: o texto de um erro de escrita e o campo onde ele aparece. `answer`/`direction` (`added`/`withdrew`) escolhe
 * “quanto colocou/tirou”; `today` formata a data da última conferência. `EXCESS_ANSWER_REQUIRED` não é texto: devolve
 * `code` + `params` (`available`, `value`, `excess`) para abrir a pergunta “De onde veio?”. Sem resposta do servidor
 * (rede) ou código desconhecido: o texto geral.
 */
export function investmentErrorView(error, { answer = null, today = null } = {}) {
  const detail = error?.response?.data?.detail ?? null;
  const code = detail?.error ?? null;
  const params = detail?.params ?? {};
  const view = (field, text) => ({ code, field, text, params });
  switch (code) {
    case "INVESTMENT_FIELD_REQUIRED": {
      const field = fieldName(params.field);
      if (field === "amount") return view(field, answer === "withdrew" ? "Informe quanto tirou." : "Informe quanto colocou.");
      return view(field, REQUIRED_TEXT[field] ?? "Confira este campo.");
    }
    case "INVESTMENT_FIELD_INVALID": {
      const field = fieldName(params.field);
      return view(field, field === "value" ? "Para mudar o valor, use Conferir valor." : field === "maturity_on" ? "O vencimento vem depois da aplicação." : "Confira este campo.");
    }
    case "INVESTMENT_DATE_IN_FUTURE":
      return view(fieldName(params.field) ?? "as_of", "A data não pode ser depois de hoje.");
    case "INVESTMENT_CHECK_DATE_NOT_AFTER_LAST":
      return view("as_of", `A data não pode ser antes da última conferência (${fmtDate(params.last_checked_on, today)}).`);
    case "FLOW_AMOUNT_REQUIRED":
      return view("flow_amount", answer === "withdrew" ? "Informe quanto tirou." : "Informe quanto colocou.");
    case "FIRST_CHECK_HAS_NO_FLOW":
      return view(null, "A primeira conferência é o ponto de partida: ainda não há o que comparar.");
    case "INVESTMENT_BUSY":
      return view(null, "Outra alteração está em andamento. Tente de novo em alguns segundos.");
    case "EXCESS_ANSWER_REQUIRED":
      return view(null, null);
    default:
      return { code, field: null, text: GENERIC, params };
  }
}
