export default ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: './google-services.json',
  },
  plugins: [
    ...(config.plugins || []),
    'expo-sharing',
  ],
});