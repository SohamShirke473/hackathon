import { Inngest } from "inngest";
import { civicFunctions } from "./civic.ts";
import { ragFunctions } from "./rag.ts";

export const inngest = new Inngest({
  id: "my-app",
  isDev: process.env.INNGEST_DEV === "1",
  eventKey: process.env.INNGEST_EVENT_KEY ?? "test-dev-key",
});

const helloWorld = inngest.createFunction(
  { id: "hello-world", triggers: [{ event: "test/hello.world" }] },
  async ({ event, step }) => {
    await step.sleep("wait-a-moment", "1s");
    return { message: `Hello ${event.data.email}!` };
  },
);

export const functions = [helloWorld, ...civicFunctions(inngest), ...ragFunctions(inngest)];
