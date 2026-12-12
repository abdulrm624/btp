const { withProjectBuildGradle } = require('@expo/config-plugins');
// Keep native compilation within typical Windows/WSL laptop memory limits.
// Configure generated Gradle through CNG instead of editing android/ by hand.
module.exports = config => withProjectBuildGradle(config, config => {
  const marker = '// CognitiveAid native compile pool';
  if (!config.modResults.contents.includes(marker)) config.modResults.contents += `
${marker}
subprojects { p ->
  ['com.android.application', 'com.android.library'].each { pluginName ->
    p.plugins.withId(pluginName) {
      p.android.defaultConfig.externalNativeBuild.cmake.arguments '-DCMAKE_JOB_POOLS=cognitive_compile=2', '-DCMAKE_JOB_POOL_COMPILE=cognitive_compile'
    }
  }
}
`;
  return config;
});

