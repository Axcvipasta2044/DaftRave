import type { GifResultItem } from "@/lib/media/gifs";

interface CatalogGifEntry {
  id: string;
  title: string;
  tags: string[];
}

const VERIFIED_GIPHY_CATALOG: CatalogGifEntry[] = [
  { id: "10JhviFuU2gWD6", title: "Risa fuerte", tags: ["risa", "jajaja", "laugh", "lol", "divertido"] },
  { id: "lszAB3TzFtRaU", title: "Muriendo de risa", tags: ["risa", "jajaja", "laugh", "lol"] },
  { id: "ZqlvCTNHpqrio", title: "Minions risa", tags: ["risa", "jajaja", "laugh", "minions"] },
  { id: "3o6Zt4HU9uwXmXSAuI", title: "Risa sin parar", tags: ["risa", "jajaja", "laugh", "xd"] },
  { id: "3kzJvEciJa94SMW3hN", title: "Pikachu sorprendido", tags: ["anime", "wow", "pikachu", "sorpresa", "shock"] },
  { id: "6nWhy3ulBL7GSCvKw6", title: "Sorprendido", tags: ["anime", "wow", "pikachu", "sorpresa", "impactado"] },
  { id: "aUovxH8Vf9qDu", title: "Reacción anime", tags: ["anime", "reaccion", "risa", "cute"] },
  { id: "13HgwGsXF0aiGY", title: "A tope", tags: ["anime", "hype", "pc", "risa", "epico"] },
  { id: "GeimqsH0TLDt4tScGw", title: "Gato bailando", tags: ["baile", "gato", "musica", "vibing", "dance", "fiesta"] },
  { id: "l0MYt5jPR6QX5pnqM", title: "Baile fiesta", tags: ["baile", "fiesta", "celebracion", "dance", "hype"] },
  { id: "l0amJzVHIAfl7jMDos", title: "Baile oficina", tags: ["baile", "fiesta", "dance", "risa"] },
  { id: "3ohzdIuqJoo8QdKlnW", title: "Celebrando", tags: ["fiesta", "si", "yes", "hype", "baile"] },
  { id: "guufsF0Az3Lpu", title: "Comiendo palomitas", tags: ["palomitas", "popcorn", "cine", "drama"] },
  { id: "3o7aCTPPm4OHfRLSH6", title: "Palomitas", tags: ["palomitas", "popcorn", "cine", "drama"] },
  { id: "xT0xeJpnrWC4XWblEk", title: "Mente explotada", tags: ["wow", "mindblown", "sorpresa", "epico"] },
  { id: "l3q2XhfQ8oCkm1Ts4", title: "Aplausos", tags: ["aplausos", "clap", "bravo", "bien", "genial"] },
  { id: "1236TCtX5dsGEo", title: "Aplauso lento", tags: ["aplausos", "clap", "bravo"] },
  { id: "111ebonMs90YLu", title: "Pulgar arriba", tags: ["ok", "bien", "like", "pulgar", "genial"] },
  { id: "OPU6wzx8JrHna", title: "Triste / Llorando", tags: ["triste", "llorar", "sad", "cry"] },
  { id: "d2lcHJTG5Tscg", title: "Llorando fuerte", tags: ["triste", "llorar", "sad", "cry", "drama"] },
  { id: "bEVKYB487Lqxy", title: "Nervioso / Miedo", tags: ["miedo", "nervioso", "shock", "drama", "wow"] },
  { id: "nrXif9YExO9EI", title: "Todo en llamas", tags: ["fuego", "fire", "panico", "caos", "risa"] },
  { id: "Cmr1OMJ2FN0B2", title: "Hola saludando", tags: ["hola", "saludo", "hi", "hello"] },
  { id: "ASd0Ukj0y3qMM", title: "Hola Ralph", tags: ["hola", "saludo", "hi", "risa"] },
  { id: "3o7btPCcdNniyf0ArS", title: "Pensando", tags: ["confundido", "pensando", "what", "hmm"] },
  { id: "lkdH8FmImcGoylv3t3", title: "¿Qué?", tags: ["confundido", "que", "what", "risa"] },
];

function toGifResult(entry: CatalogGifEntry): GifResultItem {
  return {
    id: entry.id,
    title: entry.title,
    previewUrl: `https://media.giphy.com/media/${entry.id}/200w.webp`,
    url: `https://media.giphy.com/media/${entry.id}/200w.webp`,
  };
}

export function searchBuiltinGifs(query: string): GifResultItem[] {
  const normalized = query
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (!normalized) {
    return VERIFIED_GIPHY_CATALOG.map(toGifResult);
  }

  const terms = normalized.split(/\s+/).filter(Boolean);
  const matches = VERIFIED_GIPHY_CATALOG.filter((entry) => {
    const haystack = `${entry.title} ${entry.tags.join(" ")}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return terms.every((term) => haystack.includes(term));
  });

  return matches.map(toGifResult);
}
