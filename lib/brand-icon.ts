import { lstat, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const sizes = new Map([
  ["180.png", 180],
  ["192.png", 192],
  ["512.png", 512],
  ["maskable-512.png", 512],
]);

async function renderIcon(file: string, size: number, maskable: boolean) {
  const image = sharp(await readFile(file), { density: 144, limitInputPixels: 36_000_000 });
  const padding = maskable ? 32 : 0;
  const inner = size - padding * 2;
  image.resize(inner, inner, { fit: "contain", background: "#ffffff00" });
  if (padding) image.extend({ top: padding, bottom: padding, left: padding, right: padding, background: "#ffffff" });
  if (maskable || size === 180) image.flatten({ background: "#ffffff" });
  return image.png().toBuffer();
}

export function createBrandReader(dataDirectory: string) {
  const logo = resolve(dataDirectory, "brand", "logo.svg");
  const cache = new Map<string, Promise<Buffer>>();
  let revision = "";

  return async function readBrandIcon(name: string) {
    const size = sizes.get(name);
    if (!size) return null;

    // Never serve an uploaded document or raw SVG. Only these fixed PNGs are public.
    const fallback = () => readFile(resolve("public/icons", `migra-${name}`));
    const file = await lstat(logo).catch(() => null);
    if (!file?.isFile() || !file.size || file.size > 2 * 1024 * 1024) return fallback();

    const key = `${file.ino}:${file.size}:${file.mtimeMs}:${file.ctimeMs}`;
    if (key !== revision) {
      cache.clear();
      revision = key;
    }
    let icon = cache.get(name);
    if (!icon) {
      icon = renderIcon(logo, size, name === "maskable-512.png").catch(() => {
        console.warn("Cannot render local brand logo, using default icon.");
        return fallback();
      });
      cache.set(name, icon);
    }
    return icon;
  };
}
