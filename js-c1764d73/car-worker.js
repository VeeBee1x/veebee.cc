// Fetches and unpacks one car at a time, away from the page: it takes up to 10 ms.
import { readCar } from './car-file.js';

onmessage = async ({ data: { id, url } }) => {
  try {
    const car = await readCar(url), parts = car.parts;
    postMessage({ id, car }, [...new Set(parts.flatMap((p) => [p.vertices.buffer, p.indices.buffer]))]);
  } catch (e) {
    postMessage({ id, error: String(e) });
  }
};
