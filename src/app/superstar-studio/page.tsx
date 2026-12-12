import type { Metadata } from "next";
import SuperstarStudioPage from "./superstar-game";
import { breadcrumbJsonLd, gameJsonLd, SITE_URL } from "@/lib/site";

const SUPERSTAR_DESCRIPTION =
  "Superstar Studio is one of SwishIt's four free basketball minigames. Assign real players to seven attributes, then generate the career projection that follows from your custom NBA star.";

export const metadata: Metadata = {
  title: "Superstar Studio — Build a Custom NBA Star · SwishIt",
  description: SUPERSTAR_DESCRIPTION,
  alternates: {
    canonical: "/superstar-studio",
  },
  openGraph: {
    title: "Superstar Studio — A SwishIt Basketball Minigame",
    description: SUPERSTAR_DESCRIPTION,
    url: "/superstar-studio",
    siteName: "SwishIt",
    images: [
      {
        url: "/logo.png",
        width: 512,
        height: 512,
        alt: "SwishIt",
      },
    ],
  },
};

export default function SuperstarStudioRoute() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            breadcrumbJsonLd("Superstar Studio", "/superstar-studio"),
          ),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            gameJsonLd(
              "Superstar Studio",
              "/superstar-studio",
              SUPERSTAR_DESCRIPTION,
            ),
          ),
        }}
      />
      <section className="sr-only" aria-hidden={false}>
        <h1>Superstar Studio</h1>
        <p>{SUPERSTAR_DESCRIPTION}</p>
        <p>
          SwishIt&apos;s other basketball minigames are Undefeated, Detective,
          and Court Call. Play all four free at {SITE_URL}.
        </p>
      </section>
      <SuperstarStudioPage />
    </>
  );
}
