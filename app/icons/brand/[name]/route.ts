import { createBrandReader } from "@/lib/brand-icon";

export const dynamic = "force-dynamic";

const readIcon = createBrandReader(process.env.DATA_DIRECTORY || "data");

export async function GET(_request: Request, context: { params: Promise<{ name: string }> }) {
  const { name } = await context.params;
  const icon = await readIcon(name);
  if (!icon) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(icon), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, no-cache, must-revalidate",
    },
  });
}
