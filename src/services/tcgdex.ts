import { TCGDEX_BASE } from "@/lib/catalog";
import type { TcgCardBrief, TcgCardDetail } from "@/types/tcgdex";

// "eq:" is required: a bare dexId is a prefix match (6 also returns 60-69, 600-699)
export async function fetchCardsForDex(dexId: number, language: string): Promise<TcgCardBrief[]> {
  const res = await fetch(`${TCGDEX_BASE}/${language}/cards?dexId=eq:${dexId}`);
  if (!res.ok) throw new Error("failed to load TCG cards");
  return res.json();
}

export async function fetchTcgCard(id: string, language: string): Promise<TcgCardDetail> {
  const res = await fetch(`${TCGDEX_BASE}/${language}/cards/${id}`);
  if (!res.ok) throw new Error("failed to load TCG card");
  return res.json();
}
