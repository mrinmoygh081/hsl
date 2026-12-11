const webpack = require("webpack");
const path = require("path");

module.exports = {
  webpack: {
    configure: (webpackConfig) => {
      // Fallbacks
      webpackConfig.resolve.fallback = {
        ...webpackConfig.resolve.fallback,
        http: require.resolve("stream-http"),
        https: require.resolve("https-browserify"),
        stream: require.resolve("stream-browserify"),
        crypto: require.resolve("crypto-browserify"),
        util: require.resolve("util"),
        buffer: require.resolve("buffer"),
        process: false, // Disable process fallback
      };

      // Plugins
      webpackConfig.plugins = [
        ...webpackConfig.plugins,
        new webpack.DefinePlugin({
          "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV),
          "process.browser": true,
        }),
        new webpack.ProvidePlugin({
          Buffer: ["buffer", "Buffer"],
        }),
      ];

      // Ignore the process/browser import
      webpackConfig.module.rules.push({
        test: /\.(mjs|js)$/,
        resolve: {
          fullySpecified: false,
        },
      });

      // Screens get their JSX functions from src/i18n, which translates text (see src/i18n/translate.js).
      // PDF / print pages keep React's own, so they stay in English.
      webpackConfig.module.rules.push({
        test: /\.jsx?$/,
        include: path.resolve(__dirname, "src"),
        exclude: [path.resolve(__dirname, "src/i18n"), path.resolve(__dirname, "src/pages/pdfs")],
        resolve: {
          alias: {
            "react/jsx-runtime$": path.resolve(__dirname, "src/i18n/jsx-runtime.js"),
            "react/jsx-dev-runtime$": path.resolve(__dirname, "src/i18n/jsx-dev-runtime.js"),
          },
        },
      });
      if (webpackConfig.cache) webpackConfig.cache.version = `${webpackConfig.cache.version}-i18n`;

      return webpackConfig;
    },
  },
};
