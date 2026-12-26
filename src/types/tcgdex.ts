export interface TcgCardBrief {
  id: string;
  localId: string;
  name: string;
  image?: string;
}

export interface TcgCardSet {
  id: string;
  name: string;
  cardCount?: { official: number; total: number };
}

export interface TcgCardVariants {
  normal?: boolean;
  reverse?: boolean;
  holo?: boolean;
  firstEdition?: boolean;
  wPromo?: boolean;
}

export interface TcgCardPricing {
  cardmarket?: {
    unit?: string;
    avg?: number;
    low?: number;
    trend?: number;
    updated?: string;
  };
  tcgplayer?: {
    unit?: string;
    updated?: string;
    normal?: { marketPrice?: number | null; lowPrice?: number | null };
  };
}

export interface TcgCardDetail {
  id: string;
  localId: string;
  name: string;
  image?: string;
  rarity?: string;
  dexId?: number[];
  set: TcgCardSet;
  variants?: TcgCardVariants;
  pricing?: TcgCardPricing;
}
