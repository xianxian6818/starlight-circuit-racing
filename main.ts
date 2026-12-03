// main.ts — 星驰赛道的提交入口（Node 22，仅标准库）。
// 把 game/ 与 screenshots/ 复制到 /output（本地用 MAKEFUN_OUTPUT_DIR 代替），
// 再用 kit 原样提供的 vendor/makefun-game.ts 生成 dossier.json。
// 两次运行必须写出完全相同的字节：这里只做确定性复制与生成，没有时间戳与随机数。

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// 与门禁一致的上限：dossier 正文至多 160 KiB，截图至多 4 张、每张至多 256 KiB，
// game/ 至多 993 个文件目录、共 48 MiB，路径至多 1000 字节。
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
