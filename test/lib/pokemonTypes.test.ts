import { describe, expect, it } from "vitest";
import { romanNumeral, typeClass } from "@/lib/pokemonTypes";

describe("typeClass", () => {
  it("matches known types and falls back for unknown ones", () => {
    expect(typeClass("fire")).toMatch(/bg-orange-500\/15/);
    expect(typeClass("grass")).toMatch(/bg-green-500\/15/);
    expect(typeClass("stellar")).toBe("bg-muted text-muted-foreground");
  });
});

describe("romanNumeral", () => {
  it("covers the nine generations and falls back to digits", () => {
    expect(romanNumeral(1)).toBe("I");
    expect(romanNumeral(4)).toBe("IV");
    expect(romanNumeral(9)).toBe("IX");
    expect(romanNumeral(10)).toBe("10");
    expect(romanNumeral(0)).toBe("0");
  });
});
