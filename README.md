# Zebra (project name DODO)

Offline attendance manager for a class representative (Expo React Native, TypeScript, SQLite). No internet, no accounts, no cloud: all data stays on the phone.

## Run tests
    npm install --legacy-peer-deps
    npm test            # 23 tests on a 90-student class (database, attendance, PDF HTML, backup/restore)
    npm run typecheck

## Build the release APK
GitHub: Actions tab, "Build DODO APK", Run workflow; download the `DODO-release-apk` artifact.
Locally (needs JDK 17 + Android SDK, about 6 GB RAM recommended):

    npm install --legacy-peer-deps
    npx expo prebuild --platform android
    cd android && ./gradlew assembleRelease
    # APK: android/app/build/outputs/apk/release/app-release.apk

## Install on a phone
Copy the APK to the phone, open it, allow "install from this source" when asked, install. Keep a backup (Settings, Backup) before reinstalling.

## Database
students, subjects, attendance_sessions (unique per subject + date + period), attendance_records (PRESENT/ABSENT per student per session), audit_logs (every edit of saved attendance), app_settings, reports (generated PDF list). Deleting a student or subject never deletes history (soft delete / archive). Schema migrations run on startup and never reset data.
