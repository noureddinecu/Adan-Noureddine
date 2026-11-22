# فكرني (Fakkarni)

A payment calendar for Morocco: it reminds you of your bills, subscriptions, credit installments and daret before each due date.

## Features (v0.1)
- Monthly calendar with each payment shown on its due day
- Summary: what is left to pay this month, what is paid, what is overdue, and what remains of your income
- Catalog of 200+ Moroccan providers (SRM, Lydec, Redal, Amendis, ONEE, Maroc Telecom, Orange, inwi, DGI, TGR, CNSS, banks, credit companies, insurance, streaming...)
- Frequencies: monthly, quarterly, yearly, weekly, one time
- Installments with progress ("9 of 10") and daret with your turn and payout
- Local reminders N days before and on the due day (works offline)
- Data stays on the phone; JSON backup/restore from Settings
- Arabic (RTL) interface, light and dark mode

## Stack
React + TypeScript + Vite, wrapped with Capacitor 8 for Android.

## Development
```bash
npm install
npm run dev          # browser preview
npm test             # unit tests
```

## Build the APK
Requires JDK 21 and the Android SDK (platform 36). Set `sdk.dir` in `android/local.properties` or `ANDROID_HOME`.
```bash
npm run android:apk
# output: android/app/build/outputs/apk/debug/app-debug.apk
```

## Assets
Icon source: `assets/icon.svg`. Regenerate Android icons with `npx @capacitor/assets generate --android`.
