import { describe, expect, it } from "vitest";
import enJson from "@/locales/en.json";
import itJson from "@/locales/it.json";

// i18next v4 plural suffixes differ per language (it: one/many/other, en: one/other)
const baseKeys = (translations: Record<string, string>) =>
  new Set(Object.keys(translations).map((key) => key.replace(/_(one|many|other)$/, "")));

const placeholders = (value: string) =>
  [...value.matchAll(/\{\{(\w+)\}\}/g)]
    .map((match) => match[1])
    .sort()
    .join(",");

describe("locales", () => {
  it("it and en define the same translation keys", () => {
    expect([...baseKeys(itJson)].sort()).toEqual([...baseKeys(enJson)].sort());
  });

  it("every translation is non-empty and keeps the same placeholders", () => {
    for (const [key, value] of Object.entries(itJson)) {
      expect(value.trim().length, `empty it translation: ${key}`).toBeGreaterThan(0);

      const english = (enJson as Record<string, string>)[key];
      if (english === undefined) continue; // plural form that only Italian needs
      expect(english.trim().length, `empty en translation: ${key}`).toBeGreaterThan(0);
      expect(placeholders(english), `placeholders differ: ${key}`).toBe(placeholders(value));
    }
  });
});
