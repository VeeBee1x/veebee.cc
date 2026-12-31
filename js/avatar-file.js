// Reads an .avatar file, made by tools/avatar.mjs from my Roblox avatar. Runs in the worker below or on its own.
//
// The file is packed with gzip. Inside: the length of the description (uint32), the description (JSON), then for every
// point 8 numbers (int16): x, y, z (/ 32767 * scale), which picture, where it faces (two numbers, octahedral), and
// u, v (/ 32767 * uvScale); then the triangles, 3 x uint16 each; then the pictures, square, below each other in one webp.
export async function readAvatar(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} ${url}`);
  const bytes = await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const length = new DataView(bytes).getUint32(0, true), about = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, length)));
  const from = 4 + length, corners = from + about.points * 16, picture = corners + about.triangles * 6;
  const strip = new Blob([bytes.slice(picture, picture + about.picture)], { type: 'image/webp' });
  const pictures = await Promise.all(Array.from({ length: about.layers }, (_, i) => createImageBitmap(strip, 0, i * about.layer, about.layer, about.layer, { colorSpaceConversion: 'none' })));
  return { points: new Int16Array(bytes.slice(from, corners)), triangles: new Uint16Array(bytes.slice(corners, picture)), pictures, size: about.layer, scale: about.scale, uvScale: about.uvScale, height: about.height };
}
