# Ridgeback Run

An original 3D mountain-descent driving game: 9 km, four stages (Tarn Shore, Pinewood Bends,
Cinder Ridge with a tunnel, Harbour Lights), three cars, race / time trial / free drive.
Controls: keyboard, gamepad, or touch (wheel strip + pedals).

## Play in a browser
Open `www/index.html` (single self-contained file, works offline).

## Get the APK (no Android Studio needed)
1. Create a new GitHub repository and upload this whole folder (keep the `.github` folder).
2. Open the **Actions** tab, choose **Build APK**, press **Run workflow**.
3. When it finishes, download `ridgeback-run-debug-apk` from the run page. Unzip it and install
   `app-debug.apk` on your phone (allow "install unknown apps").

## Build locally instead
Requires Node 20, JDK 17 and the Android SDK.
    npm install
    npm run android:add     # once: creates android/ and locks landscape + fullscreen
    npm run android:apk     # output: android/app/build/outputs/apk/debug/app-debug.apk

## Edit the game
Source is in `src/game.js` and `src/template.html`. `npm run build` bundles them with three.js
into `www/index.html`.
