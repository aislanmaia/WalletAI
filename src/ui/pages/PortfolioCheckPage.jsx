import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { getCheckDraft } from "../../api/portfolio";
import { Btn, PageTitle } from "../components/primitives.jsx";
import { SkelText } from "../components/Skeleton.jsx";
import { useMobileTop } from "../layouts/mobileChrome.js";
import { CONTROL_H, RADIUS, SIZE, SPACE, T } from "../tokens.js";
import { TYPE } from "../typography.js";
import { useUserToday } from "../time/useUserToday.js";
import { useKeyedResource } from "../features/cards/model/hooks/requestKey.js";
import { ClientAccountStrip } from "../features/clientView/ClientAccountStrip.jsx";
import { useClientView } from "../features/clientView/clientViewContext.js";
import { CheckBatchMobile, CheckBatchMobileSkeleton } from "../features/portfolio/check/CheckBatchMobile.jsx";
import { CheckBatchSkeleton, CheckBatchTable, dropTextFor } from "../features/portfolio/check/CheckBatchTable.jsx";
import { savedNoticeText, lineStatus } from "../features/portfolio/check/checkModel.js";
import { useCheckForm } from "../features/portfolio/check/useCheckForm.js";
import { fmtDate, portfolioRequestKey } from "../features/portfolio/model/portfolioFormat.js";
import { notifyPortfolioChanged } from "../features/portfolio/model/portfolioInvalidation.js";
import { DialogFrame } from "../features/portfolio/shared/CheckValueDialog.jsx";
import { PastFlowAnswerDialog } from "../features/portfolio/shared/PastFlowAnswerDialog.jsx";
import { showPortfolioNotice, useClearPortfolioNoticeOnOrganizationChange } from "../features/portfolio/shared/portfolioNotice.jsx";

const HOME = "/investments";

/** CF3 / §5 modo consultora: o apoio do computador, com a voz de quem lê. */
export function supportText({ today, audience, clientName }) {
  const date = fmtDate(today, today);
  if (audience === "consultant") {
    const name = typeof clientName === "string" && clientName.trim() ? clientName : "seu cliente";
    return `Para cada instituição: o valor que ${name} vê hoje, ${date}, no app do banco, e se colocou ou tirou dinheiro dali desde a última conferência. O que o Fincla já sabe vem preenchido.`;
  }
  return `Para cada instituição: o valor que o app do banco mostra hoje, ${date}, e se você colocou ou tirou dinheiro dali desde a última conferência. O que o Fincla já sabe vem preenchido.`;
}

function LoadError({ onRetry }) {
  return (
    <div data-spec="CF-erro" role="alert" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8], padding: `${SPACE[16]}px 0` }}>
      <span style={{ ...TYPE.cardTitle, color: T.ink }}>Não foi possível carregar suas instituições.</span>
      <span style={{ ...TYPE.rowText, color: T.inkMid }}>Seus dados estão guardados. Confira a conexão e tente de novo.</span>
      <Btn variant="secondary" size="lg" onClick={onRetry}>Tentar de novo</Btn>
    </div>
  );
}

export function LeaveDialog({ isMobile, onStay, onLeave, copy = null }) {
  return (
    <DialogFrame
      title={copy?.title ?? "Sair sem salvar?"} isMobile={isMobile} mobile="sheet" width={SIZE.dialog} onClose={onStay}
      footer={<><Btn variant="outGray" size={isMobile ? "xl" : "md"} onClick={onStay}>{copy?.stay ?? "Continuar conferindo"}</Btn><Btn variant="dark" size={isMobile ? "xl" : "md"} onClick={onLeave}>Sair</Btn></>}
    >
      <span style={{ ...TYPE.rowText, color: T.inkMid }}>{copy?.body ?? "Os valores digitados não serão guardados."}</span>
    </DialogFrame>
  );
}

function CheckBatch({ isMobile, organizationId, go, router, onDirtyChange = null }) {
  const clientView = useClientView();
  const audience = clientView.isClientView ? "consultant" : "self";
  const today = useUserToday();
  const resource = useKeyedResource({ key: portfolioRequestKey("checkDraft", organizationId), load: () => getCheckDraft(organizationId) });
  const draft = resource.status === "ready" ? resource.data : null;
  const clientName = draft?.client_first_name ?? null;
  const orgToday = draft?.today ?? today; // o dia da ORGANIZAÇÃO (E11), não o do usuário
  const form = useCheckForm({ organizationId, draft, today: orgToday });
  const [leaving, setLeaving] = useState(null); // { resolve } do bloqueio do roteador, ou {} do botão
  const [pending, setPending] = useState(null); // { row, check } do “Responder sobre outubro”
  const leaveResolver = useRef(null);

  // Acesso direto sem nenhuma instituição: volta para a lista (B8 §5 Vazio).
  useEffect(() => { if (resource.status === "ready" && (draft?.rows ?? []).length === 0) go(HOME); }, [resource.status, draft, go]);

  // O relatório do consultor guarda a troca de aba enquanto há valor digitado (ele não passa pelo histórico do roteador).
  const unsaved = Boolean(form.dirty || form.saving);
  useEffect(() => {
    if (!onDirtyChange) return undefined;
    onDirtyChange(unsaved);
    return () => onDirtyChange(false);
  }, [unsaved, onDirtyChange]);

  const requestLeave = useCallback(() => {
    if (form.saving) return;
    if (!form.dirty) { go(HOME); return; }
    setLeaving({});
  }, [form.dirty, form.saving, go]);

  // Qualquer outra saída (menu, barra de baixo) com algo digitado passa pela mesma pergunta.
  useEffect(() => {
    if (!(form.dirty || form.saving) || !router?.history?.block) return undefined;
    const unblock = router.history.block({
      // Salvando: não sai (como o botão), sem pergunta.
      blockerFn: () => (form.saving ? Promise.resolve(true) : new Promise((resolve) => { leaveResolver.current = resolve; setLeaving({ routed: true }); })),
      enableBeforeUnload: false,
    });
    return () => {
      unblock();
      // Uma pergunta ainda aberta não pode ficar pendurada para sempre.
      leaveResolver.current?.(false);
      leaveResolver.current = null;
    };
  }, [form.dirty, form.saving, router]);

  const stay = () => { leaveResolver.current?.(true); leaveResolver.current = null; setLeaving(null); };
  const leave = () => {
    const resolve = leaveResolver.current;
    leaveResolver.current = null;
    setLeaving(null);
    if (resolve) resolve(false); else go(HOME);
  };

  useMobileTop(isMobile ? { title: "Conferir valores", back: { label: "", run: requestLeave }, action: { label: "Cancelar", run: requestLeave } } : null);

  useEffect(() => {
    if (isMobile) return undefined;
    const onKey = (event) => { if (event.key === "Escape" && !leaving && !pending && !form.saving && !event.defaultPrevented) requestLeave(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isMobile, leaving, pending, form.saving, requestLeave]);

  const dropTexts = useMemo(() => {
    const map = {};
    form.rows.forEach((row, i) => {
      const status = lineStatus(row, form.lines[i]);
      const text = dropTextFor({ row, previewLine: form.previewOf(row), currencyValue: status.value, audience, clientName, today: orgToday });
      if (text) map[row.account_id] = text;
    });
    return map;
  }, [form, audience, clientName, orgToday]);

  const save = async () => {
    const result = await form.submit();
    if (result.ok) {
      notifyPortfolioChanged(organizationId);
      if (!result.alive) return;
      showPortfolioNotice({
        id: `checks:${result.response.batch_id}`,
        text: savedNoticeText({ count: result.count, today: orgToday, audience, clientName }),
        undo: result.response.undo, organizationId, isMobile, router, arrivePath: HOME,
      });
      go(HOME);
    } else if (result.error?.conflict) {
      resource.reload();
    }
  };

  if (resource.status === "error") return <LoadError onRetry={resource.retry} />;
  const loading = resource.status !== "ready";
  const ctx = { form, today: orgToday, audience, clientName, dropTexts, onOpenPending: (row, check) => setPending({ row, check }) };

  const dialogs = (
    <>
      {leaving ? <LeaveDialog isMobile={isMobile} onStay={stay} onLeave={leave} /> : null}
      {pending ? (
        <PastFlowAnswerDialog
          organizationId={organizationId} check={pending.check} institutionName={pending.row.name} institutionShortName={pending.row.short_name} currency={pending.row.currency}
          today={orgToday} audience={audience} clientName={clientName} isMobile={isMobile} router={router} arrivePath="/investments/check"
          onClose={() => setPending(null)} onSaved={() => { setPending(null); resource.reload(); }}
        />
      ) : null}
    </>
  );

  if (isMobile) {
    return (
      <div data-page="portfolio-check" style={{ display: "flex", flexDirection: "column", gap: SPACE[12], minWidth: 0 }}>
        <ClientAccountStrip isMobile kind="change" />
        <span style={{ ...TYPE.support, color: T.inkLight }}>{loading ? <SkelText sample="Valores de hoje, 15/12. O que o Fincla já sabe vem preenchido." /> : `Valores de hoje, ${fmtDate(draft.today, draft.today)}. O que o Fincla já sabe vem preenchido.`}</span>
        {loading ? <CheckBatchMobileSkeleton /> : <CheckBatchMobile ctx={ctx} onSave={save} />}
        {dialogs}
      </div>
    );
  }
  return (
    <div data-page="portfolio-check" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
      <button type="button" onClick={requestLeave} style={{ ...TYPE.link, color: T.inkMid, alignSelf: "flex-start", height: CONTROL_H.xs, display: "inline-flex", alignItems: "center", gap: SPACE[6], background: "transparent", border: 0, padding: 0, cursor: "pointer" }}>
        <ChevronLeft size={20} aria-hidden="true" />Meus Investimentos
      </button>
      <PageTitle sans="Conferir" serif="valores" />
      <ClientAccountStrip isMobile={false} kind="change" />
      <p style={{ ...TYPE.support, color: T.inkMid, margin: `${SPACE[6]}px 0 ${SPACE[20]}px` }}>
        {loading ? <SkelText sample="Para cada instituição: o valor que o app do banco mostra hoje, 15/12, e se você colocou ou tirou dinheiro dali desde a última conferência." /> : supportText({ today: draft.today, audience, clientName })}
      </p>
      {loading ? (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card }}><CheckBatchSkeleton /></div>
      ) : <CheckBatchTable ctx={ctx} onSave={save} onCancel={requestLeave} />}
      {dialogs}
    </div>
  );
}

/**
 * `/investments/check` (B8, lote): conferir o valor de todas as instituições de uma vez. Dados do E11; “rendeu na hora”,
 * contagem e resumo do E12; grava por E13 com Desfazer (E14). A organização é a chave do formulário: trocar de
 * organização descarta tudo e volta para a lista (§5). `navigate(path)` vem de quem monta (testes) ou do roteador.
 */
export function PortfolioCheckPage({ isMobile = false, organizationId, navigate: navigateProp = null, onDirtyChange = null }) {
  const router = useRouter({ warn: false });
  const go = useCallback((path) => {
    if (navigateProp) navigateProp(path);
    else router?.navigate({ to: path, ignoreBlocker: true });
  }, [navigateProp, router]);
  useClearPortfolioNoticeOnOrganizationChange(organizationId);
  const first = useRef(organizationId);
  useEffect(() => {
    if (first.current === organizationId) return;
    first.current = organizationId;
    go(HOME);
  }, [organizationId, go]);
  if (!organizationId) return null;
  return <CheckBatch key={organizationId} isMobile={isMobile} organizationId={organizationId} go={go} router={router} onDirtyChange={onDirtyChange} />;
}
