import { defineConfig } from "i18next-cli";

export default defineConfig({
  locales: ["it", "en"],
  extract: {
    input: "src/**/*.{js,jsx,mjs,ts,tsx}",
    output: "src/locales/{{language}}.json",
    defaultNS: false,
  },
});
