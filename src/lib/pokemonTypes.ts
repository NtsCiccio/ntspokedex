const TYPE_CLASSES: Record<string, string> = {
  normal: "bg-stone-500/15 text-stone-700 dark:text-stone-300",
  fire: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
  water: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  electric: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  grass: "bg-green-500/15 text-green-700 dark:text-green-300",
  ice: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
  fighting: "bg-red-500/15 text-red-700 dark:text-red-300",
  poison: "bg-purple-500/15 text-purple-700 dark:text-purple-300",
  ground: "bg-yellow-600/15 text-yellow-800 dark:text-yellow-300",
  flying: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  psychic: "bg-pink-500/15 text-pink-700 dark:text-pink-300",
  bug: "bg-lime-500/15 text-lime-700 dark:text-lime-300",
  rock: "bg-yellow-700/15 text-yellow-800 dark:text-yellow-300",
  ghost: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  dragon: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  dark: "bg-neutral-500/15 text-neutral-700 dark:text-neutral-300",
  steel: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  fairy: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

export function typeClass(type: string): string {
  return TYPE_CLASSES[type] ?? "bg-muted text-muted-foreground";
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

export function romanNumeral(id: number): string {
  return ROMAN[id - 1] ?? String(id);
}
