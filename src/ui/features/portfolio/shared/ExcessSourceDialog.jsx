import React, { useState } from "react";

import { Btn } from "../../../components/primitives.jsx";
import { SIZE, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { fmtMoney, signOf } from "../model/portfolioFormat.js";
import { DialogFrame } from "./CheckValueDialog.jsx";
import { investmentErrorView } from "./portfolioNotice.jsx";

const NO_NAME = "Seu cliente";

/**
 * 422 `EXCESS_ANSWER_REQUIRED{source_bucket, available, value, excess}` → os números da pergunta; qualquer outro erro →
 * `null`. Os valores chegam como texto decimal: `currency` é a da instituição. Quem chama (cadastro, “O que tem aqui?”,
 * “Fiz este investimento”, restaurar) guarda o corpo que enviou, abre a janela e reenvia com `excess_answer`.
 */
export function excessPromptFromError(error, { currency = null } = {}) {
  const view = investmentErrorView(error);
  if (view.code !== "EXCESS_ANSWER_REQUIRED") return null;
  const { source_bucket: sourceBucket = null, available = null, value = null, excess = null } = view.params ?? {};
  return { sourceBucket, available, value, excess, currency };
}

/**
 * A pergunta (F27–F29, R-C11 do servidor): textos aprovados no lote P6 (T33–T35). Sem artigo antes do nome (O5).
 * `acknowledged` = o balde já foi reconhecido como parado (“parados” no lugar de “sem detalhe”).
 */
export function excessQuestion({ institutionShortName, available, value, excess, currency = null, acknowledged = false }) {
  const where = institutionShortName ?? "esta instituição";
  const word = acknowledged ? "parado" : "sem detalhe";
  if (signOf({ amount: available?.amount ?? available, currency: available?.currency ?? currency }) === 0) {
    return `Em ${where} não havia dinheiro ${word}. De onde vieram os ${fmtMoney(value, currency)}?`;
  }
  const plural = acknowledged ? "parados" : "sem detalhe";
  return `Em ${where} havia ${fmtMoney(available, currency)} ${plural}, e este investimento é de ${fmtMoney(value, currency)}. De onde vieram os outros ${fmtMoney(excess, currency)}?`;
}

/** As duas respostas, na voz certa (consultora: “{Nome} colocou mais dinheiro em {inst}”; sem nome “Seu cliente…”). */
export function excessAnswers({ institutionShortName, audience = "self", clientName = null }) {
  const where = institutionShortName ?? "esta instituição";
  const name = typeof clientName === "string" && clientName.trim() ? clientName : NO_NAME;
  return [
    { key: "new_money", label: audience === "consultant" ? `${name} colocou mais dinheiro em ${where}` : `Coloquei mais dinheiro em ${where}` },
    { key: "already_in_total", label: `Já estava em ${where}. Conferir o total` },
  ];
}

/**
 * “De onde veio o resto?” (B5 R-CC8, B15): o investimento novo passou do valor sem detalhe. Duas respostas e “Cancelar”
 * (volta ao formulário sem gravar). `onAnswer(excess_answer)` faz a gravação (o formulário reenvia com a resposta);
 * pode devolver uma promessa: enquanto espera os botões travam e, se falhar, o texto do erro aparece aqui e a janela
 * continua aberta.
 */
export function ExcessSourceDialog({ institutionShortName = null, available, value, excess, currency = null, acknowledged = false, audience = "self", clientName = null, isMobile = false, onAnswer, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const question = excessQuestion({ institutionShortName, available, value, excess, currency, acknowledged });
  const answers = excessAnswers({ institutionShortName, audience, clientName });

  const answer = async (key) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onAnswer?.(key);
    } catch (e) {
      setError(investmentErrorView(e).text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogFrame title={question} ariaLabel="De onde veio o resto?" titleSize="sheet" width={SIZE.dialog} isMobile={isMobile} mobile="sheet" onClose={onCancel} busy={busy}>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        {answers.map(({ key, label }) => (
          <Btn key={key} variant="secondary" size={isMobile ? "xl" : "lg"} full disabled={busy} onClick={() => answer(key)}>{label}</Btn>
        ))}
        <Btn variant="outGray" size={isMobile ? "xl" : "lg"} full disabled={busy} onClick={onCancel}>Cancelar</Btn>
        {error ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{error}</div> : null}
      </div>
    </DialogFrame>
  );
}
