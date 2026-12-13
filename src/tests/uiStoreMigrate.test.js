// The saved preferences are carried from one version of the app to the next:
// version 1 asks every installation about notifications once more, because
// the app up to 1.9.1 marked Android 13 phones asked without asking them.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { UI_STORAGE_KEY, useUiStore } from '../store/uiStore.js';

const saved = (version, state) =>
  AsyncStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ state, version }));

beforeEach(async () => {
  await AsyncStorage.clear();
  useUiStore.setState({ pushAsked: false, pushAskLaterAt: null });
});

it('asks an installation saved by an older version once more, and keeps its other choices', async () => {
  await saved(0, { theme: 'dark', language: 'hi', pushAsked: true, pushReminderHiddenAt: 5 });
  await useUiStore.persist.rehydrate();
  const ui = useUiStore.getState();
  expect(ui.pushAsked).toBe(false);
  expect(ui.pushAskLaterAt).toBeNull();
  expect(ui.theme).toBe('dark');
  expect(ui.language).toBe('hi');
  expect(ui.pushReminderHiddenAt).toBe(5);
});

it('leaves an installation already on this version as it is', async () => {
  await saved(1, { theme: 'light', language: 'en', pushAsked: true, pushAskLaterAt: 7 });
  await useUiStore.persist.rehydrate();
  expect(useUiStore.getState().pushAsked).toBe(true);
  expect(useUiStore.getState().pushAskLaterAt).toBe(7);
});
