// KhelScore Control's native build: its own EAS project, and none of the
// modules only the public app's screens use — nor their config plugins.
const buildConfig = require('../../app.config.js');
const withExcludedModules = require('../../plugins/withExcludedModules.js');
const easJson = require('../../eas.json');

const PUBLIC_ONLY = [
  'expo-notifications',
  'expo-image-picker',
  'expo-audio',
  'expo-sharing',
  'expo-screen-orientation',
  'expo-web-browser',
  // modules/whatsapp-otp: organisers sign in with email, never a WhatsApp code.
  'whatsapp-otp',
];

function configFor(app, appEnv = 'staging') {
  const saved = { app: process.env.KHELSCORE_APP, env: process.env.EXPO_PUBLIC_APP_ENV };
  process.env.KHELSCORE_APP = app;
  process.env.EXPO_PUBLIC_APP_ENV = appEnv;
  try {
    return buildConfig();
  } finally {
    // Restore exactly, including "was not set".
    if (saved.app === undefined) delete process.env.KHELSCORE_APP;
    else process.env.KHELSCORE_APP = saved.app;
    if (saved.env === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
    else process.env.EXPO_PUBLIC_APP_ENV = saved.env;
  }
}

const pluginNames = (config) =>
  config.plugins.map((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin));

describe('the control app build', () => {
  it('has its own EAS project and update channel', () => {
    const config = configFor('control');
    expect(config.android.package).toBe('in.khelscore.control.staging');
    expect(config.extra.eas.projectId).toMatch(/^[0-9a-f-]{36}$/);
    expect(config.extra.eas.projectId).not.toBe(configFor('public').extra.eas.projectId);
    expect(config.updates.url).toBe(`https://u.expo.dev/${config.extra.eas.projectId}`);
  });

  it('leaves out the public-only modules and their plugins', () => {
    const control = configFor('control');
    const names = pluginNames(control);
    PUBLIC_ONLY.forEach((name) => expect(names).not.toContain(name));
    const exclude = control.plugins.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === './plugins/withExcludedModules.js',
    );
    expect(exclude[1]).toEqual(PUBLIC_ONLY);
  });

  // Both were still in its first APK, brought by other libraries.
  it('blocks the microphone and push permissions it never uses', () => {
    const blocked = configFor('control').android.blockedPermissions;
    expect(blocked).toEqual(
      expect.arrayContaining([
        'android.permission.RECORD_AUDIO',
        'com.google.android.c2dm.permission.RECEIVE',
      ]),
    );
    // The public app receives push, so it must keep that one.
    const publicBlocked = configFor('public', 'production').android.blockedPermissions;
    expect(publicBlocked).not.toContain('com.google.android.c2dm.permission.RECEIVE');
  });

  it('keeps the public app exactly as it was', () => {
    const names = pluginNames(configFor('public', 'production'));
    expect(names).toEqual(
      expect.arrayContaining([
        'expo-notifications',
        'expo-image-picker',
        'expo-audio',
        'expo-sharing',
      ]),
    );
    expect(names).not.toContain('./plugins/withExcludedModules.js');
  });

  it('is built by a profile that selects it', () => {
    expect(easJson.build['control-staging']).toMatchObject({
      extends: 'staging',
      env: { KHELSCORE_APP: 'control' },
    });
  });
});

describe('leaving modules out of the Android build', () => {
  // withSettingsGradle hands the mod a config whose modResults is the file.
  const run = async (contents, modules) => {
    const config = withExcludedModules({ name: 'x', slug: 'x' }, modules);
    // The mod is registered on the config; call it as the Expo mod runner would.
    const mod = config.mods.android.settingsGradle;
    const result = await mod({
      ...config,
      modResults: { contents },
      modRequest: { platform: 'android' },
    });
    return result.modResults.contents;
  };

  const SETTINGS = 'plugins {}\nexpoAutolinking.useExpoModules()\nrootProject.name = "x"\n';

  it('names them for autolinking before the modules are used', async () => {
    const out = await run(SETTINGS, ['expo-audio', 'expo-sharing']);
    expect(out).toContain(
      "expoAutolinking.exclude = ['expo-audio', 'expo-sharing']\nexpoAutolinking.useExpoModules()",
    );
  });

  it('runs only once over the same file', async () => {
    const once = await run(SETTINGS, ['expo-audio']);
    expect(await run(once, ['expo-audio'])).toBe(once);
  });

  it('refuses a settings file it does not recognise', async () => {
    await expect(run('plugins {}\n', ['expo-audio'])).rejects.toThrow(/useExpoModules/);
  });
});
