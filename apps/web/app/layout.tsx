import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Event Searcher",
  description:
    "Encuentra transmisiones deportivas de calidad sin publicidad molesta.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
