import { useState } from "react";

import { buildCreateCreditCardPayload, formatCreditCardsApiError } from "../../data/creditCardsAdapter.js";
import { CardFormSheet } from "../creditCards/CardFormSheet.jsx";
import { parseMoneyInputFor } from "../../money/moneyInput.js";
import { useOrganizationBaseCurrency } from "../../money/useOrganizationBaseCurrency.js";

export function CreateCardDialog({ organizationId, isMobile, onCreate, onClose }) {
  const [issuer, setIssuer] = useState("");
  const [name, setName] = useState("");
  const [last4, setLast4] = useState("");
  const [brand, setBrand] = useState("Visa");
  const [limit, setLimit] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [closingDay, setClosingDay] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // O cartão nasce na conta padrão: o limite se lê na base da organização (#315).
  const orgBase = useOrganizationBaseCurrency(organizationId);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await onCreate(buildCreateCreditCardPayload({
        organizationId,
        brand: brand || issuer,
        displayName: name || issuer,
        last4Digits: last4,
        // O texto do campo é mascarado na moeda do cartão; o adaptador só lê "1.234,56", então vai o número.
        limitInput: limit ? (parseMoneyInputFor(limit, orgBase.currency) ?? 0) : limit,
        dueDay,
        closingDay,
      }));
      onClose();
    } catch (cause) {
      setError(formatCreditCardsApiError(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <CardFormSheet
      open
      isMobile={isMobile}
      isEdit={false}
      draftIssuer={issuer}
      setDraftIssuer={setIssuer}
      draftName={name}
      setDraftName={setName}
      draftLast4={last4}
      setDraftLast4={setLast4}
      draftBrand={brand}
      setDraftBrand={setBrand}
      draftLimit={limit}
      setDraftLimit={setLimit}
      draftDueDay={dueDay}
      setDraftDueDay={setDueDay}
      draftClosingDay={closingDay}
      setDraftClosingDay={setClosingDay}
      draftSuccess={false}
      saving={saving}
      error={error}
      onSave={save}
      onCancel={onClose}
      currency={orgBase.currency}
    />
  );
}
