import { API_CONFIG } from './config';
import { fetchWithSession, refreshAfterEntitlementChange } from './session';

export interface CheckoutQuote {
  catalog_version: string;
  selection: {
    persona: 'personal' | 'consultant';
    billing_cycle: 'monthly' | 'yearly';
    mode: 'progressive' | 'package' | null;
    seats: number | null;
    package_size: number | null;
    installments: number;
    coupon_code?: string | null;
  };
  total_cents: number;
  capacity: number | null;
  installments: number;
  installment_fee_cents: number;
  currency: 'BRL';
  regular_total_cents?: number | null;
  coupon_code?: string | null;
  coupon_percent_off?: number | null;
  discounted_charges?: number | null;
}

/** Only selection fields leave the browser; the server owns all pricing. */
export async function quoteCheckout(search: string, signal: AbortSignal): Promise<CheckoutQuote> {
  const params = new URLSearchParams(search);
  const selection: Record<string, string | number | null> = {
    persona: params.get('persona'),
    billing_cycle: params.get('billing_cycle'),
  };
  for (const key of ['mode', 'seats', 'package_size']) {
    if (params.has(key)) selection[key] = key === 'mode' ? params.get(key) : Number(params.get(key));
  }
  if (params.has('installments')) selection.installments = Number(params.get('installments'));
  if (params.has('coupon_code')) selection.coupon_code = params.get('coupon_code');
  const response = await fetch(`${API_CONFIG.BASE_URL}/plans/checkout-quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(selection),
    signal,
  });
  if (!response.ok) {
    const payload = await response.json?.().catch(() => null);
    throw new Error(typeof payload?.detail === 'string' ? payload.detail : response.status === 400 || response.status === 422
      ? 'A seleção de plano é inválida. Confira sua oferta e tente novamente.'
      : 'Não foi possível consultar sua oferta. Tente novamente.');
  }
  return response.json();
}

export interface CheckoutAttempt {
  has_access: boolean;
  id: string;
  status: 'preparing' | 'processing' | 'reconciling' | 'pending_payment' | 'declined' | 'active' | 'cancelled';
  quote: CheckoutQuote;
}

export class CheckoutRequestError extends Error {
  /** Set only on the 409 of POST /checkout/register (never on login) for a lead that never completed a checkout. */
  constructor(message: string, public code: string | undefined, public fields: string[] = [], public passwordResetAvailable = false) { super(message); }
}

let lastRefreshedAttempt: string | undefined;
const statusSeen = new Map<string, string>();

async function checkoutRequest<T>(path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 75000);
  try {
    const response = await fetchWithSession((token) => fetch(`${API_CONFIG.BASE_URL}/checkout/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: controller.signal,
    }));
    const payload = await response.json();
    if (!response.ok) throw new CheckoutRequestError(payload?.detail?.message || 'Não foi possível continuar. Confira os dados e tente novamente.', payload?.detail?.code, Array.isArray(payload?.detail?.fields) ? payload.detail.fields : [], payload?.detail?.password_reset_available === true);
    // Payment confirmed: renew the token so it carries the new entitlement (ADR 0023).
    const previous = payload?.id ? statusSeen.get(payload.id) : undefined;
    if (payload?.id) statusSeen.set(payload.id, payload.status);
    // Renew only on a transition to active seen in this tab (paying now, or watching it turn active),
    // not when the attempt was already active on first read (e.g. a panel mounting).
    const transitioned = path === 'pay' || (previous !== undefined && previous !== 'active');
    if (payload?.status === 'active' && transitioned && payload.id !== lastRefreshedAttempt) {
      lastRefreshedAttempt = payload.id;
      await refreshAfterEntitlementChange();
    }
    return payload;
  } finally { window.clearTimeout(timeout); }
}

export const registerCheckout = (body: { selection?: CheckoutQuote['selection']; persona?: 'personal' | 'consultant'; email: string; password: string; first_name: string; cpf_cnpj: string; phone: string; billing_cycle: string }) => checkoutRequest('register', body);
export const currentCheckout = () => checkoutRequest<CheckoutAttempt | null>('current');
/** Never retry a financial POST; the server reconciles uncertain outcomes. */
export const payCheckout = (body: unknown) => checkoutRequest<CheckoutAttempt>('pay', body);
export const requestWithdrawal = () => checkoutRequest<{ id: string; requested_at: string; status: "received" }>('withdrawal', {});
