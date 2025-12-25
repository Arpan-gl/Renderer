import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeScript } from "@/components/theme-script";
import { Toaster } from "sonner";
import { ClerkProvider } from '@clerk/nextjs';

export const metadata: Metadata = {
  title: "Play DocuChat - Chat with Your PDFs and Documents",
  description:
    "Play DocuChat lets you create, edit, and manage beautifully formatted PDFs just by chatting—no complicated tools, just conversation.",
  keywords: [
    "DocuChat",
    "Play DocuChat",
    "Chat PDF",
    "AI documents",
    "Next.js",
    "TypeScript",
    "Tailwind CSS",
    "ShadCN",
  ],
  authors: [{ name: "Play DocuChat" }],
  creator: "Play DocuChat",
  publisher: "Play DocuChat",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://play-docuchat.com",
    title: "Play DocuChat - Chat with Your PDFs and Documents",
    description:
      "Create and refine professional PDFs through natural language conversation with Play DocuChat.",
    siteName: "Play DocuChat",
  },
  twitter: {
    card: "summary_large_image",
    title: "Play DocuChat - Chat with Your PDFs and Documents",
    description:
      "Turn ideas into chat-editable PDFs in seconds with Play DocuChat.",
    creator: "@playdocuchat",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5" />
        <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#0a0a0a" media="(prefers-color-scheme: dark)" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <ThemeScript />
      </head>
      <body
        className="antialiased font-sans"
      >
        <ThemeProvider
          defaultTheme="system"
          storageKey="ui-theme"
        >
          {children}
          <Toaster richColors />
        </ThemeProvider>
      </body>
    </html>
    </ClerkProvider>
  );
}
