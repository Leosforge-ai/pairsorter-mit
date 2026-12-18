/** @jest-environment node */

import worker from '../../../examples/cloudflare-worker';

const env = { PAIRSORTER_TOKEN: 'fixture-token', OPENROUTER_API_KEY: 'fixture-key' };
const fixture = { imageBase64: '/9j/', mimeType: 'image/jpeg' };
const detections = [{ box_2d: [10, 20, 30, 40], label: 'single' }];
const request = (body, token = env.PAIRSORTER_TOKEN) => new Request('https://worker.example/analyze', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
});

const fetcher = jest.fn();
const originalFetch = global.fetch;

beforeEach(() => {
  global.fetch = fetcher;
  fetcher.mockReset();
});

afterEach(() => {
  global.fetch = originalFetch;
});

it('authorizes a proxy call and uses only the worker key for its single upstream request', async () => {
  fetcher.mockResolvedValue(Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(detections) } }],
  }));
  const result = await worker.fetch(request(fixture), env);
  expect(result.status).toBe(200);
  expect(result.headers.get('Cache-Control')).toBe('no-store');
  await expect(result.json()).resolves.toEqual({ detections });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
  expect(init.headers.Authorization).toBe('Bearer fixture-key');
  expect(JSON.parse(init.body)).toMatchObject({
    model: 'google/gemini-3.1-flash-lite',
    provider: { allow_fallbacks: false },
  });
});

it('rejects unauthorized and malformed requests before calling OpenRouter', async () => {
  expect((await worker.fetch(request(fixture, 'invalid-token'), env)).status).toBe(401);
  expect((await worker.fetch(request({ ...fixture, mimeType: 'image/png' }), env)).status).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
});

it('uses a manual redirect and rejects an upstream 3xx without reading its body', async () => {
  const bodyRead = jest.fn();
  fetcher.mockResolvedValue({ status: 302, ok: false, json: bodyRead });
  const result = await worker.fetch(request(fixture), env);
  expect(result.status).toBe(502);
  await expect(result.json()).resolves.toEqual({ error: 'Recognition request failed.' });
  expect(fetcher.mock.calls[0][1].redirect).toBe('manual');
  expect(bodyRead).not.toHaveBeenCalled();
});

it('honors an OPENROUTER_MODEL override', async () => {
  fetcher.mockResolvedValue(Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(detections) } }],
  }));
  await worker.fetch(request(fixture), { ...env, OPENROUTER_MODEL: 'google/gemini-3.1-flash' });
  expect(JSON.parse(fetcher.mock.calls[0][1].body).model).toBe('google/gemini-3.1-flash');
});
