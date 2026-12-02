import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { TournamentProvider } from "@/components/providers/TournamentProvider";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "StatStrike Match Intelligence Engine",
  description: "Futuristic cricket analytics platform for analysts and teams.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <AuthProvider>
          <TournamentProvider>{children}</TournamentProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
