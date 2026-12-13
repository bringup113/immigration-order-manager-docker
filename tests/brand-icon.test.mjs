import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { createBrandReader } from "../lib/brand-icon.ts";

test("brand icons switch between default and local artwork without a rebuild", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "migra-brand-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const readIcon = createBrandReader(root);
  const file = join(root, "brand", "logo.svg");
  const standard = await readFile("public/icons/migra-192.png");
  assert.equal(await readIcon("../.auth-secret"), null);
  assert.deepEqual(await readIcon("192.png"), standard);
  await mkdir(join(root, "brand"));
  await writeFile(file, '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="20"><rect width="36" height="20" fill="navy"/></svg>');
  for (const name of ["180.png", "192.png", "512.png", "maskable-512.png"]) {
    const png = await readIcon(name);
    const { format, width, height } = await sharp(png).metadata();
    assert.equal(format, "png");
    assert.equal(width, Number(name.match(/\d+/)[0]));
    assert.equal(height, width);
    assert.notDeepEqual(png, await readFile("public/icons/migra-" + name));
  }
  await writeFile(file, "invalid");
  assert.deepEqual(await readIcon("192.png"), standard);
  await rm(file);
  assert.deepEqual(await readIcon("192.png"), standard);
});
