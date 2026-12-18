import { Press_Start_2P } from "next/font/google";

const jumbo = Press_Start_2P({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-jumbotron",
});

export default function CourtCallLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className={jumbo.variable}>{children}</div>;
}
