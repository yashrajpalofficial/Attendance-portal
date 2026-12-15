import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CloudWorks Support Portal',
  description: 'Centrally managed customer support, remote desktop, chat, and file storage.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
