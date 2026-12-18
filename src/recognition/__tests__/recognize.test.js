import { createHash } from 'node:crypto';
import { newProfile, validateProfile } from '../providers';
import { parseDetections, recognizePhoto } from '../recognize';

const detections = [{ box_2d: [10, 20, 34, 45], label: 'pair_1' }];
const text = JSON.stringify(detections);
const credential = 'mock-credential';
const photo = 'mock-photo';
const profile = (provider, overrides = {}) => ({ ...newProfile(provider), credential, ...overrides });
const response = (data, status = 200) => ({ status, ok: status < 300, json: async () => data });

describe('recognition adapters', () => {
  it.each([
    ['openrouter', 'https://openrouter.ai/api/v1/chat/completions',
      { choices: [{ finish_reason: 'stop', message: { content: text } }] },
      { Authorization: 'Bearer mock-credential' },
      { model: 'google/gemini-3.1-flash-lite', provider: { allow_fallbacks: false }, messages: [{ role: 'user', content: [
        expect.objectContaining({ type: 'text' }),
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,mock-photo' } },
      ] }] }],
    ['openai', 'https://api.openai.com/v1/responses',
      { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] },
      { Authorization: 'Bearer mock-credential' },
      { model: 'gpt-5.4-mini', store: false, input: [{ role: 'user', content: [
        expect.objectContaining({ type: 'input_text' }),
        { type: 'input_image', image_url: 'data:image/jpeg;base64,mock-photo', detail: 'auto' },
      ] }] }],
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
      { candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'ignore' }, { text }] } }] },
      { 'x-goog-api-key': credential },
      { contents: [{ parts: [
        expect.objectContaining({ text: expect.any(String) }),
        { inlineData: { mimeType: 'image/jpeg', data: photo } },
      ] }] }],
    ['anthropic', 'https://api.anthropic.com/v1/messages',
      { stop_reason: 'end_turn', content: [{ type: 'text', text }] },
      { Authorization: 'Bearer mock-credential', 'anthropic-version': '2026-10-21' },
      { messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo } },
        expect.objectContaining({ type: 'text' }),
      ] }] }],
    ['proxy', 'https://worker.example/analyze', { detections },
      { Authorization: 'Bearer mock-credential' }, { imageBase64: photo, mimeType: 'image/jpeg' }],
  ])('sends one correctly shaped request for %s', async (id, url, data, headers, body) => {
    const fetcher = jest.fn().mockResolvedValue(response(data));
    await expect(recognizePhoto(profile(id, { endpoint: 'https://worker.example/analyze' }), photo,
      { fetcher })).resolves.toEqual(detections);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [target, init] = fetcher.mock.calls[0];
    expect(target).toBe(url);
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', headers: { ...headers, 'Content-Type': 'application/json' } });
    expect(JSON.parse(init.body)).toMatchObject(body);
    expect(target + init.body).not.toContain(credential);
  });

  it.each([
    ['google/gemini-3.1-flash-lite', 'e5c3e862d42305829707d3675f00674775f8574f032540924a8472a127f730a2'],
    ['google/gemma-4-26b-a4b-it', 'e5c3e862d42305829707d3675f00674775f8574f032540924a8472a127f730a2'],
    ['google/gemma-4-26b-a4b-it:free', '2004a1dd327a9a228421dad8c3f76cf47f4eb02880f4c86f4671a0a3ab6c31c5'],
    ['google/gemma-4-31b-it', '2004a1dd327a9a228421dad8c3f76cf47f4eb02880f4c86f4671a0a3ab6c31c5'],
  ])('uses the benchmarked prompt for OpenRouter model %s', async (model, expected) => {
    const fetcher = jest.fn().mockResolvedValue(response({
      choices: [{ finish_reason: 'stop', message: { content: text } }],
    }));
    await expect(recognizePhoto(profile('openrouter', { model }), photo, { fetcher })).resolves.toEqual(detections);

    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body.model).toBe(model);
    expect(createHash('sha256').update(body.messages[0].content[0].text).digest('hex')).toBe(expected);
  });

  it('distinguishes an empty success from malformed and truncated responses', async () => {
    const google = { fetcher: jest.fn().mockResolvedValue(response({ candidates: [{ finishReason: 'MAX_TOKENS' }] })) };
    await expect(recognizePhoto(profile('gemini'), photo, google)).rejects.toMatchObject({ code: 'incomplete' });
    const proxy = profile('proxy', { endpoint: 'https://worker.example/analyze' });
    await expect(recognizePhoto(proxy, photo, { fetcher: async () => response({}) })).rejects.toMatchObject({ code: 'format' });
    await expect(recognizePhoto(proxy, photo, { fetcher: async () => response({ detections: [] }) })).resolves.toEqual([]);
  });

  it.each([[401, 'auth'], [402, 'billing'], [404, 'route'], [429, 'rate']])('reports HTTP %s without provider text or retries', async (status, code) => {
    const fetcher = jest.fn().mockResolvedValue(response({ error: { message: credential } }, status));
    await expect(recognizePhoto(profile('openrouter'), photo, { fetcher })).rejects.toMatchObject({
      code, message: expect.not.stringContaining(credential),
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not send requests without a configured choice', async () => {
    const fetcher = jest.fn();
    await expect(recognizePhoto(null, photo, { fetcher })).rejects.toThrow('Choose a recognition provider');
    await expect(recognizePhoto(profile('emulator'), photo, { fetcher })).rejects.toThrow('Choose a recognition provider');
    await expect(recognizePhoto({ provider: 'local' }, photo, { fetcher })).rejects.toMatchObject({ code: 'setup' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('aborts a timed-out request and reports a sanitized error', async () => {
    const fetcher = (_, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error(credential)));
    });
    await expect(recognizePhoto(profile('openrouter'), photo, { fetcher, timeoutMs: 5 }))
      .rejects.toMatchObject({ code: 'timeout', message: expect.not.stringContaining(credential) });
  });
});

describe('response and configuration validation', () => {
  it('accepts fenced JSON and only swaps axes when configured', () => {
    expect(parseDetections('```json\n' + text + '\n```', true)).toEqual([
      { box_2d: [20, 10, 45, 34], label: 'pair_1' },
    ]);
  });
  it.each([undefined, '', '{}', '[{"box_2d":[20,0,10,40],"label":"single"}]'])('rejects invalid detections %s', (value) => {
    expect(() => parseDetections(value)).toThrow('valid detections');
  });
  it('retains a saved key only for the same provider or proxy endpoint', () => {
    const current = profile('proxy', { endpoint: 'https://worker.example/analyze' });
    expect(validateProfile({ ...current, credential: '' }, current).credential).toBe(credential);
    expect(() => validateProfile({ ...current, credential: '', endpoint: 'https://other.example/analyze' }, current)).toThrow('access token');
    expect(() => validateProfile({ ...newProfile('openai'), credential: '' }, current)).toThrow('API key');
    expect(() => validateProfile({ ...current, endpoint: 'http://worker.example/analyze' }, current)).toThrow('HTTPS');
  });
});
