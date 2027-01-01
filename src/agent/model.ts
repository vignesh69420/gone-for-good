// The one place that knows which model answers. On Vercel the gateway is paid with the
// project's own sign-in token, so there is no key to store or leak.
import { chatCompletionsModel, type ModelProvider } from "@future-agi/omega-core";

export const MODEL_ID = "reader";

export async function gatewayModel(): Promise<ModelProvider> {
  const apiKey = process.env.AI_GATEWAY_API_KEY || (await oidcToken());
  return chatCompletionsModel({
    id: MODEL_ID,
    baseUrl: process.env.AI_BASE_URL || "https://ai-gateway.vercel.sh/v1",
    model: process.env.AI_MODEL || "deepseek/deepseek-v4.1-flash-1214",
    apiKey,
  });
}

async function oidcToken(): Promise<string> {
  const { getVercelOidcToken } = await import("@vercel/oidc");
  return getVercelOidcToken();
}
