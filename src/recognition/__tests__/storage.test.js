import * as SecureStore from 'expo-secure-store';
import { newProfile } from '../providers';
import { clearCorrections, listCorrections, readProfile, saveCorrection, writeProfile } from '../storage';

jest.mock('expo-secure-store', () => {
  let item;
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
    isAvailableAsync: jest.fn(async () => true),
    getItemAsync: jest.fn(async () => item),
    setItemAsync: jest.fn(async (_, value) => { item = value; }),
    deleteItemAsync: jest.fn(async () => { item = null; }),
  };
});

jest.mock('expo-file-system', () => {
  const files = new Map();
  let exists = false;

  class Directory {
    get exists() { return exists; }
    create() { exists = true; }
    list() { return [...files.keys()].map((name) => new File(this, name)); }
    delete() { exists = false; files.clear(); }
  }

  class File {
    constructor(directory, name) { this.name = name; }
    create() { files.set(this.name, ''); }
    write(text) { files.set(this.name, text); }
    move(destination) {
      files.set(destination.name, files.get(this.name));
      files.delete(this.name);
    }
    textSync() { return files.get(this.name); }
  }

  return { Directory, File, Paths: { document: 'private-documents' } };
});

it('reloads and removes the active profile using device-only SecureStore', async () => {
  const profile = { ...newProfile('openrouter'), credential: 'fixture-key' };
  await writeProfile(profile);
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
    'pairsorter.recognition.v1', JSON.stringify(profile), { keychainAccessible: 'device-only' },
  );
  await expect(readProfile()).resolves.toEqual(profile);
  await writeProfile(null);
  await expect(readProfile()).resolves.toBeNull();
});

it('restores a credential-free local provider and retains a configured online profile for switching', async () => {
  const online = { ...newProfile('openrouter'), credential: 'fixture-key' };
  const local = { provider: 'local', online };
  await writeProfile(local);
  await expect(readProfile()).resolves.toEqual(local);
  await writeProfile(online);
  await expect(readProfile()).resolves.toEqual(online);
  await writeProfile({ provider: 'local', online: null });
  await expect(readProfile()).resolves.toEqual({ provider: 'local', online: null });
  await writeProfile(null);
});

it('fails to save when SecureStore is unavailable', async () => {
  SecureStore.isAvailableAsync.mockResolvedValueOnce(false);
  await expect(writeProfile({ ...newProfile('openrouter'), credential: 'fixture-key' }))
    .rejects.toThrow('Secure storage is unavailable');
});

it('persists only validated boxes, labels and a timestamp and can delete history', () => {
  const box = { box_2d: [10, 20, 30, 40], label: 'single' };
  expect(listCorrections()).toEqual([]);
  saveCorrection([{ ...box, imageUri: 'file:///photo.jpg', imageBase64: 'fixture' }]);
  expect(listCorrections()).toEqual([{
    id: expect.stringMatching(/\.json$/),
    createdAt: expect.any(String),
    objects: [box],
  }]);
  clearCorrections();
  expect(listCorrections()).toEqual([]);
});
