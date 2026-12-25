const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
// Hoisted native dependencies must use the same React as the app and renderer.
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === "react" || name.startsWith("react/")) {
    return { type: "sourceFile", filePath: require.resolve(name) };
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
