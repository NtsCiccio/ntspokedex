import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGenerationStats } from "@/hooks/useGenerationStats";
import { fetchAllGenerationsWithRegions } from "@/services/pokeapi";

vi.mock("@/services/pokeapi", () => ({
  fetchAllGenerationsWithRegions: vi.fn(),
}));

const mocked = vi.mocked(fetchAllGenerationsWithRegions);

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mocked.mockReset();
});

describe("useGenerationStats", () => {
  it("counts the owned species of each generation", async () => {
    mocked.mockResolvedValue([
      { id: 1, name: "generation-i", region: "kanto", speciesIds: [1, 2, 3] },
      { id: 2, name: "generation-ii", region: "johto", speciesIds: [152] },
    ]);

    const { result } = renderHook(() => useGenerationStats(new Set([1, 3, 152])), { wrapper });

    await waitFor(() => expect(result.current.stats).toHaveLength(2));
    expect(result.current.stats[0]).toMatchObject({ total: 3, owned: 2 });
    expect(result.current.stats[1]).toMatchObject({ total: 1, owned: 1 });
  });

  it("reports an error instead of fake stats", async () => {
    mocked.mockRejectedValue(new Error("boom"));

    const { result } = renderHook(() => useGenerationStats(new Set()), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.stats).toEqual([]);
  });
});
