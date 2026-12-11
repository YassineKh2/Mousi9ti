import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/components/account/**/*.auth.test.tsx", "src/lib/syncEngine.test.ts", "src/lib/syncMerge.test.ts", "src/lib/syncSetup.test.ts"],
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "http://localhost:3001/" } },
  },
});
