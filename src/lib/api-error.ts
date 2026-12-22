import axios from "axios";
import { accessMessage } from "@/lib/access-message";
import { toast } from "@/components/ui/toast";

/** Set on errors the axios interceptor has already shown a toast for. */
const HANDLED = Symbol.for("defacto.apiErrorHandled");

type Flaggable = { [HANDLED]?: boolean };

export const markErrorHandled = (error: unknown): void => {
  if (error && typeof error === "object") (error as Flaggable)[HANDLED] = true;
};

const isHandled = (error: unknown): boolean =>
  Boolean(error && typeof error === "object" && (error as Flaggable)[HANDLED]);

/**
 * A displayable message from an API error.
 *
 * The server answers in two shapes and both must be handled — passing the
 * object form straight to `toast.error` makes React throw and blanks the page:
 *   { error: "message" }                     business endpoints
 *   { error: { code, message, details } }    auth, permissions, rate limits, validation
 */
export const getApiErrorMessage = (error: unknown, fallback = "Something went wrong"): string => {
  if (axios.isAxiosError(error)) {
    const payload = (error.response?.data as { error?: unknown } | undefined)?.error;
    if (typeof payload === "string" && payload.trim()) return payload;
    if (payload && typeof payload === "object") {
      const { message, details } = payload as { message?: unknown; details?: unknown };
      const access = accessMessage((details as { required?: unknown } | null | undefined)?.required);
      if (access) return access;
      if (Array.isArray(details)) {
        const issues = details
          .map((d) => (d && typeof d === "object" ? (d as { message?: unknown }).message : undefined))
          .filter((m): m is string => typeof m === "string" && m.length > 0);
        if (issues.length > 0) return issues.join(", ");
      }
      if (typeof message === "string" && message.trim()) return message;
    }
    return fallback;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
};

/**
 * Shows an error toast for a failed request — unless the axios interceptor
 * already announced it (access denied, rate limited, server error, offline),
 * which would otherwise produce two toasts for one failure.
 */
export const toastApiError = (error: unknown, fallback: string): void => {
  if (isHandled(error)) return;
  toast.error(getApiErrorMessage(error, fallback));
};
