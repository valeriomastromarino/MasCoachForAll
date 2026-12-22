// `npm run build:apk` → MasCoach (flavour «coach»), copied to ./MasCoach.apk.
// `npm run build:apk:rulli` → MasCoach Rulli (flavour «rulli»), copied to ./MasCoachRulli.apk.
// `npm run build:apk:uno` → the single app (flavour «uno»), copied to ./MasCoachUno.apk.
// Builds the single-file web app, syncs it into the Android project and runs Gradle with Android Studio's bundled JDK.
// Both apps share the Capacitor project (src/main: native code, plugins, MasCoach's page); the rulli flavour adds its own
// name, icon background, manifest without the widget, and its page in src/rulli/assets/public (it wins over main's).
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const studio = "C:/Program Files/Android/Android Studio";
const sdk = process.env.ANDROID_HOME ?? path.join(os.homedir(), "AppData", "Local", "Android", "Sdk");
const env = { ...process.env, JAVA_HOME: process.env.JAVA_HOME ?? path.join(studio, "jbr") };
const run = (cmd, cwd = root) => execSync(cmd, { cwd, env, stdio: "inherit" });

if (!existsSync(sdk)) throw new Error(`Android SDK non trovato in ${sdk}: apri Android Studio una volta.`);
// Gradle wants the SDK path with escaped separators.
const escaped = sdk.split("\\").join("\\\\").replace(":", "\\:");
writeFileSync(path.join(root, "android", "local.properties"), `sdk.dir=${escaped}\n`);

const flavour = process.argv[2] ?? "coach";
const APK = { coach: "MasCoach.apk", rulli: "MasCoachRulli.apk", uno: "MasCoachUno.apk" };
if (!APK[flavour]) throw new Error(`App sconosciuta: ${flavour}`);

run("npm run build:file");
run("npx cap sync android");
if (flavour !== "coach") {
  run(`npm run build:${flavour}`);
  const assets = path.join(root, "android", "app", "src", flavour, "assets", "public");
  mkdirSync(assets, { recursive: true });
  copyFileSync(path.join(root, `dist-${flavour}`, "index.html"), path.join(assets, "index.html"));
}
const gradle = path.join(root, "android", process.platform === "win32" ? "gradlew.bat" : "gradlew");
// Minutes since 1970 grow with every build (fits Android's version code); the name carries the date.
const now = new Date();
const versionCode = Math.floor(now.getTime() / 60000);
const versionName = `1.0.${now.toISOString().slice(0, 10).replaceAll("-", "")}`;
run(`"${gradle}" assemble${flavour[0].toUpperCase()}${flavour.slice(1)}Debug -PmcVersionCode=${versionCode} -PmcVersionName=${versionName}`, path.join(root, "android"));

const apk = path.join(root, "android", "app", "build", "outputs", "apk", flavour, "debug", `app-${flavour}-debug.apk`);
const out = path.join(root, APK[flavour]);
copyFileSync(apk, out);
console.log(`\nAPK pronto: ${out}`);
