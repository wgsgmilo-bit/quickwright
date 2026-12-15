/**
 * Patch the generated Android manifest after `tauri android init`.
 *
 * Quickwright records voice lines with the microphone, so the WebView needs the
 * RECORD_AUDIO permission. Tauri does not add it by default. The script is safe
 * to run more than once and exits quietly when the Android project is absent.
 */
import fs from 'node:fs';
import path from 'node:path';

const manifest = path.join('src-tauri', 'gen', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

if (!fs.existsSync(manifest)) {
  console.log('[patch-android] Android manifest not found — run `tauri android init` first. Skipping.');
  process.exit(0);
}

let xml = fs.readFileSync(manifest, 'utf8');
const permissions = ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS'];
let added = 0;

for (const permission of permissions) {
  if (xml.includes(permission)) continue;
  const line = `    <uses-permission android:name="${permission}" />\n`;
  if (xml.includes('<application')) {
    xml = xml.replace('<application', `${line}    <application`);
  } else {
    xml = xml.replace('</manifest>', `${line}</manifest>`);
  }
  added += 1;
}

if (added > 0) {
  fs.writeFileSync(manifest, xml);
  console.log(`[patch-android] Added ${added} microphone permission(s) to AndroidManifest.xml.`);
} else {
  console.log('[patch-android] Microphone permissions already present.');
}
