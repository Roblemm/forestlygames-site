import { readdir, readFile, mkdir, stat } from "node:fs/promises";
import { resolve, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

// Run in a separate checkout: originals remain in SOURCE_ROOT/public.
// Requires ffmpeg and ffprobe on PATH. Existing outputs are never overwritten.
const root = fileURLToPath(new URL("../", import.meta.url));
const sourceRoot = process.argv[2];
if (!sourceRoot || resolve(sourceRoot) === resolve(root)) {
  throw new Error("Usage: node scripts/prepare-site-videos.mjs PATH_TO_ORIGINAL_CHECKOUT");
}
const videos = new Set();
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) await scan(path);
    else if (/\.[tj]sx?$/.test(path)) {
      for (const match of (await readFile(path, "utf8")).matchAll(/["'](\/(?:games|media)\/[^"']+\.mp4)["']/g)) videos.add(match[1]);
    }
  }
}
function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`${command} failed: ${result.error?.message ?? result.stderr}`);
  return result.stdout;
}
await scan(resolve(root, "src"));
let originalBytes = 0, outputBytes = 0;
for (const path of [...videos].sort()) {
  const source = resolve(sourceRoot, `public${path}`);
  const target = resolve(root, `public${path}`);
  if (!source.startsWith(resolve(sourceRoot, "public") + sep) || !target.startsWith(resolve(root, "public") + sep)) throw new Error("Unsafe media path");
  await mkdir(dirname(target), { recursive: true });
  const before = JSON.parse(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", source]));
  console.log(`Encoding ${path}`);
  run("ffmpeg", ["-nostdin", "-n", "-v", "error", "-i", source, "-map", "0:v:0", "-map", "0:a:0?", "-vf", "scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-pix_fmt", "yuv420p", "-threads", "2", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", target]);
  const after = JSON.parse(run("ffprobe", ["-v", "error", "-show_entries", "format=duration,size", "-of", "json", target]));
  if (Math.abs(Number(before.format.duration) - Number(after.format.duration)) > 0.25) throw new Error(`Duration mismatch: ${path}`);
  if (Number(after.format.size) > 50 * 1024 * 1024) throw new Error(`Review oversized output: ${path}`);
  originalBytes += (await stat(source)).size;
  outputBytes += Number(after.format.size);
  console.log(`OK ${(Number(after.format.size) / 1024 ** 2).toFixed(2)} MiB, ${after.format.duration}s`);
}
console.log(`${videos.size} videos: ${(originalBytes / 1024 ** 2).toFixed(1)} -> ${(outputBytes / 1024 ** 2).toFixed(1)} MiB`);
