import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { fetchTypeTranslations } from "@/services/pokeapi";

export function useTypeTranslations() {
  const { i18n } = useTranslation();

  return useQuery({
    queryKey: ["typeTranslations", i18n.language],
    queryFn: () => fetchTypeTranslations(i18n.language),
    staleTime: Infinity,
  });
}
