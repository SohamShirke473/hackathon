import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
export { generateText } from 'ai';

export const provider = createOpenAICompatible({
    name: 'nvidia',
    apiKey: process.env.NIM_API_KEY,
    baseURL: 'https://integrate.api.nvidia.com/v1',
});

export const model = provider('z-ai/glm-5.3-flash');

