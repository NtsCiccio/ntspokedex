import type { TcgCardBrief, TcgCardDetail } from "../types/tcgdex";

const API_BASE = "https://api.tcgdex.net/v2";

// "eq:" is required: a bare dexId is a prefix match (6 also returns 60-69, 600-699)
export async function fetchCardsForDex(dexId: number, language: string): Promise<TcgCardBrief[]> {
  const res = await fetch(`${API_BASE}/${language}/cards?dexId=eq:${dexId}`);
  if (!res.ok) throw new Error("Errore nel recupero delle carte TCG");
  return res.json();
}

export async function fetchTcgCard(id: string, language: string): Promise<TcgCardDetail> {
  const res = await fetch(`${API_BASE}/${language}/cards/${id}`);
  if (!res.ok) throw new Error("Errore nel recupero della carta TCG");
  return res.json();
}
