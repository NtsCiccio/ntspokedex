import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import i18n from "@/i18n";

// the app's real i18n instance: resources are bundled, so this resolves immediately
await i18n.changeLanguage("it");

// without vitest globals, Testing Library cannot register its own cleanup
afterEach(cleanup);
