// Leaves the named Expo modules out of the Android build: they are not
// compiled, not registered and their manifests (with the permissions they ask
// for) are not merged. Autolinking reads its exclude list from package.json,
// which both apps share, so a build that needs a narrower set says so in the
// generated settings.gradle instead — `expoAutolinking.exclude`, which the Expo
// settings plugin passes to every autolinking step. Used by KhelScore Control
// (app.config.js, PUBLIC_ONLY_MODULES).
const { withSettingsGradle } = require('expo/config-plugins');

const USE_EXPO_MODULES = 'expoAutolinking.useExpoModules()';

module.exports = function withExcludedModules(config, modules) {
  return withSettingsGradle(config, (config) => {
    const { contents } = config.modResults;
    if (!contents.includes(USE_EXPO_MODULES)) {
      throw new Error(`withExcludedModules: settings.gradle has no ${USE_EXPO_MODULES}`);
    }
    if (contents.includes('expoAutolinking.exclude')) return config;
    const list = modules.map((name) => `'${name}'`).join(', ');
    config.modResults.contents = contents.replace(
      USE_EXPO_MODULES,
      `expoAutolinking.exclude = [${list}]\n${USE_EXPO_MODULES}`,
    );
    return config;
  });
};
