# Mobile call protection

Both hosts load the existing web app at `/app`. Deploy the web changes and run `pnpm db:migrate` before using a new host against a shared environment.

The hosts send the wallet's main frame one boolean, `window.consoleCallActive`, followed by a `console-call-change` event. The wallet checks the initial value and listens for changes. Neither host requests microphone or contacts access. Caller identifiers and call audio stay out of the web app. The wallet stores the end time of the minimum lock locally so refreshing the page preserves the remaining time.

- Android 12 and later use [AudioManager](https://developer.android.com/reference/android/media/AudioManager) and its [mode listener](https://developer.android.com/reference/android/media/AudioManager.OnModeChangedListener). The host checks telephony and communication modes, including redirected audio. Voice chat can also activate communication mode.
- iOS 16 and later use [CXCallObserver](https://developer.apple.com/documentation/callkit/cxcallobserver) for calls visible to CallKit. The host checks connected and outgoing calls on the main queue and checks again when the app becomes active.
- Ordinary browser sessions can react to [audio interruptions](https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/statechange_event) where supported. Audio interruptions can have other causes and a silent wallet may never receive one. Switching tabs alone does not trigger a warning. Use **Settings → Call protection → Lock for 20s** to start a manual pause.

The warning covers this wallet only. It leaves the phone call alone. A detected call locks the wallet for at least 20 seconds and until the signal clears. Pending wallet approvals interrupted before submission must be approved again. The lock cannot revoke a request already sent to the server or control a separate wallet app.

## Android

Open `apps/android` in Android Studio with JDK 17, Gradle 8.9 and Android SDK 35. For local development, start the web app on port 3000, enable USB debugging on a test phone and run these commands from the repository root.

```sh
adb reverse tcp:3000 tcp:3000
gradle -p apps/android installDebug
```

The debug build permits HTTP for the default localhost origin. To test a hosted version, supply the HTTPS origin without a trailing slash.

```sh
gradle -p apps/android installDebug -PwalletOrigin=https://wallet.example.org
```

## iOS

On macOS, run `cd apps/ios && xcodegen generate` with XcodeGen installed. Open `Arunika.xcodeproj`, choose a signing team and set the target's user-defined build setting `WALLET_HOST` to your HTTPS hostname, for example `wallet.example.org`. Run the Wallet target on a test iPhone.

## Device checks before distribution

1. Open the wallet during a call, then start another call with the app already open. Verify the warning blocks taps and keyboard input, including over an open sheet.
2. End one call after five seconds. The timer should run for the remaining 15 seconds. Keep another call going beyond 20 seconds. The warning should remain until the call ends.
3. Background and resume during a call. Check cellular and third-party calling apps separately. Some calling apps do not expose a system call signal.
4. Test the intended Privy sign-in and wallet provider on each device using a test account. These minimal hosts restrict top-level navigation to the wallet origin. OAuth popups and external wallet deep links may require separate native handling.
