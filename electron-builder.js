// Signs with your own certificates when they are present; otherwise makes test builds that say so.
const mac = !!process.env.CSC_NAME || !!process.env.CSC_LINK;
// Electron's template asks for things Parachute never uses. Take them out, so nobody is asked for a real microphone.
const afterPack = async (c) => {
  if (c.electronPlatformName !== 'darwin') return; const { execFileSync } = require('child_process'), plist = require('path').join(c.appOutDir, 'Parachute.app/Contents/Info.plist');
  for (const k of ['NSMicrophoneUsageDescription', 'NSBluetoothAlwaysUsageDescription', 'NSBluetoothPeripheralUsageDescription']) try { execFileSync('plutil', ['-remove', k, plist], { stdio: 'ignore' }); } catch {}
};
module.exports = {
  afterPack,
  appId: 'com.neuremalabs.parachute', productName: 'Parachute', copyright: '© 2026 Neurema Labs. Designed by Shoaib Salim Attar.',
  directories: { output: 'dist', buildResources: 'build/res' }, electronLanguages: ['en', 'en-US'], npmRebuild: false, publish: null,
  files: ['src/**', 'package.json', '!node_modules/**'], extraResources: [{ from: 'assets', to: 'assets' }],
  electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false, enableCookieEncryption: false, enableEmbeddedAsarIntegrityValidation: true, onlyLoadAppFromAsar: true },
  mac: { target: [{ target: 'dmg', arch: ['universal'] }], category: 'public.app-category.productivity', icon: 'build/res/icon-mac.png', minimumSystemVersion: '13.0', artifactName: 'Parachute-${version}-mac.${ext}', extraResources: [{ from: 'build/out/parachute-helper', to: 'parachute-helper' }], extraFiles: [{ from: 'build/res/com.neuremalabs.parachute.companion.plist', to: 'Library/LaunchAgents/com.neuremalabs.parachute.companion.plist' }], x64ArchFiles: '**/parachute-helper',
    identity: mac ? process.env.CSC_NAME : '-', hardenedRuntime: mac, notarize: mac && !!(process.env.APPLE_API_KEY || process.env.APPLE_ID), entitlements: 'build/res/entitlements.plist', entitlementsInherit: 'build/res/entitlements.plist',
    extendInfo: { LSUIElement: true, NSCameraUsageDescription: 'Parachute uses your camera to see which corner of the screen you look or point at. Pictures never leave this Mac.', NSAudioCaptureUsageDescription: 'Parachute speaks your steps to Skydive through its own microphone. It only ever hears itself.', NSSpeechRecognitionUsageDescription: 'Parachute checks, on this Mac, that its own voice is clear before Skydive hears it.' } },
  dmg: { title: 'Parachute', background: 'build/res/dmg.png', window: { width: 560, height: 380 }, iconSize: 104, contents: [{ x: 150, y: 190 }, { x: 410, y: 190, type: 'link', path: '/Applications' }] },
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/res/icon-win.png', artifactName: 'Parachute-${version}-windows.${ext}', files: ['src/**', 'package.json', { from: 'node_modules/koffi', to: 'node_modules/koffi', filter: ['package.json', 'LICENSE*', 'index*', '*.js', '*.cjs', 'src/**/*.{js,cjs}', '!vendor/**'] }, { from: 'build/out/koffi-win', to: 'node_modules/@koromix/koffi-win32-x64', filter: ['**/*', '!**/*.lib'] }], asarUnpack: ['**/*.node'] },
  nsis: { oneClick: true, perMachine: false, deleteAppDataOnUninstall: false, runAfterFinish: true, createDesktopShortcut: true, shortcutName: 'Parachute' }
};
