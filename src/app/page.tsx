import HomeClient from "./home-client";
import { SITE_DESCRIPTION, SITE_URL, SWISHIT_GAMES } from "@/lib/site";

const homeJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "SwishIt",
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/logo.png`,
        width: 512,
        height: 512,
      },
      image: `${SITE_URL}/logo.png`,
      description: SITE_DESCRIPTION,
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: "SwishIt",
      alternateName: ["Swish It", "swishit.onrender.com"],
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "en-US",
    },
    {
      "@type": "ItemList",
      "@id": `${SITE_URL}/#minigames`,
      name: "SwishIt basketball minigames",
      description:
        "SwishIt publishes four free basketball minigames: Undefeated, Detective, Superstar Studio, and Court Call.",
      numberOfItems: SWISHIT_GAMES.length,
      itemListElement: SWISHIT_GAMES.map((game, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: game.name,
        url: `${SITE_URL}${game.path}`,
        description: game.description,
        item: {
          "@type": "WebApplication",
          name: game.name,
          url: `${SITE_URL}${game.path}`,
          description: game.description,
          applicationCategory: "GameApplication",
          operatingSystem: "Web browser",
          isAccessibleForFree: true,
          isPartOf: { "@id": `${SITE_URL}/#website` },
        },
      })),
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }}
      />
      <HomeClient />
    </>
  );
}
