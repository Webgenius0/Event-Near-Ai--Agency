import sharp from 'sharp';
const [,, out, ...files] = process.argv;
const imgs = await Promise.all(files.map(async f => (await sharp(f).resize({ width: 1440 }).png().toBuffer({ resolveWithObject: true }))));
let y = 0; const comps = [];
for (const i of imgs) { const h = Math.min(i.info.height, 700); comps.push({ input: await sharp(i.data).extract({ left: 0, top: 0, width: 1440, height: h }).toBuffer(), left: 0, top: y }); y += h + 10; }
await sharp({ create: { width: 1440, height: y, channels: 3, background: '#000' } }).composite(comps).png().toFile(out);
