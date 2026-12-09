import { createClient } from "@aws-amplifygen3/backend-client-js";
import type { Database } from "@/db.types";

export type BackendClient = ReturnType<typeof createClient<Database>>;

let client: BackendClient | undefined;

export function getBackendConfig() {
  const url = process.env.AMPLIFY_BACKEND_URL ?? "";
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "";
  return { url, key };
}

export function isBackendConfigured() {
  const { url, key } = getBackendConfig();
  return Boolean(url && key);
}

export function isHostedDemo() {
  const { url } = getBackendConfig();
  return url.includes("shipstatus.backend.amplify.app");
}

export function backend(): BackendClient {
  if (!client) {
    const { url, key } = getBackendConfig();
    if (!url || !key) {
      throw new Error(
        "Amplify backend environment variables are not configured."
      );
    }
    client = createClient<Database>(url, key);
  }
  return client;
}

export function friendlyAuthError(code?: string, fallback?: string): string {
  switch (code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "Wrong email or password. Check your credentials and try again.";
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with this email already exists. Try signing in instead.";
    case "PASSWORD_TOO_SHORT":
      return "Password must be at least 8 characters long.";
    case "EMAIL_NOT_VERIFIED":
      return "Please verify your email address before signing in.";
    case "EMAIL_PASSWORD_SIGN_UP_DISABLED":
      return "Public sign-up is disabled on the live demo. Clone flaviocopes/shipstatus and run `npm install && aws amplifygen3 local run` to test sign-up locally.";
    case "over_request_rate_limit":
      return "Too many requests in a short window. Wait a minute and try again.";
    default:
      return fallback || "Authentication failed. Please try again.";
  }
}
