// Fetches and unpacks the avatar and the pictures of the skins, away from the page.
import { readAvatar } from './avatar-file.js';

const picture = async (url, how) => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} ${url}`);
  return createImageBitmap(await answer.blob(), { premultiplyAlpha: how, colorSpaceConversion: 'none' });
};
onmessage = async ({ data: { id, avatar, skin } }) => {
  try {
    if (avatar) {
      const a = await readAvatar(avatar);
      postMessage({ id, got: a }, [a.points.buffer, a.triangles.buffer, ...a.pictures]);
    } else {
      const got = await Promise.all([picture(`${skin}.webp`, 'premultiply'), picture(`${skin}-relief.webp`, 'none')]);
      postMessage({ id, got }, got);
    }
  } catch (e) { postMessage({ id, error: String(e) }); }
};
