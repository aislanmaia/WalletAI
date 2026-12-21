import { createContext, useContext, useEffect } from "react";

/**
 * O relatório do consultor guarda a troca de aba enquanto um fluxo da carteira tem algo digitado. Quem monta o fluxo põe
 * aqui `report(dirty, copy)`; sem provider (a cliente, no app dela) não faz nada.
 * `copy` = `{ title, body, stay }`: a pergunta é a do próprio fluxo (“Sair sem cadastrar?”, “Sair sem salvar?”).
 */
export const UnsavedGuardContext = createContext(null);

export function useReportUnsaved(dirty, copy) {
  const report = useContext(UnsavedGuardContext);
  const { title = null, body = null, stay = null } = copy ?? {};
  useEffect(() => {
    if (!report || !dirty) return undefined;
    report(true, { title, body, stay });
    return () => report(false);
  }, [report, dirty, title, body, stay]);
}
