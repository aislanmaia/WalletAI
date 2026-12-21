import React, { useCallback, useEffect, useRef, useState } from "react";

import { updatePosition } from "../../../../api/portfolio";
import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { ConfirmShell } from "../../cardHome/archive/ArchiveCardDialog.jsx";
import { CreateShell } from "../../debts/create/CreateShell.jsx";
import { usePosition } from "../model/usePosition.js";
import { investmentErrorView } from "../shared/portfolioNotice.jsx";
import { TermsStep } from "./CompleteSteps.jsx";
import { INVESTMENTS_PATH, fieldSlot, formFromPosition, positionPatchBody, validateEditStep } from "./createModel.js";
import { useSaveInvestment } from "./useSaveInvestment.js";
import { useReportUnsaved } from "../shared/unsavedGuard.js";

const FLOW = "Editar investimento";
const LOAD_ERROR = "Não foi possível carregar o investimento.";
const detailPath = (positionId) => `${INVESTMENTS_PATH}/${positionId}`;

/**
 * Cadastro completo em modo edição (Q-B6-2): `/investments/new/complete?edit={positionId}`. Carrega o investimento (E3), pré-preenche
 * só os atributos que o E8 aceita e grava por `PATCH` com o que mudou; o valor é proibido, então não há campo de valor, de aplicado
 * nem de preço de hoje. Aviso com Desfazer (o `undo` do E8); “Sair” volta ao detalhe do investimento.
 */
export function EditCreateFlow({ organizationId, isMobile = false, navigate, router = null, positionId, today = null }) {
  const position = usePosition({ organizationId, positionId });
  const firstOrg = useRef(organizationId);
  useEffect(() => { if (firstOrg.current !== organizationId) navigate(INVESTMENTS_PATH); }, [organizationId, navigate]);
  const back = detailPath(positionId);
  const close = useCallback(() => navigate(back), [navigate, back]);

  if (position.status === "error") {
    return (
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={1} total={1} question="Editar" onBack={close} onClose={close} wide>
        <div role="alert" style={{ ...TYPE.rowText, color: T.inkMid, display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
          <span>{LOAD_ERROR}</span>
          <Btn variant="outGray" small onClick={position.retry}>Tentar de novo</Btn>
        </div>
      </CreateShell>
    );
  }
  if (!position.data || position.data.position_id !== positionId) {
    return (
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={1} total={1} question="Editar" onBack={close} onClose={close} wide>
        <SkelBlock width="100%" height={SPACE[28] * 4} />
      </CreateShell>
    );
  }
  return <EditContent key={positionId} organizationId={organizationId} isMobile={isMobile} navigate={navigate} router={router} position={position.data} today={today ?? position.data.today} />;
}

function EditContent({ organizationId, isMobile, navigate, router, position, today }) {
  const positionId = position.position_id;
  const currency = position.currency;
  const back = detailPath(positionId);
  const base = React.useMemo(() => formFromPosition(position, { today }), [position, today]);
  const [form, setForm] = useState(base);
  const [errors, setErrors] = useState({});
  const [leaving, setLeaving] = useState(false);
  const { save, pending, error: saveError } = useSaveInvestment({ organizationId, isMobile, router, arrivePath: back });

  const body = positionPatchBody(form, base, { currency });
  const dirty = Object.keys(body).length > 0;
  useReportUnsaved(dirty, { title: "Sair sem salvar?", body: "O que você mudou não fica salvo.", stay: "Continuar editando" });
  const patch = useCallback((changes) => {
    setForm((f) => ({ ...f, ...changes }));
    setErrors({});
  }, []);
  const close = () => { if (dirty) setLeaving(true); else navigate(back); };

  const submit = async () => {
    const found = validateEditStep(form, { currency });
    if (Object.keys(found).length) { setErrors(found); return; }
    if (!dirty) { navigate(back); return; }
    const out = await save({
      signature: JSON.stringify(body),
      send: () => updatePosition(organizationId, positionId, body),
      handled: (error) => {
        const view = investmentErrorView(error);
        const slot = view.field ? fieldSlot(view.field, form.productType, { editing: true }) : null;
        if (!slot) return false;
        setErrors({ [slot]: view.text });
        return true;
      },
      notice: (response) => ({ id: positionId, accountId: position.account_id ?? null, text: <><strong>{response.position?.name ?? position.name}</strong>{" atualizado"}</> }),
    });
    if (out.ok) navigate(back);
  };

  return (
    <>
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={1} total={1} question={position.name} onBack={close} onClose={close}
        primary={{ label: pending ? "Salvando…" : "Salvar", onClick: submit, disabled: pending }} wide busy={pending} error={saveError}>
        <TermsStep form={form} patch={patch} errors={errors} isMobile={isMobile} currency={currency} today={today} editing />
      </CreateShell>
      {leaving ? (
        <ConfirmShell title="Sair sem salvar?" isMobile={isMobile} onClose={() => setLeaving(false)}>
          <span style={{ ...TYPE.rowText, color: T.inkMid }}>O que você mudou não fica salvo.</span>
          <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "flex-end", gap: SPACE[8] }}>
            <Btn variant="secondary" size={isMobile ? "xl" : "lg"} onClick={() => setLeaving(false)}>Continuar editando</Btn>
            <Btn variant="dark" size={isMobile ? "xl" : "lg"} onClick={() => navigate(back)}>Sair</Btn>
          </div>
        </ConfirmShell>
      ) : null}
    </>
  );
}
