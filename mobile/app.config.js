// Expo reads this for both prebuild and the bundled manifest.
module.exports = ({ config }) => {
  const bundleIdentifier = process.env.AXE_IOS_BUNDLE_ID;
  return bundleIdentifier ? { ...config, ios: { ...config.ios, bundleIdentifier } } : config;
};
