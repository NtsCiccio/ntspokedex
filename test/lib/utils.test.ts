import { describe, expect, it } from "vitest";
import { capitalize } from "@/lib/utils";

describe("capitalize", () => {
  it("uppercases only the first character", () => {
    expect(capitalize("bulbasaur")).toBe("Bulbasaur");
    expect(capitalize("Pikachu")).toBe("Pikachu");
    expect(capitalize("")).toBe("");
  });
});
