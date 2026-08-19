# FitSync Frida hooks

Runtime hooks for the vulnerable **FitSync Pro** demo app — one per finding
covered in the article *"What an Android App Really Does at Runtime: Hooking
FitSync with Frida"* (four findings, plus a combined script). Validated on a
Pixel 7 (Android 16) with Frida **17.15.3**.

> ⚠️ **Only ever instrument an app you own or are authorized to test.** FitSync
> is a purpose-built vulnerable app; every value it returns is fabricated.

## What you need first

- A rooted Android device (or emulator) with `adb` access.
- **frida-tools** on your computer and a matching **frida-server** running on the
  device — same version on both sides. If you don't have that yet, the article's
  "Installing Frida" section walks through it end to end.
- FitSync installed on the device.

Quick check that the bridge is up:

```bash
frida-ps -U | grep fitsync
```

## ⚠️ Attach, don't spawn

On a current Android build with Frida 17, **`frida -f` (spawn) crashes FitSync**
during `handleBindApplication` — an early-JNI SIGSEGV (`-Xcheck:jni`), before any
script runs. **Attach to a running process instead.** Open the app first, then
attach **by PID** (attach-by-name matches the app *label*, not the package, and
often misses):

```bash
# start frida-server on the device (once per boot, as root)
adb shell 'su -c "setsid /data/local/tmp/frida-server >/dev/null 2>&1 &"'

# open FitSync, grab its pid, attach a hook
PID=$(adb shell pidof com.fitsync.app | tr -d '\r')
frida -U -p "$PID" -l 02-crypto-static-iv.js
```

Quit a hook with `exit` (or Ctrl-D); re-run to re-hook.

## Timing: hook before the event

Some findings only fire once, at login. To catch them, **log out first** (so the
app sits on the login screen), attach the hook, *then* log in.

| Script | When to attach | Trigger |
|---|---|---|
| `01-biometric-bypass.js` | at the login screen | tap "Use fingerprint" |
| `02-crypto-static-iv.js` | any time | any token read/write (e.g. View Members) |
| `03-token-dump.js` | any time | View Members / any authed call |
| `04-analytics-pii.js` | at the login screen | log in → dashboard |
| `fitsync-all.js` | at the login screen | log in, then use the app |

`fitsync-all.js` bundles the three passive observers (2 + 3 + 4) so one attach
covers the whole login → dashboard flow. The one behaviour-changing hook
(biometric bypass) stays separate on purpose.

## Building the agents (required on current Android)

On Android 13+ that took the Nov-2025 Google Play ART update (Android 16 included),
the Java bridge bundled in the `frida` CLI crashes the app the instant a hook calls
back into it — `invalid JNI transition frame`
([frida-java-bridge#376](https://github.com/frida/frida-java-bridge/issues/376) /
[frida#3700](https://github.com/frida/frida/issues/3700)). So load the **compiled**
agents, not the plain `NN-*.js`:

```bash
./build/build.sh      # writes build/dist/c-*.js
frida -U -p "$(adb shell pidof com.fitsync.app | tr -d '\r')" \
      -l build/dist/c-01-biometric-bypass.js
```

`build/build.sh` compiles each hook against a patched `frida-java-bridge` — vendored
under `build/vendor/`, pinned at commit `b38a5b64` from
[frida/frida-java-bridge](https://github.com/frida/frida-java-bridge)
(LGPL-2.0 WITH WxWindows-exception-3.1). Your hook code is byte-for-byte unchanged;
it just carries a bridge that works. If a future `frida-tools` folds the fix in, the
plain scripts load directly.

## The four findings

1. **Biometric bypass** `[V-01]` — `BiometricHelper.authenticate()` gates on a
   boolean callback with no `CryptoObject`; force `onSuccess()`.
2. **Static IV** `[V-02]` — `CryptoManager` reuses a hardcoded GCM IV; watch it
   never change across `Cipher.init` calls.
3. **Token in memory** `[V-03]` — `SessionManager` decrypts the Bearer token on
   demand; hook it to read the token in cleartext.
4. **Analytics PII** `[V-15][V-17][V-18]` — `AnalyticsHelper.identifyUser()`
   ships email + phone to Firebase and a cleartext URL.
