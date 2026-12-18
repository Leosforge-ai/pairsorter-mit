import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { THEME } from '../constants/Config';
import { LOCAL_PROVIDER, newProfile, PROVIDERS, validateProfile } from '../recognition/providers';

export function RecognitionSettings({ profile, localAvailable, onSave, onClose }) {
  const online = profile?.provider === 'local' ? profile.online : profile;
  const [draft, setDraft] = useState(() => {
    const initial = profile?.provider === 'local' && !localAvailable ? online : profile;
    return initial ? { ...initial, credential: '' } : newProfile('');
  });
  const isLocal = draft.provider === LOCAL_PROVIDER.id;
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savePending = useRef(false);
  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }));

  async function save(clear = false) {
    if (savePending.current) return;
    setError('');
    let next;
    try {
      next = clear ? null : validateProfile(draft, online);
      if (next?.provider === LOCAL_PROVIDER.id) next = { ...next, online };
    } catch (validationError) {
      setError(validationError.message);
      return;
    }
    savePending.current = true;
    setSaving(true);
    try {
      await onSave(next);
    } catch {
      setError('Could not update device secure storage.');
      savePending.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal animationType="slide" onRequestClose={() => !saving && onClose()}>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Recognition setup</Text>
          <Text style={styles.body}>Choose a provider for recognition.</Text>
          {(localAvailable ? [...PROVIDERS, LOCAL_PROVIDER] : PROVIDERS).map(({ id, label }) => (
            <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: draft.provider === id }}
              disabled={saving} onPress={() => { setError(''); setDraft(id === online?.provider
                ? { ...online, credential: '' } : newProfile(id)); }}
              style={[styles.choice, draft.provider === id && styles.selected]}>
              <Text style={styles.body}>{label}</Text>
            </Pressable>
          ))}
          {draft.provider === 'openrouter' && (
            <Text style={styles.body}>OpenRouter defaults to Gemini 3.1 Flash-Lite. Requests may incur charges.</Text>
          )}
          {isLocal && (
            <Text style={styles.body}>Compare selected single-sock crops on this device. No uploads or API key. Choose an online provider for full photos.</Text>
          )}
          {draft.provider === 'proxy' && (
            <>
              <Text style={styles.body}>Recognition endpoint</Text>
              <TextInput accessibilityLabel="Recognition endpoint" style={styles.input} value={draft.endpoint}
                editable={!saving} onChangeText={(text) => update('endpoint', text)}
                keyboardType="url" autoCapitalize="none" autoCorrect={false}
                placeholder="https://your-worker.example/analyze" placeholderTextColor="#a1a1aa" />
            </>
          )}
          {draft.provider && !isLocal && draft.provider !== 'proxy' && (
            <>
              <Text style={styles.body}>Vision model</Text>
              <TextInput accessibilityLabel="Vision model" style={styles.input} value={draft.model}
                editable={!saving} onChangeText={(text) => update('model', text)}
                autoCapitalize="none" autoCorrect={false} />
              <View style={styles.switchRow}>
                <Text style={styles.body}>Model returns X/Y boxes</Text>
                <Switch accessibilityLabel="Model returns X/Y boxes" value={draft.swapAxes}
                  disabled={saving} onValueChange={(value) => update('swapAxes', value)} />
              </View>
            </>
          )}
          {!!draft.provider && !isLocal && (
            <>
              <Text style={styles.body}>{draft.provider === 'proxy' ? 'Proxy access token' : 'Your API key'}</Text>
              <TextInput accessibilityLabel={draft.provider === 'proxy' ? 'Proxy access token' : 'Your API key'}
                style={styles.input} value={draft.credential} editable={!saving}
                onChangeText={(text) => update('credential', text)} secureTextEntry
                autoCapitalize="none" autoCorrect={false} autoComplete="off"
                placeholder={draft.provider === online?.provider &&
                  (draft.provider !== 'proxy' || draft.endpoint.trim() === online.endpoint)
                  ? 'Leave blank to keep saved credential' : 'Enter your credential'}
                placeholderTextColor="#a1a1aa" />
              <Text style={styles.body}>Your credential stays in device secure storage and authorizes requests to this destination.</Text>
            </>
          )}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {!!draft.provider && (
            <Pressable accessibilityRole="button" disabled={saving} onPress={() => save()} style={styles.primary}>
              <Text style={styles.primaryText}>{saving ? 'Saving…' : 'Save recognition'}</Text>
            </Pressable>
          )}
          {!!profile && (
            <Pressable accessibilityRole="button" disabled={saving} onPress={() => save(true)} style={styles.choice}>
              <Text style={styles.body}>Remove saved recognition and credential</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" disabled={saving} onPress={onClose} style={styles.choice}>
            <Text style={styles.body}>{profile ? 'Cancel' : 'Continue without recognition'}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: THEME.BACKGROUND },
  content: { padding: 20, gap: 12 },
  title: { color: THEME.TEXT_LIGHT, fontSize: 24, fontWeight: '700' },
  body: { color: THEME.TEXT_LIGHT, fontSize: 15 },
  choice: { borderWidth: 1, borderColor: '#555', borderRadius: 12, padding: 12 },
  selected: { borderColor: THEME.PRIMARY, backgroundColor: '#123536' },
  input: { borderWidth: 1, borderColor: '#777', borderRadius: 12, color: THEME.TEXT_LIGHT, padding: 12 },
  primary: { backgroundColor: THEME.PRIMARY, borderRadius: 12, padding: 14 },
  primaryText: { color: '#062b2e', fontWeight: '700' },
  error: { color: THEME.ERROR },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
