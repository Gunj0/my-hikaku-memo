import { renderSiteOgImage } from "@/lib/server/og-image";

export async function GET() {
  return renderSiteOgImage();
}
