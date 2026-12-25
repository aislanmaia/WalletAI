// api/passkeys.ts — entrar com Face ID / digital (WebAuthn). Contrato: /auth/passkeys/*.
import apiClient from './client';
import axios from 'axios';
import { sessionClientHeaders, storeSession } from './session';
import { isTransientLoginFailure, withTransientRetries } from './loginResilience';
import type { LoginResponse } from './types';

export interface Passkey {
  id: string;
  name: string | null;
  created_at: string;
  last_used_at: string | null;
}

/** `options` segue o JSON padrão do WebAuthn (base64url), pronto para o `@simplewebauthn/browser`. */
export interface PasskeyCeremony {
  challenge_id: string;
  options: any;
}

/**
 * Sem senha na primeira tentativa; se a sessão tem mais de 10 min o backend responde 403
 * `passkey_reauth_required` e o pedido se repete com `currentPassword`.
 */
export const getRegistrationOptions = async (currentPassword?: string): Promise<PasskeyCeremony> => {
  const response = currentPassword === undefined
    ? await apiClient.post<PasskeyCeremony>('/auth/passkeys/registration/options')
    : await apiClient.post<PasskeyCeremony>('/auth/passkeys/registration/options', { current_password: currentPassword });
  return response.data;
};

export const verifyRegistration = async (payload: {
  challenge_id: string;
  credential: unknown;
  name: string | null;
}): Promise<Passkey> => {
  const response = await apiClient.post<Passkey>('/auth/passkeys/registration/verify', payload);
  return response.data;
};

export const listPasskeys = async (): Promise<Passkey[]> => {
  const response = await apiClient.get<{ items?: Passkey[] }>('/auth/passkeys');
  return response.data?.items ?? [];
};

export const deletePasskey = async (id: string): Promise<void> => {
  await apiClient.delete(`/auth/passkeys/${encodeURIComponent(id)}`);
};

/** 429 / 403 são respostas do backend ("espere", "confirme a senha"): repetir só piora. */
const isRetryablePasskeyFailure = (error: unknown): boolean => {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  if (status === 429 || status === 403) return false;
  return isTransientLoginFailure(error);
};

// Os dois pedidos de login são públicos: um 401 aqui é "não deu para entrar", nunca "sessão expirada".
// Como o login por senha, repete só falhas transientes (a conexão fria do servidor logo ao abrir a tela).
export const getLoginOptions = async ({ quick = false }: { quick?: boolean } = {}): Promise<PasskeyCeremony> => {
  const request = async () => {
    const response = await apiClient.post<PasskeyCeremony>('/auth/passkeys/login/options', {}, { skipAuthExpired: true });
    return response.data;
  };
  // `quick`: o clique do usuário espera esta resposta e o gesto some se demorar (iOS) — uma tentativa só.
  return quick ? request() : withTransientRetries(request, isRetryablePasskeyFailure);
};

/** Mesmo corpo do `POST /auth/login`: guarda o token como o login por senha. */
export const verifyLogin = async (payload: { challenge_id: string; credential: unknown }): Promise<LoginResponse> => {
  const response = await apiClient.post<LoginResponse>('/auth/passkeys/login/verify', payload, { skipAuthExpired: true, withCredentials: true, headers: sessionClientHeaders() });
  if (response.data.token) {
    storeSession(response.data.token, response.data.expires_in);
  }
  return response.data;
};
