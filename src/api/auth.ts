// api/auth.ts
import apiClient from './client';
import { endSession, sessionClientHeaders, storeSession } from './session';
import { isTransientLoginFailure, withTransientRetries } from './loginResilience';
import type {
  LoginResponse,
  User,
  ChangePasswordRequest,
  ChangePasswordResponse,
  UpdateProfileRequest,
  RegisterOwnerRequest,
  RegisterOwnerResponse,
  RegisterMemberRequest,
  RegisterMemberResponse,
} from './types';

/**
 * Autentica um usuário e retorna o token JWT
 */
export const login = async (email: string, password: string): Promise<LoginResponse> => {
  return withTransientRetries(async () => {
    const response = await apiClient.post<LoginResponse>(
      '/auth/login',
      { email, password },
      // The browser only accepts the refresh cookie from a request made with credentials.
      { withCredentials: true, headers: sessionClientHeaders() },
    );

    if (response.data.token) {
      storeSession(response.data.token, response.data.expires_in);
    }

    return response.data;
  }, isTransientLoginFailure);
};

/**
 * Retorna informações do usuário autenticado
 */
export const getCurrentUser = async (): Promise<User> => {
  const response = await apiClient.get<User>('/auth/me');
  return response.data;
};

/**
 * Retorna o perfil do usuário autenticado (mesmo que /auth/me)
 */
export const getMyProfile = async (): Promise<User> => {
  const response = await apiClient.get<User>('/users/me');
  return response.data;
};

/**
 * Atualiza campos do perfil do usuário autenticado (partial update)
 */
export const updateMyProfile = async (
  data: UpdateProfileRequest
): Promise<User> => {
  const response = await apiClient.patch<User>('/users/me', data);
  return response.data;
};

/**
 * Verifica se o usuário está autenticado
 */
export const isAuthenticated = (): boolean => {
  return !!localStorage.getItem('auth_token');
};

/**
 * Sai: derruba a sessão no servidor (cookie de renovação) e apaga o estado local.
 * O estado local some na hora; falha de rede nunca impede a saída.
 */
export const logout = (): Promise<void> => endSession();

/**
 * Atualiza a senha do usuário autenticado
 */
export const changePassword = async (
  currentPassword: string,
  newPassword: string
): Promise<ChangePasswordResponse> => {
  const response = await apiClient.put<ChangePasswordResponse>(
    '/users/me/password',
    {
      current_password: currentPassword,
      new_password: newPassword,
    }
  );
  return response.data;
};

/**
 * Registra um novo usuário owner.
 *
 * A rota só existe quando `SIGNUP_ENABLED` está ligado no backend — em produção
 * ela está fechada e responde 404. O plano é decisão do servidor: mandar `plan`
 * no corpo devolve 422.
 */
export const registerOwner = async (
  email: string,
  password: string
): Promise<RegisterOwnerResponse> => {
  const response = await apiClient.post<RegisterOwnerResponse>(
    '/users/register/owner',
    { email, password }
  );
  return response.data;
};

/**
 * Registra um novo membro em uma organização (apenas owners)
 */
export const registerMember = async (
  email: string,
  password: string,
  organizationId: string
): Promise<RegisterMemberResponse> => {
  const response = await apiClient.post<RegisterMemberResponse>(
    '/users/register/member',
    {
      email,
      password,
      organization_id: organizationId,
    }
  );
  return response.data;
};

/**
 * Solicita e-mail com link de recuperação de senha (resposta genérica)
 */
export const forgotPassword = async (
  email: string
): Promise<{ message: string }> => {
  const response = await apiClient.post<{ message: string }>(
    '/auth/forgot-password',
    { email }
  );
  return response.data;
};

/**
 * Verifica (sem consumir) se um token de senha/ativação ainda é válido.
 * Permite à tela de definir senha mostrar "link inválido ou já usado" de cara.
 */
export const validateResetToken = async (
  token: string
): Promise<{ valid: boolean; first_password?: boolean }> => {
  const response = await apiClient.get<{ valid: boolean; first_password?: boolean }>(
    '/auth/reset-password/validate',
    { params: { token } }
  );
  return response.data;
};

/**
 * Redefine a senha com token recebido por e-mail
 */
export const resetPassword = async (
  token: string,
  newPassword: string
): Promise<{ message: string }> => {
  const response = await apiClient.post<{ message: string }>(
    '/auth/reset-password',
    { token, new_password: newPassword }
  );
  return response.data;
};
