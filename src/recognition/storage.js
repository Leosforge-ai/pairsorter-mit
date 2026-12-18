import * as SecureStore from 'expo-secure-store';
import { Directory, File, Paths } from 'expo-file-system';
import { validateProfile } from './providers';
import { parseDetections } from './recognize';

const PROFILE_KEY = 'pairsorter.recognition.v1';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function readProfile() {
  if (!await SecureStore.isAvailableAsync()) return null;
  const raw = await SecureStore.getItemAsync(PROFILE_KEY, options);
  if (!raw) return null;
  const profile = JSON.parse(raw);
  if (profile.provider === 'local') {
    const online = profile.online && profile.online.provider !== 'local' ? validateProfile(profile.online) : null;
    return { ...validateProfile(profile), online };
  }
  return validateProfile(profile);
}

export async function writeProfile(profile) {
  if (!await SecureStore.isAvailableAsync()) throw new Error('Secure storage is unavailable.');
  if (profile) {
    await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(profile), options);
  } else {
    await SecureStore.deleteItemAsync(PROFILE_KEY, options);
  }
}

const correctionsDirectory = () => new Directory(Paths.document, 'corrections-v1');

export function saveCorrection(objects) {
  const directory = correctionsDirectory();
  directory.create({ intermediates: true, idempotent: true });
  const correctedObjects = parseDetections(objects);
  const createdAt = new Date().toISOString();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const temporary = new File(directory, `${id}.tmp`);
  temporary.create();
  temporary.write(JSON.stringify({ createdAt, correctedObjects }));
  temporary.move(new File(directory, `${id}.json`));
}

export function listCorrections() {
  const directory = correctionsDirectory();
  if (!directory.exists) return [];
  return directory.list()
    .filter((entry) => entry instanceof File && entry.name.endsWith('.json'))
    .sort((a, b) => b.name.localeCompare(a.name))
    .map((file) => {
      const row = JSON.parse(file.textSync());
      return { id: file.name, createdAt: row.createdAt, objects: parseDetections(row.correctedObjects) };
    });
}

export function clearCorrections() {
  const directory = correctionsDirectory();
  if (directory.exists) directory.delete();
}
