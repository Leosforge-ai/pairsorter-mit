import { OPENROUTER_DEFAULT_MODEL } from '../../src/recognition/providers';
import { recognizePhoto } from '../../src/recognition/recognize';

const MAX_REQUEST_BYTES = 2 * 1024 * 1024;
const failure = (status) => Response.json({ error: 'Recognition request failed.' }, { status });

async function authorized(request, token) {
  const input = request.headers.get('authorization') || '';
  if (!token || !input.startsWith('Bearer ') || input.length > 1024) return false;
  const encoder = new TextEncoder();
  const hash = async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  const [expected, received] = await Promise.all([hash(token), hash(input.slice(7))]);
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= expected[index] ^ received[index];
  return difference === 0;
}

async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error();
  const decoder = new TextDecoder();
  let bytes = 0;
  let json = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(json + decoder.decode());
    bytes += value.byteLength;
    if (bytes > MAX_REQUEST_BYTES) {
      await reader.cancel();
      throw new RangeError();
    }
    json += decoder.decode(value, { stream: true });
  }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/analyze') return failure(404);
    if (request.method !== 'POST') return failure(405);
    if (!env.PAIRSORTER_TOKEN || !env.OPENROUTER_API_KEY) return failure(503);
    if (!await authorized(request, env.PAIRSORTER_TOKEN)) return failure(401);
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return failure(415);
    if (Number(request.headers.get('content-length')) > MAX_REQUEST_BYTES) return failure(413);

    let image;
    try {
      image = await readJson(request);
    } catch (error) {
      return failure(error instanceof RangeError ? 413 : 400);
    }
    if (image?.mimeType !== 'image/jpeg' || typeof image.imageBase64 !== 'string' ||
      image.imageBase64.length % 4 !== 0 || !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(image.imageBase64)) {
      return failure(400);
    }

    try {
      const detections = await recognizePhoto({
        provider: 'openrouter',
        model: env.OPENROUTER_MODEL || OPENROUTER_DEFAULT_MODEL,
        credential: env.OPENROUTER_API_KEY,
      }, image.imageBase64, { fetcher: fetch, timeoutMs: 55000, redirect: 'manual' });
      return Response.json({ detections }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      const statuses = { rate: 429, billing: 402, timeout: 504 };
      return failure(statuses[error.code] || 502);
    }
  },
};
