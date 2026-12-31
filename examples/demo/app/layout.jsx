export const metadata = {
  title: { default: 'Team directory', template: '%s | Team directory' },
  description: 'Browse profiles and user details.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
