// Forces landscape + fullscreen on the generated Android project.
const fs = require('fs');
const manifest = 'android/app/src/main/AndroidManifest.xml';
let m = fs.readFileSync(manifest, 'utf8');
if (!m.includes('sensorLandscape')) m = m.replace('<activity', '<activity android:screenOrientation="sensorLandscape"');
fs.writeFileSync(manifest, m);
const styles = 'android/app/src/main/res/values/styles.xml';
let s = fs.readFileSync(styles, 'utf8');
if (!s.includes('windowFullscreen')) s = s.replace(/(<style name="AppTheme.NoActionBar"[^>]*>)/, '$1\n        <item name="android:windowFullscreen">true</item>\n        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>');
fs.writeFileSync(styles, s);
console.log('Android project patched: landscape + fullscreen');
