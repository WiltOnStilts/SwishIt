/** Canonical production origin used for metadata, sitemap, and absolute URLs. */
export const SITE_URL = "https://swishit.onrender.com";

/** Shared catalog — keep meta, JSON-LD, and homepage copy in sync. */
export const SWISHIT_GAMES = [
  {
    name: "Undefeated",
    path: "/undefeated" as const,
    description:
      "Draft a historical roster and simulate a season against all-time squads.",
  },
  {
    name: "Detective",
    path: "/detective" as const,
    description:
      "Daily NBA Connections puzzle with sixteen names and four hidden groups.",
  },
  {
    name: "Superstar Studio",
    path: "/superstar-studio" as const,
    description:
      "Build a custom NBA star from seven real-player attributes and project the career.",
  },
  {
    name: "Court Call",
    path: "/court-call" as const,
    description:
      "Blacktop arcade basketball from 1v1 to 5v5 with all-time rosters.",
  },
] as const;

export const SITE_DESCRIPTION =
  "SwishIt has four free basketball minigames: Undefeated, Detective, Superstar Studio, and Court Call. Play in the browser—no account required.";

/** Breadcrumb JSON-LD so Google treats game pages as children of the homepage hub. */
export function breadcrumbJsonLd(
  name: string,
  path: `/${string}`,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: SITE_URL,
      },
      {
        "@type": "ListItem",
        position: 2,
        name,
        item: `${SITE_URL}${path}`,
      },
    ],
  };
}

/** WebApplication JSON-LD for a single minigame page. */
export function gameJsonLd(
  name: string,
  path: `/${string}`,
  description: string,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name,
    url: `${SITE_URL}${path}`,
    description,
    applicationCategory: "GameApplication",
    operatingSystem: "Web browser",
    isAccessibleForFree: true,
    isPartOf: {
      "@type": "WebSite",
      name: "SwishIt",
      url: SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: "SwishIt",
      url: SITE_URL,
      logo: `${SITE_URL}/logo.png`,
    },
  };
}
