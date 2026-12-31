// Reads a .car file (gzip). Returns { name, length, height, wheelRadius, parts }.
// Units are metres. The car faces +x, up is +y, the side you look at is +z, the ground is y = 0.
// parts: "body", "front", "rear". A wheel part is centred on its own axle and is the near (+z) wheel;
// part.at is where the axle sits. The far wheel is the same part at (x, y, -z), turned half round the y axis.
// part.vertices: Int16Array, 6 values a point: x, y, z, material, normal a, normal b
//   position = xyz / 32767 * part.scale
//   normal   = octahedral, a and b / 32767
//   material = 0 paint, 1 glass and gloss black, 2 matt black and rubber, 3 bright metal, 4 red lamp, 5 clear lamp
// part.indices: Uint32Array
export async function readCar(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const data = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return unpackCar(data);
}

export function unpackCar(data) {
  const size = new DataView(data).getUint32(0, true);
  const { parts, scale, ...car } = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)));
  let v = 4 + size;
  let i = v + parts.reduce((sum, p) => sum + p.points * 12, 0);
  car.parts = parts.map((p) => {
    const part = {
      name: p.name, at: p.at, scale,
      vertices: new Int16Array(data, v, p.points * 6),
      indices: new Uint32Array(data, i, p.triangles * 3),
    };
    v += p.points * 12;
    i += p.triangles * 12;
    return part;
  });
  return car;
}
