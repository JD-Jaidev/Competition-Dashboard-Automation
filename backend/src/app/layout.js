export const metadata = {
  title: "JD's Competition Intelligence API",
  description: "Server-side API layer for JD's Competition Intelligence",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
