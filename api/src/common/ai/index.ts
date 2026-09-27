import { createGateway } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { loadEnv } from "../../config/env.ts";
export { generateText } from "ai";

export function researchModel() {
  const env = loadEnv();
  if (env.MODEL_PROVIDER === "nim") {
    if (!env.NIM_API_KEY) throw new Error("NIM_API_KEY must be configured when MODEL_PROVIDER=nim");
    return createOpenAICompatible({
      name: "nvidia",
      apiKey: env.NIM_API_KEY,
      baseURL: "https://integrate.api.nvidia.com/v1",
    })(env.NIM_MODEL);
  }
  if (!env.AI_GATEWAY_API_KEY)
    throw new Error("AI_GATEWAY_API_KEY must be configured when MODEL_PROVIDER=gateway");
  return createGateway({ apiKey: env.AI_GATEWAY_API_KEY })(env.AI_GATEWAY_MODEL);
}
