/*
 * FitSync — Finding 3: Session token pulled from memory                 [V-03]
 *
 * The auth token is stored "encrypted" (with the broken static-IV crypto above)
 * and a key derived from ANDROID_ID — no hardware Keystore. At runtime the app
 * has to decrypt it to use it, so hooking SessionManager hands us the live
 * Bearer token in cleartext regardless of how it's stored at rest.
 *
 * Run — ATTACH to the running app, then trigger any authenticated call.
 * Attaching by PID is the most reliable (attach-by-name matches the app label,
 * not the package, and often misses):
 *   PID=$(adb shell pidof com.fitsync.app | tr -d '\r')
 *   frida -U -p "$PID" -l 03-token-dump.js
 *   (then tap View Members / anything that makes an authed request)
 */
Java.perform(function () {
  var SM = Java.use('com.fitsync.app.util.SessionManager');

  SM.getAuthToken.implementation = function () {
    var t = this.getAuthToken();
    if (t && t.length) console.log('\n[token] getAuthToken() ->\n        ' + t);
    return t;
  };

  SM.saveAuthToken.implementation = function (t) {
    console.log('\n[token] saveAuthToken() <-\n        ' + t);
    return this.saveAuthToken(t);
  };

  console.log('[*] Token hooks armed. Log in, or tap anything that makes an authed request.');
});
