import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

import { toast } from '@/components/ui/toast';
import { API_BASE_URL } from '@/lib/env';
import { getApiErrorMessage, markErrorHandled } from '@/lib/api-error';
import { authStore } from '@/store/auth-store';
import type { ApiError, AuthUser } from '@/types/auth';

const request = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  // The refresh token is an httpOnly cookie; native networking keeps its own
  // cookie jar, and this keeps the behaviour identical when running on web.
  withCredentials: true,
  timeout: 30_000,
});

/** Bare client for refresh calls — using `request` would recurse infinitely. */
const refreshClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
  timeout: 30_000,
});

request.interceptors.request.use((config) => {
  const token = authStore.getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/**
 * Refresh coordination.
 *
 * When a token expires, several parallel requests typically 401 at once. Without
 * coordination each would fire its own refresh, and because refresh tokens
 * rotate, the second would present an already-retired token and trip the
 * server's reuse detection — logging the user out entirely.
 *
 * So: the first 401 performs the refresh; every other request queues and is
 * replayed with the new token once it resolves.
 */
let isRefreshing = false;
let refreshQueue: Array<{ resolve: (token: string) => void; reject: (error: unknown) => void }> = [];

const flushQueue = (error: unknown, token: string | null) => {
  refreshQueue.forEach(({ resolve, reject }) => {
    if (token) resolve(token);
    else reject(error);
  });
  refreshQueue = [];
};

/** Called when the session cannot be recovered. Set by the auth provider. */
let onSessionExpired: (() => void) | null = null;
export const setSessionExpiredHandler = (handler: (() => void) | null) => {
  onSessionExpired = handler;
};

/** Called when the server demands a password change before anything else. */
let onPasswordChangeRequired: (() => void) | null = null;
export const setPasswordChangeRequiredHandler = (handler: (() => void) | null) => {
  onPasswordChangeRequired = handler;
};

const handleSessionExpiry = () => {
  authStore.clear();
  onSessionExpired?.();
};

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

/** Endpoints where a 401 is the answer itself, not a signal to refresh. */
const isAuthEndpoint = (url?: string): boolean =>
  Boolean(
    url &&
      (url.includes('/auth/login') ||
        url.includes('/auth/refresh') ||
        url.includes('/auth/forgot-password') ||
        url.includes('/auth/reset-password'))
  );

type RefreshedSession = { accessToken: string; user: AuthUser };

let refreshInFlight: Promise<RefreshedSession> | null = null;

const postRefresh = async (): Promise<RefreshedSession> => {
  const attempt = async () => {
    const { data } = await refreshClient.post('/api/auth/refresh');
    return data.data as RefreshedSession;
  };
  try {
    return await attempt();
  } catch (error) {
    const code = axios.isAxiosError(error)
      ? (error.response?.data as { error?: ApiError } | undefined)?.error?.code
      : undefined;
    // The token was rotated a moment ago and the cookie jar already holds the newer one.
    if (code === 'REFRESH_SUPERSEDED') return attempt();
    throw error;
  }
};

/** True when the server refused the session itself, not merely this attempt. */
export const isSessionRejected = (error: unknown): boolean => {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  return status === 400 || status === 401 || status === 403;
};

/** Refreshes the session once, however many callers ask at the same moment. */
export const refreshSession = (): Promise<RefreshedSession> => {
  if (!refreshInFlight) {
    refreshInFlight = postRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
};

request.interceptors.response.use(
  (response: AxiosResponse) => response,

  async (error: AxiosError<{ error?: ApiError | string }>) => {
    const originalRequest = error.config as RetriableConfig | undefined;
    const status = error.response?.status;
    // Business endpoints answer `{ error: "message" }`; the auth layer answers
    // `{ error: { code, message } }`. Only the object form carries a code.
    const rawError = error.response?.data?.error;
    const apiError = rawError && typeof rawError === 'object' ? rawError : undefined;

    // ------------------------------------------------------------ network
    if (!error.response) {
      // A cancelled request is not a failure worth shouting about.
      if (axios.isCancel(error)) return Promise.reject(error);
      toast.error('Network error', {
        description: 'Could not reach the server. Check your connection.',
      });
      markErrorHandled(error);
      return Promise.reject(error);
    }

    // --------------------------------------------------------------- 401
    if (status === 401 && originalRequest && !isAuthEndpoint(originalRequest.url)) {
      // A stale session (password changed, deactivated, role changed) cannot be
      // recovered by refreshing — the user must sign in again.
      const unrecoverable = ['TOKEN_STALE', 'ACCOUNT_INACTIVE', 'ROLE_INACTIVE'];
      if (apiError && unrecoverable.includes(apiError.code)) {
        handleSessionExpiry();
        toast.error('Session ended', { description: apiError.message });
        markErrorHandled(error);
        return Promise.reject(error);
      }

      if (originalRequest._retry) {
        handleSessionExpiry();
        markErrorHandled(error);
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          refreshQueue.push({
            resolve: (token: string) => {
              originalRequest._retry = true;
              originalRequest.headers.Authorization = `Bearer ${token}`;
              resolve(request(originalRequest));
            },
            reject,
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const { accessToken: newToken } = await refreshSession();

        authStore.setToken(newToken);
        flushQueue(null, newToken);

        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return request(originalRequest);
      } catch (refreshError) {
        if (!isSessionRejected(refreshError)) {
          // Rate limited, offline or a server fault: the session may still be
          // good, so fail this request and let the next one try again.
          flushQueue(refreshError, null);
          return Promise.reject(refreshError);
        }
        // The user is sent to the sign-in screen; no per-screen error toast.
        markErrorHandled(refreshError);
        flushQueue(refreshError, null);
        handleSessionExpiry();
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    // --------------------------------------------------------------- 403
    if (status === 403) {
      // A forced password change is a redirect, not a permission problem.
      const details = apiError?.details as { code?: string } | undefined;
      if (details?.code === 'PASSWORD_CHANGE_REQUIRED') {
        onPasswordChangeRequired?.();
        markErrorHandled(error);
        return Promise.reject(error);
      }

      toast.error('Access denied', {
        description: getApiErrorMessage(error, 'You do not have permission to do that.'),
      });
      markErrorHandled(error);
      return Promise.reject(error);
    }

    // --------------------------------------------------------------- 429
    if (status === 429) {
      toast.error('Too many requests', { description: 'Please slow down and try again in a moment.' });
      markErrorHandled(error);
      return Promise.reject(error);
    }

    // --------------------------------------------------------------- 5xx
    if (status && status >= 500) {
      toast.error('Server error', {
        description:
          typeof rawError === 'string'
            ? rawError
            : apiError?.requestId
              ? `Something went wrong. Reference: ${apiError.requestId}`
              : 'Something went wrong. Please try again.',
      });
      markErrorHandled(error);
    }

    return Promise.reject(error);
  }
);

/** Extracts a displayable message from an axios error (either server error shape). */
export const getErrorMessage = getApiErrorMessage;

export { refreshClient };
export default request;
