// F-Q3: bandeira local POR APARELHO, por usuário e organização.
export const timezoneQuestionDismissedKey = (userId, organizationId) => `fincla_tz_question_dismissed:${userId}:${organizationId}`;

export function isTimezoneQuestionDismissed(userId, organizationId) {
  if (!userId || !organizationId) return false;
  try { return window.localStorage.getItem(timezoneQuestionDismissedKey(userId, organizationId)) === "1"; } catch { return false; }
}

export function dismissTimezoneQuestion(userId, organizationId) {
  if (!userId || !organizationId) return;
  try { window.localStorage.setItem(timezoneQuestionDismissedKey(userId, organizationId), "1"); } catch { /* sem armazenamento: a pergunta pode voltar */ }
}
