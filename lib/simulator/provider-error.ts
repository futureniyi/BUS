import 'server-only';

export type ProviderFailureCode = 'BILLING_LIMIT' | 'RATE_LIMIT' | 'AUTHENTICATION' | 'PERMISSION' | 'MODEL_ACCESS' | 'TIMEOUT' | 'NETWORK' | 'INVALID_RESPONSE' | 'REFUSAL' | 'UNAVAILABLE';
const messages: Record<ProviderFailureCode, string> = {
  BILLING_LIMIT: 'OpenAI billing or an API spending limit blocked this turn. Check the API project’s credits and spending limits.',
  RATE_LIMIT: 'OpenAI is temporarily rate limiting this project. Wait a moment before trying again.',
  AUTHENTICATION: 'OpenAI rejected the API key. Check OPENAI_API_KEY in the server environment and restart the server.',
  PERMISSION: 'The OpenAI request was denied. Check that the API key can create Responses and that its project allows the configured model.',
  MODEL_ACCESS: 'The configured OpenAI model is unavailable to this API project. Check model access in the OpenAI project settings.',
  TIMEOUT: 'OpenAI did not finish within the time limit. Reload this practice before retrying.',
  NETWORK: 'The server could not connect to OpenAI. Check its network connection, then reload this practice before retrying.',
  INVALID_RESPONSE: 'OpenAI returned a response that did not pass the simulator’s validation. Reload this practice before retrying.',
  REFUSAL: 'OpenAI could not respond to this practice message. Reload, then try a different fictional response.',
  UNAVAILABLE: 'OpenAI is temporarily unavailable. Reload this practice before retrying.',
};
export class ProviderFailure extends Error {
  constructor(public code: ProviderFailureCode, public status = 503) { super(messages[code]); }
}

// Only allowlisted categories leave this boundary. Never include a provider's
// message, response body, account details or submitted dialogue in an error.
export function providerFailure(status: number, body: unknown): ProviderFailure {
  const error = body && typeof body === 'object' ? (body as { error?: unknown }).error : null;
  const detail = error && typeof error === 'object' ? error as { code?: unknown; type?: unknown } : {};
  const codes = [detail.code, detail.type];
  if (codes.some(code => ['insufficient_quota', 'billing_hard_limit_reached', 'billing_not_active', 'usage_limit_reached', 'api_key_spend_limit_exceeded', 'credit_balance_exhausted', 'organization_spend_limit_exceeded', 'project_spend_limit_exceeded', 'organization_usage_limit_exceeded'].includes(code as string))) return new ProviderFailure('BILLING_LIMIT');
  if (status === 401) return new ProviderFailure('AUTHENTICATION');
  if (status === 404 || codes.includes('model_not_found')) return new ProviderFailure('MODEL_ACCESS');
  if (status === 403) return new ProviderFailure('PERMISSION');
  if (status === 429) return new ProviderFailure('RATE_LIMIT', 429);
  return new ProviderFailure('UNAVAILABLE');
}
