import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGateway } from "ai";
import { loadEnv } from "../../config/env.ts";
export { generateText } from "ai";

export const provider = createOpenAICompatible({
  name: "nvidia",
  apiKey: process.env.NIM_API_KEY,
  baseURL: "https://integrate.api.nvidia.com/v1",
});

export function researchModel() {
  const env = loadEnv();
  // Provider priority: Vercel AI Gateway → Groq → NVIDIA NIM (first key that is set).
  if (env.AI_GATEWAY_API_KEY) return createGateway({ apiKey: env.AI_GATEWAY_API_KEY })(env.AI_GATEWAY_MODEL);
  // Groq handles the large contract tool schemas that NIM's GLM endpoint rejects.
  if (env.GROQ_API_KEY)
    return createOpenAICompatible({
      name: "groq",
      apiKey: env.GROQ_API_KEY,
      baseURL: "https://api.groq.com/openai/v1",
    })(env.GROQ_MODEL);
  if (!env.NIM_API_KEY) throw new Error("AI_GATEWAY_API_KEY, GROQ_API_KEY or NIM_API_KEY must be configured");
  return createOpenAICompatible({
    name: "nvidia",
    apiKey: env.NIM_API_KEY,
    baseURL: "https://integrate.api.nvidia.com/v1",
  })(env.NIM_MODEL);
}
