import type { Metadata } from 'next';
import { JetBrains_Mono, Manrope, Newsreader, Source_Serif_4 } from 'next/font/google';
import './globals.css';
import { AuthSessionBridge } from '@/components/auth/AuthSessionBridge';
import { AnimatedBackground } from '@/components/shared/AnimatedBackground';
import { Navbar } from '@/components/shared/Navbar';
import { ThemeProvider } from '@/components/shared/ThemeProvider';

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const newsreader = Newsreader({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-serif',
  display: 'swap',
  adjustFontFallback: false,
});

const sourceSerif = Source_Serif_4({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-response',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Manas AI',
  description: 'Premium AI memory assistant scaffold for Manas AI.',
  icons: {
    icon: [
      { url: '/brand/manas-ai-logo.png', type: 'image/png', sizes: '2000x2000' },
    ],
    shortcut: ['/brand/manas-ai-logo.png'],
    apple: [{ url: '/brand/manas-ai-logo.png', sizes: '2000x2000', type: 'image/png' }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${manrope.variable} ${newsreader.variable} ${sourceSerif.variable} ${jetBrainsMono.variable} bg-background text-foreground antialiased font-sans`}>
        <ThemeProvider>
          <AuthSessionBridge />
          <AnimatedBackground />
          <Navbar />
          <main>{children}</main>
        </ThemeProvider>
      </body>
    </html>
  );
}
