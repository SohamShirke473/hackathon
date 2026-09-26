import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { loadEnv } from "../../config/env.ts";
export { generateText } from "ai";

export const provider = createOpenAICompatible({
  name: "nvidia",
  apiKey: process.env.NIM_API_KEY,
  baseURL: "https://integrate.api.nvidia.com/v1",
});

export function researchModel() {
  const env = loadEnv();
  if (!env.NIM_API_KEY) throw new Error("NIM_API_KEY is not configured");
  return createOpenAICompatible({
    name: "nvidia",
    apiKey: env.NIM_API_KEY,
    baseURL: "https://integrate.api.nvidia.com/v1",
  })(env.NIM_MODEL);
}
