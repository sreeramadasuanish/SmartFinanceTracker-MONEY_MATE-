import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: { alias: [{ find: "../services/finance", replacement: fileURLToPath(new URL("./tests/finance.fixture.js", import.meta.url)) }] }
});
