import React, { useCallback, useState } from "react";

import { createAccount } from "../../../../api/accounts";
import { AccountFormModal } from "../../accounts/AccountFormModal.jsx";
import { formatAccountsApiError } from "../../accounts/useAccountsData.js";
import { afterWrite } from "../../cards/model/hooks/useUndoNotice.js";

/**
 * “Cadastrar conta” sem sair do cadastro (SPEC-consignado §3.4): abre o `AccountFormModal` por cima do passo, cria a conta
 * (E: POST /accounts), recarrega a lista de contas do passo e avisa quem chamou (`onCreated(conta, alvo)`) para escolher a nova.
 * Nada do que foi digitado no cadastro muda: o estado dele fica em quem usa o hook.
 * `open(alvo)` abre; `isOpen` serve para travar Esc e o véu do cadastro enquanto a janela de conta está aberta.
 */
export function useNewAccountModal({ organizationId, reload, onCreated, currency = null }) {
  const [target, setTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const close = useCallback(() => { setTarget(null); setError(""); }, []);
  const open = useCallback((which) => { setError(""); setTarget(which); }, []);

  const submit = async (payload) => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const account = await createAccount(organizationId, payload);
      afterWrite(organizationId, [reload]);
      onCreated?.(account, target);
      setTarget(null);
    } catch (e) {
      setError(formatAccountsApiError(e));
    } finally {
      setSaving(false);
    }
  };

  const modal = target ? <AccountFormModal onClose={close} onSubmit={submit} isSaving={saving} error={error} initialCurrency={currency} /> : null;
  return { open, modal, isOpen: Boolean(target) };
}
