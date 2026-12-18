import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Modal, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { fetch } from 'expo/fetch';
import * as Haptics from 'expo-haptics';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useImagePicker } from './src/hooks/useImagePicker';
import { LocalCropReview } from './src/components/LocalCropReview';
import { DetectionReview, DetectionThumbnail, PairFallback } from './src/components/DetectionReview';
import { fitPhoto } from './src/components/photoGeometry';
import { fallbackPairs, identifyDetections, placeTags } from './src/components/tagPlacement';
import { OverlayCanvas } from './src/components/OverlayCanvas';
import { RecognitionSettings } from './src/components/RecognitionSettings';
import { THEME } from './src/constants/Config';
import { localNative } from './src/recognition/localNative';
import { classifyLocalCrops } from './src/recognition/localRule';
import { providerInfo } from './src/recognition/providers';
import { RecognitionError, recognizePhoto } from './src/recognition/recognize';
import { clearCorrections, listCorrections, readProfile, saveCorrection, writeProfile } from './src/recognition/storage';

export default function App() {
  const [crops, setCrops] = useState([]);
  const [cropLabels, setCropLabels] = useState([]);
  const [objects, setObjects] = useState([]);
  const [activeIndex, setActiveIndex] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pairNumber, setPairNumber] = useState('');
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState(false);
  const [history, setHistory] = useState(null);
  const [isBusy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [viewerSize, setViewerSize] = useState({ width: 0, height: 0 });
  const locked = useRef(false);
  const { image, pickImage } = useImagePicker();
  const localAvailable = localNative?.available === true;
  const isLocal = profile?.provider === 'local';
  const destination = providerInfo(profile?.provider)?.label;
  const { frame, layout, fallback } = useMemo(() => {
    let frame = fitPhoto(image, viewerSize);
    if (!frame) return {};
    let layout = placeTags(objects, frame.width, frame.height);
    let fallback = fallbackPairs(objects, layout);
    if (fallback.length) {
      const reduced = fitPhoto(image, { ...viewerSize, height: viewerSize.height - 76 });
      if (reduced) {
        frame = reduced;
        layout = placeTags(objects, frame.width, frame.height);
        fallback = fallbackPairs(objects, layout);
      }
    }
    return { frame, layout, fallback };
  }, [image, objects, viewerSize]);
  const activeDetection = objects.find(({ id }) => id === activeId);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const saved = await readProfile();
        if (!mounted) return;
        setProfile(saved);
        setSettings(!saved || (saved.provider === 'local' && !localAvailable));
      } catch {
        if (!mounted) return;
        setSettings(true);
        setNotice({ error: true, text: 'Could not load saved recognition. Check setup before analyzing.' });
      } finally {
        if (mounted) setReady(true);
      }
    }
    load();
    return () => { mounted = false; };
  }, [localAvailable]);

  async function withBusy(work) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  function handleCapture(useCamera) {
    return withBusy(async () => {
      try {
        const selected = await pickImage(useCamera);
        if (selected) {
          setObjects([]);
          setActiveId(null);
          setNotice(null);
        }
      } catch {
        setNotice({ error: true, text: 'Could not open or prepare the photo.' });
      }
    });
  }

  function analyze() {
    if (!profile || isLocal || !image?.base64) return;
    return withBusy(async () => {
      setNotice(null);
      setObjects([]);
      setActiveId(null);
      try {
        const result = await recognizePhoto(profile, image.base64, { fetcher: fetch });
        setObjects(identifyDetections(result));
        if (!result.length) setNotice({ text: 'No target items detected in this photo.' });
      } catch (error) {
        setNotice({ error: true, text: error instanceof RecognitionError
          ? error.message : 'Recognition setup is invalid. Check your settings.' });
      }
    });
  }

  function chooseCrops() {
    return withBusy(async () => {
      try {
        const selected = await localNative.pickCrops();
        if (!selected) return;
        setCrops(selected);
        setCropLabels([]);
        setNotice(selected.length < 2 ? { text: 'Select at least two crops together.' } : null);
      } catch {
        setNotice({ error: true, text: 'Could not open crops. Select 2–24 local images together.' });
      }
    });
  }

  function compareCrops() {
    return withBusy(async () => {
      setNotice(null);
      setCropLabels([]);
      try {
        const scores = await localNative.scoreCrops(crops);
        setCropLabels(classifyLocalCrops(scores));
        const possibleOnly = crops.length < 3 || !scores.allMasked;
        setNotice({ text: possibleOnly
          ? 'Review possible pairs and unmatched crops. Confirmed candidates require at least three transparent cutouts.'
          : 'Tap a crop to review or correct its suggested label.' });
      } catch (error) {
        setNotice({ error: true, text: error.message || 'Could not compare the selected crops.' });
      }
    });
  }

  async function saveProfile(next) {
    await writeProfile(next);
    setProfile(next);
    setSettings(false);
    setNotice(null);
  }

  function showHistory() {
    try {
      setHistory(listCorrections());
    } catch {
      Alert.alert('Cannot open history', 'Saved corrections could not be read on this device.');
    }
  }

  function eraseHistory() {
    Alert.alert('Clear correction history?', 'This deletes the corrections saved on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        try {
          clearCorrections();
          setHistory([]);
        } catch {
          Alert.alert('Cannot clear history', 'The corrections could not be deleted.');
        }
      } },
    ]);
  }

  function showDetection(id) {
    setActiveId(id);
    setReviewing(false);
  }

  function selectDetection(id) {
    const item = objects.find((object) => object.id === id);
    if (locked.current || !item) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    showDetection(id);
    setPairNumber(item.label.split('_')[1] || String(item.number));
    setEditing(true);
  }

  function selectCrop(index) {
    if (locked.current || !cropLabels[index]) return;
    setActiveIndex(index);
    setPairNumber(cropLabels[index].split('_')[1] || String(index + 1));
    setEditing(true);
  }

  function applyLabel(type) {
    const label = type === 'single' ? 'single' : `${type}_${pairNumber}`;
    if (isLocal) {
      setCropLabels((labels) => labels.map((value, index) => index === activeIndex ? label : value));
    } else {
      setObjects((items) => items.map((item) => item.id === activeId ? { ...item, label } : item));
    }
    setEditing(false);
  }

  function confirmAndSaveFeedback() {
    if (!image || !objects.length) return;
    Alert.alert('Save corrections?', 'Keep the boxes and labels on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save', onPress: () => {
        try {
          saveCorrection(objects);
          setNotice({ text: 'Corrections saved on this device.' });
        } catch {
          setNotice({ error: true, text: 'Could not save corrections on this device.' });
        }
      } },
    ]);
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <View style={styles.container}>
          <Text style={styles.title}>🧦 Pair Sorter</Text>
          <View style={styles.toolbar}>
            <TouchableOpacity disabled={isBusy || !ready} onPress={() => setSettings(true)}>
              <Text style={styles.link}>Recognition settings</Text>
            </TouchableOpacity>
            <TouchableOpacity disabled={isBusy || !ready} onPress={showHistory}>
              <Text style={styles.link}>Local history</Text>
            </TouchableOpacity>
          </View>

          {isLocal ? (
            <>
              <Text style={styles.hint}>
                {localAvailable
                  ? 'Select 2–24 upright, tight crops with one sock per image. Comparison stays on this device. No uploads or API key.'
                  : 'On-device matching requires a build with the matching module.'}
              </Text>
              {localAvailable && (
                <Text style={styles.hint}>
                  Use transparent cutouts for confirmed candidates. Opaque crops retain their backgrounds and can yield possible pairs only.
                </Text>
              )}
              <LocalCropReview crops={crops} labels={cropLabels} onReview={selectCrop} />
            </>
          ) : <View style={styles.viewer} onLayout={({ nativeEvent }) => setViewerSize(nativeEvent.layout)}>
            {image ? frame && (
              <View style={[styles.imgBox, { left: frame.x, top: frame.y, width: frame.width, height: frame.height }]}>
                <Image source={{ uri: image.uri }} style={styles.image} />
                <OverlayCanvas
                  objects={objects}
                  frame={frame}
                  layout={layout}
                  onToggle={selectDetection}
                  onFocus={setActiveId}
                  activeId={activeId}
                />
              </View>
            ) : <Text style={styles.hint}>Take a photo to start</Text>}
            {!!fallback?.length && (
              <PairFallback groups={fallback} image={image} activeId={activeId} onSelect={setActiveId} />
            )}
          </View>}

          {isBusy && <ActivityIndicator size="large" color={THEME.PRIMARY} style={{ margin: 10 }} />}
          {notice && !isBusy && (
            <Text accessibilityRole={notice.error ? 'alert' : 'text'}
              style={notice.error ? styles.errText : styles.hint}>{notice.text}</Text>
          )}
          {!isLocal && image && !isBusy && (
            <>
              {profile && (
                <Text style={styles.hint}>
                  {profile.provider === 'proxy' ? `${new URL(profile.endpoint).host} · ` : ''}
                  Sends the photo online. Provider charges may apply.
                </Text>
              )}
              <TouchableOpacity style={styles.feedbackBtn} onPress={profile ? analyze : () => setSettings(true)}>
                <Text style={styles.feedbackText}>{profile ? `Analyze with ${destination}` : 'Set up recognition'}</Text>
              </TouchableOpacity>
            </>
          )}

          {!isLocal && objects.length > 0 && !isBusy && (
            <View style={[styles.toolbar, styles.wrapRow]}>
              <TouchableOpacity accessibilityRole="button" style={styles.linkButton} onPress={() => setReviewing(true)}>
                <Text style={styles.link}>Review detections ({objects.length})</Text>
              </TouchableOpacity>
              {activeDetection && (
                <TouchableOpacity accessibilityRole="button" style={styles.linkButton}
                  onPress={() => selectDetection(activeDetection.id)}>
                  <Text style={styles.link}>Edit item {activeDetection.number}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity accessibilityRole="button" style={styles.linkButton} onPress={confirmAndSaveFeedback}>
                <Text style={styles.link}>Save corrections</Text>
              </TouchableOpacity>
            </View>
          )}

          {isLocal ? localAvailable && (
            <View style={styles.row}>
              <TouchableOpacity style={styles.btn} disabled={isBusy} onPress={chooseCrops}>
                <Text style={styles.btnT}>{crops.length ? 'Replace crops' : 'Choose crops'}</Text>
              </TouchableOpacity>
              {crops.length >= 2 && (
                <TouchableOpacity style={styles.btn} disabled={isBusy} onPress={compareCrops}>
                  <Text style={styles.btnT}>Compare locally</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : <View style={styles.row}>
            <TouchableOpacity
              style={[styles.btn, isBusy && styles.disabledBtn]}
              disabled={isBusy || !ready}
              onPress={() => handleCapture(true)}>
              <Text style={styles.btnT}>Camera</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.btn, styles.alt, isBusy && styles.disabledBtn]}
              disabled={isBusy || !ready}
              onPress={() => handleCapture(false)}>
              <Text style={styles.btnT}>Library</Text>
            </TouchableOpacity>
          </View>}
        </View>
      </SafeAreaView>
      {settings && (
        <RecognitionSettings profile={profile} localAvailable={localAvailable}
          onSave={saveProfile} onClose={() => setSettings(false)} />
      )}
      {reviewing && image && (
        <DetectionReview objects={objects} image={image} activeId={activeId}
          onSelect={showDetection} onClose={() => setReviewing(false)} />
      )}
      {editing && (
        <Modal animationType="slide" onRequestClose={() => setEditing(false)}>
          <SafeAreaView style={styles.safe}>
            <ScrollView contentContainerStyle={styles.history} keyboardShouldPersistTaps="handled">
              <Text style={styles.title}>{isLocal ? `Review crop ${activeIndex + 1}` : `Review item ${activeDetection?.number}`}</Text>
              {isLocal && <Image source={{ uri: crops[activeIndex] }} resizeMode="contain" style={styles.reviewImage} />}
              {!isLocal && activeDetection && <DetectionThumbnail item={activeDetection} image={image} size={120} />}
              <Text style={styles.btnT}>Pair number</Text>
              <TextInput accessibilityLabel="Pair number" keyboardType="number-pad" maxLength={4}
                style={styles.labelInput} value={pairNumber} onChangeText={setPairNumber} />
              <Text style={styles.hint}>Use the same number on both matching items.</Text>
              <View style={[styles.row, isLocal && styles.wrapRow]}>
                {['pair', 'possible', 'single'].map((type) => (
                  <TouchableOpacity key={type} onPress={() => applyLabel(type)}
                    disabled={type !== 'single' && !/^[1-9]\d{0,3}$/.test(pairNumber)}
                    style={styles.feedbackBtn}>
                    <Text style={styles.feedbackText}>{({ pair: isLocal ? 'Confirmed' : 'Pair', possible: 'Possible', single: isLocal ? 'Unmatched' : 'Single' })[type]}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity onPress={() => setEditing(false)}>
                <Text style={styles.link}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
      {history && (
        <Modal animationType="slide" onRequestClose={() => setHistory(null)}>
          <SafeAreaView style={styles.safe}>
            <ScrollView contentContainerStyle={styles.history}>
              <Text style={styles.title}>Local corrections</Text>
              {!history.length && <Text style={styles.hint}>No saved corrections.</Text>}
              {history.map((entry) => (
                <View key={entry.id} style={styles.historyItem}>
                  <Text style={styles.btnT}>{new Date(entry.createdAt).toLocaleString()}</Text>
                  <Text style={styles.hint}>{entry.objects.map((object) => object.label).join(', ')}</Text>
                </View>
              ))}
              {history.length > 0 && (
                <TouchableOpacity onPress={eraseHistory} style={styles.feedbackBtn}>
                  <Text style={styles.feedbackText}>Clear history</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => setHistory(null)} style={styles.feedbackBtn}>
                <Text style={styles.feedbackText}>Close history</Text>
              </TouchableOpacity>
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: THEME.BACKGROUND },
  container: { flex: 1, alignItems: 'center', padding: 10 },
  title: { fontSize: 24, fontWeight: 'bold', color: THEME.TEXT_LIGHT, marginVertical: 10 },
  viewer: { flex: 1, width: '100%', justifyContent: 'center', alignItems: 'center' },
  imgBox: { position: 'absolute', overflow: 'hidden' },
  linkButton: { minHeight: 44, justifyContent: 'center' },
  image: { width: '100%', height: '100%', resizeMode: 'contain' },
  hint: { color: '#a1a1aa', textAlign: 'center' },
  toolbar: { flexDirection: 'row', gap: 22, paddingVertical: 8 },
  link: { color: THEME.PRIMARY, paddingVertical: 4 },
  history: { padding: 20 },
  reviewImage: { width: '100%', height: 180, backgroundColor: '#808080' },
  labelInput: { borderWidth: 1, borderColor: '#777', borderRadius: 12, color: THEME.TEXT_LIGHT, padding: 12, marginVertical: 8 },
  historyItem: { borderBottomWidth: 1, borderColor: '#555', paddingVertical: 12 },
  errText: { color: THEME.ERROR, textAlign: 'center', margin: 10 },
  feedbackBtn: {
    backgroundColor: 'rgba(0, 207, 213, 0.15)',
    paddingVertical: 12, paddingHorizontal: 25,
    borderRadius: 20, borderWidth: 1, borderColor: THEME.PRIMARY, marginVertical: 10
  },
  feedbackText: { color: THEME.PRIMARY, fontWeight: 'bold' },
  wrapRow: { flexWrap: 'wrap' },
  row: { flexDirection: 'row', gap: 10, marginVertical: 20 },
  btn: { backgroundColor: THEME.PRIMARY, paddingHorizontal: 25, paddingVertical: 15, borderRadius: 25 },
  alt: { backgroundColor: '#444' },
  disabledBtn: { opacity: 0.5 },
  btnT: { color: THEME.TEXT_LIGHT, fontWeight: 'bold' }
});
