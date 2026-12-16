/**
 * Patch the generated Android project after `tauri android init`.
 *
 * - Quickwright records voice lines with the microphone, so the manifest needs
 *   the RECORD_AUDIO permission. Tauri does not add it by default.
 * - Release builds are signed with the key described by
 *   `src-tauri/gen/android/keystore.properties` when that file exists. Local
 *   builds without it stay unsigned, exactly like the stock Tauri template.
 *
 * The script is safe to run more than once and exits quietly when the Android
 * project is absent.
 */
import fs from 'node:fs';
import path from 'node:path';

const androidRoot = path.join('src-tauri', 'gen', 'android');
const manifest = path.join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml');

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

/* ------------------------------ signing config ------------------------------ */

const gradlePath = path.join(androidRoot, 'app', 'build.gradle.kts');

if (!fs.existsSync(gradlePath)) {
  console.log('[patch-android] app/build.gradle.kts not found — skipping signing config.');
  process.exit(0);
}

let gradle = fs.readFileSync(gradlePath, 'utf8');

if (gradle.includes('keystore.properties')) {
  console.log('[patch-android] Release signing config already present.');
  process.exit(0);
}

const signingConfigs = `    signingConfigs {
        create("release") {
            val keystorePropertiesFile = rootProject.file("keystore.properties")
            if (keystorePropertiesFile.exists()) {
                val keystoreProperties = Properties()
                keystoreProperties.load(keystorePropertiesFile.inputStream())
                keyAlias = keystoreProperties["keyAlias"] as String
                keyPassword = keystoreProperties["password"] as String
                storeFile = file(keystoreProperties["storeFile"] as String)
                storePassword = keystoreProperties["password"] as String
            }
        }
    }`;

const releaseSigning = `            if (rootProject.file("keystore.properties").exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
`;

const buildTypesMatch = /\n(\s*)buildTypes\s*\{/.exec(gradle);
if (!buildTypesMatch || !/getByName\("release"\)\s*\{\s*\n/.test(gradle)) {
  console.error('[patch-android] Could not find the buildTypes / release block in app/build.gradle.kts.');
  process.exit(1);
}

if (!/^import java\.util\.Properties$/m.test(gradle)) {
  gradle = `import java.util.Properties\n${gradle}`;
}

const insertBefore = /\n(\s*)buildTypes\s*\{/.exec(gradle).index;
gradle = `${gradle.slice(0, insertBefore)}\n${signingConfigs}${gradle.slice(insertBefore)}`;

const releaseMatch = /getByName\("release"\)\s*\{\s*\n/.exec(gradle);
const insertAt = releaseMatch.index + releaseMatch[0].length;
gradle = `${gradle.slice(0, insertAt)}${releaseSigning}${gradle.slice(insertAt)}`;

fs.writeFileSync(gradlePath, gradle);
console.log('[patch-android] Added release signing config to app/build.gradle.kts.');
