export const OPENROUTER_DEFAULT_MODEL = 'google/gemini-3.1-flash-lite';

export const PROVIDERS = [
  { id: 'openrouter', label: 'OpenRouter', model: OPENROUTER_DEFAULT_MODEL },
  { id: 'openai', label: 'OpenAI', model: 'gpt-5.4-mini' },
  { id: 'gemini', label: 'Google Gemini', model: 'gemini-3.8-flash' },
  { id: 'anthropic', label: 'Anthropic', model: 'claude-sonnet-5-5' },
  { id: 'proxy', label: 'My HTTPS proxy' },
];

export const LOCAL_PROVIDER = { id: 'local', label: 'On-device ONNX (experimental)' };

export const providerInfo = (id) => id === LOCAL_PROVIDER.id ? LOCAL_PROVIDER : PROVIDERS.find((option) => option.id === id);
export const newProfile = (id) => ({
  provider: id,
  model: providerInfo(id)?.model || '',
  endpoint: '',
  credential: '',
  swapAxes: false,
});

export function validateProfile(draft, current) {
  const provider = providerInfo(draft?.provider);
  if (!provider) throw new Error('Choose a recognition provider.');
  const profile = newProfile(provider.id);
  if (provider.id === LOCAL_PROVIDER.id) return { provider: provider.id };
  if (provider.id === 'proxy') {
    try {
      const endpoint = draft.endpoint?.trim();
      if (!/^https:\/\/[^/?#]+/i.test(endpoint) || /[?#\\\s]/.test(endpoint)) throw new Error();
      const url = new URL(endpoint);
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash) {
        throw new Error();
      }
      profile.endpoint = url.href;
    } catch {
      throw new Error('Enter a full HTTPS endpoint without credentials, query parameters, or a fragment.');
    }
    if (profile.endpoint.length > 700) throw new Error('The endpoint URL is too long.');
  } else {
    profile.model = (draft.model || '').trim();
    if (!/^[\w.:-]+(?:\/[\w.:-]+)?$/.test(profile.model) || profile.model.length > 160) {
      throw new Error('Enter a valid vision model ID.');
    }
    profile.swapAxes = draft.swapAxes === true;
  }

  const sameDestination = current?.provider === profile.provider &&
    (profile.provider !== 'proxy' || current.endpoint === profile.endpoint);
  profile.credential = (draft.credential || '').trim() || (sameDestination ? current.credential : '');
  if (!/^[!-~]{1,512}$/.test(profile.credential)) {
    throw new Error(provider.id === 'proxy' ? 'Enter a proxy access token.' : 'Enter your provider API key.');
  }
  return profile;
}
