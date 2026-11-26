export type Word = {
  id: string;
  text: string;
  partOfSpeech?: string | null;
  languageId?: string;
  level?: string | null;
  status?: string;
  createdById?: string | null;
  pronunciation?: { us: string; uk: string };
  imageUrl?: string;
  imageAlt?: string;
  categories?: Array<{ id: string; name: string; description?: string | null }>;
};
export type CatalogPage = {
  items: Word[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
    hasMore: boolean;
    nextOffset: number | null;
  };
};
