import type { Metadata } from "next";
import { Noto_Naskh_Arabic, Noto_Sans_Arabic } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import { I18nProvider } from "@/i18n/provider";
import { requestLocale } from "@/i18n/server";
import { LOCALE_DIR } from "@/i18n/locales";

const notoNaskh = Noto_Naskh_Arabic({ subsets: ["arabic"], weight: ["400", "600", "700"], variable: "--font-noto-naskh", display: "swap" });
const notoSans = Noto_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--font-noto-sans-arabic", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Otrojah · Ahl Al-Quran", template: "%s · Otrojah" },
  description: "Otrojah (أترجة) Youth Quran School & Ahl Al-Quran (أهل القرآن) Adult Halaqa Management.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The saved language is applied on the server too, so the first paint already has the right direction.
  const locale = await requestLocale();
  return (
    <html lang={locale} dir={LOCALE_DIR[locale]} className={`${notoNaskh.variable} ${notoSans.variable}`}>
      <body className={locale === "ar" ? "antialiased lang-ar" : "antialiased"}>
        <I18nProvider initialLocale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
