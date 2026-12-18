const { withGradleProperties } = require('@expo/config-plugins');

const MIN_SDK_VERSION = '29';

// The generated android/ project must support Android 10 (API 29) while keeping
// target SDK 36. Expo SDK 54's default prebuild does not translate
// app.json `android.minSdkVersion` onto the Gradle `android.minSdkVersion`
// property, so set it here through the config plugin Expo already depends on.
const withAndroidMinSdk = (config) =>
  withGradleProperties(config, (gradleConfig) => {
    gradleConfig.modResults = gradleConfig.modResults.filter(
      (item) => item.type !== 'property' || item.key !== 'android.minSdkVersion',
    );
    gradleConfig.modResults.push({
      type: 'property',
      key: 'android.minSdkVersion',
      value: MIN_SDK_VERSION,
    });
    return gradleConfig;
  });

module.exports = ({ config }) => withAndroidMinSdk(config);
