import { writeFile } from "node:fs/promises";

import { renderSiteOgImage } from "../src/lib/server/og-image";

/** サイト共通の OGP 画像を public/ogp.png に書き出す。デザインを変えたら実行する。 */
async function main() {
  const response = await renderSiteOgImage();

  await writeFile("public/ogp.png", Buffer.from(await response.arrayBuffer()));
}

void main();
