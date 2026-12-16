import type { Metadata, Viewport } from "next";
import { Newsreader, Plus_Jakarta_Sans, IBM_Plex_Mono } from "next/font/google";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { LanguageProvider } from "@/components/providers/language-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { resolveInitialLanguage } from "@/utils/i18n/accept-language";
import { languageTypeToBcp47 } from "@/utils/i18n/bcp47";
import { getCanonicalOrigin } from "@/utils/safe-redirect";

const editorialSerif = Newsreader({
  variable: "--font-editorial-serif",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const editorialSans = Plus_Jakarta_Sans({
  variable: "--font-editorial-sans",
  subsets: ["latin"],
});

const editorialMono = IBM_Plex_Mono({
  variable: "--font-editorial-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export function generateMetadata(): Metadata {
  const origin = getCanonicalOrigin();
  const title = "Vellura — Cover letters grounded in your work";
  const description =
    "Draft clear, tailored cover letters directly from your stored resume and target role, edit on archival paper, and export clean PDFs.";

  return {
    metadataBase: new URL(origin),
    title,
    description,
    openGraph: {
      title,
      description,
      url: origin,
      siteName: "Vellura",
      locale: "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F3EC" },
    { media: "(prefers-color-scheme: dark)", color: "#141311" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const headerList = await headers();

  const cookieLang = cookieStore.get("vellura_ui_language")?.value;
  const initialLang = resolveInitialLanguage(
    headerList.get("accept-language"),
    cookieLang
  );
  const cookieOutput = cookieStore.get("vellura_output_language")?.value || initialLang;
  const htmlLang = languageTypeToBcp47(initialLang);

  return (
    <html
      lang={htmlLang}
      suppressHydrationWarning
      className={`${editorialSerif.variable} ${editorialSans.variable} ${editorialMono.variable} h-full`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          <LanguageProvider initialLanguage={initialLang} initialOutputLanguage={cookieOutput}>
            {children}
            <Toaster />
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
