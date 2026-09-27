export interface PublicPlanListItemMock {
  id: string;
  title: string;
  description: string;
  destination: string;
  durationDays: number;
  author: {
    name: string;
  };
  publishedAt: string;
}

export interface PublicPlanListMock {
  items: PublicPlanListItemMock[];
  nextCursor: string | null;
}

export const discoverReferenceDate = "2026-09-26T00:00:00.000Z";

export const publicPlansMock: PublicPlanListMock = {
  items: [
    {
      id: "kyoto-cultural-escape",
      title: "Kyoto Cultural Escape",
      description:
        "Temple mornings, quiet lanes and neighborhood food stops across four thoughtful days.",
      destination: "Kyoto, Japan",
      durationDays: 4,
      author: { name: "Minh Le" },
      publishedAt: "2026-09-24T09:30:00.000Z",
    },
    {
      id: "da-nang-food-and-beach",
      title: "Da Nang Food & Beach",
      description:
        "A coastal long weekend balancing local markets, city landmarks and time by the sea.",
      destination: "Da Nang, Vietnam",
      durationDays: 3,
      author: { name: "Linh Tran" },
      publishedAt: "2026-09-21T15:10:00.000Z",
    },
    {
      id: "seoul-city-adventure",
      title: "Seoul City Adventure",
      description:
        "Historic neighborhoods, contemporary design and late-night food in one compact route.",
      destination: "Seoul, South Korea",
      durationDays: 5,
      author: { name: "Nguyen Nguyen" },
      publishedAt: "2026-09-18T07:45:00.000Z",
    },
    {
      id: "ninh-binh-weekend",
      title: "Ninh Binh Weekend",
      description:
        "River landscapes, limestone viewpoints and village roads for an unrushed weekend.",
      destination: "Ninh Binh, Vietnam",
      durationDays: 2,
      author: { name: "Mai Pham" },
      publishedAt: "2026-09-12T12:00:00.000Z",
    },
    {
      id: "tokyo-modern-and-historic",
      title: "Tokyo: Modern & Historic",
      description:
        "A balanced Tokyo plan connecting old districts, modern architecture and everyday food.",
      destination: "Tokyo, Japan",
      durationDays: 5,
      author: { name: "Quang Vu" },
      publishedAt: "2026-09-07T03:20:00.000Z",
    },
    {
      id: "bali-relax-and-wellness",
      title: "Bali Relax & Wellness Journey",
      description:
        "Slow mornings, restorative stops and scenic drives through Bali's quieter corners.",
      destination: "Bali, Indonesia",
      durationDays: 6,
      author: { name: "Anna S." },
      publishedAt: "2026-08-30T11:15:00.000Z",
    },
    {
      id: "northern-vietnam-scenic-loop",
      title: "Northern Vietnam Scenic Loop",
      description:
        "Seven relative days through mountain towns, winding roads and welcoming local stays.",
      destination: "Ha Giang, Vietnam",
      durationDays: 7,
      author: { name: "Duc Pham" },
      publishedAt: "2026-08-23T06:00:00.000Z",
    },
    {
      id: "bangkok-street-food-safari",
      title: "Bangkok Street Food Safari",
      description:
        "Markets, canals and neighborhood specialties organized into an easy four-day plan.",
      destination: "Bangkok, Thailand",
      durationDays: 4,
      author: { name: "Somchai K." },
      publishedAt: "2026-08-14T14:40:00.000Z",
    },
  ],
  nextCursor: null,
};
