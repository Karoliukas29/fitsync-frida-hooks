/*
 * FitSync — combined passive observers (crypto + token + analytics).
 *
 * Loads findings 2, 3 and 4 in one session so a single spawn captures the whole
 * login → dashboard flow. These hooks only OBSERVE (they don't change behaviour).
 *
 * The one hook that changes behaviour is kept separate on purpose:
 *   - 01-biometric-bypass.js  (forces auth success)
 *
 * Run — ATTACH to the running app (on this device -f/spawn crashes FitSync).
 * These fire at/after login, so log OUT first, attach at the login screen,
 * THEN log in and use the app:
 *   PID=$(adb shell pidof com.fitsync.app | tr -d '\r')
 *   frida -U -p "$PID" -l fitsync-all.js
 */
function b2h(b) {
  if (!b) return 'null';
  var s = '';
  for (var i = 0; i < b.length; i++) s += ('0' + (b[i] & 0xff).toString(16)).slice(-2);
  return s;
}

Java.perform(function () {
  // --- Finding 2: static IV ------------------------------------------------
  var Cipher  = Java.use('javax.crypto.Cipher');
  var GCMSpec = Java.use('javax.crypto.spec.GCMParameterSpec');
  Cipher.init.overload('int', 'java.security.Key', 'java.security.spec.AlgorithmParameterSpec')
    .implementation = function (mode, key, spec) {
      try {
        console.log('[cipher] init ' + (mode === 1 ? 'ENCRYPT' : 'DECRYPT') +
                    '  IV=' + b2h(Java.cast(spec, GCMSpec).getIV()) + '   <-- static');
      } catch (e) {}
      return this.init(mode, key, spec);
    };
  var CM = Java.use('com.fitsync.app.util.CryptoManager');
  CM.encrypt.implementation = function (p, k) {
    var o = this.encrypt(p, k); console.log('[crypto] encrypt("' + p + '") = ' + o); return o;
  };
  CM.decrypt.implementation = function (e, k) {
    var o = this.decrypt(e, k); console.log('[crypto] decrypt(...) = "' + o + '"'); return o;
  };

  // --- Finding 3: token in memory -----------------------------------------
  var SM = Java.use('com.fitsync.app.util.SessionManager');
  SM.getAuthToken.implementation = function () {
    var t = this.getAuthToken();
    if (t && t.length) console.log('[token] getAuthToken() -> ' + t);
    return t;
  };
  SM.saveAuthToken.implementation = function (t) {
    console.log('[token] saveAuthToken() <- ' + t); return this.saveAuthToken(t);
  };

  // --- Finding 4: analytics PII -------------------------------------------
  var AH = Java.use('com.fitsync.app.util.AnalyticsHelper');
  AH.identifyUser.implementation = function (userId, email, phone, plan, gymId) {
    console.log('[analytics] identifyUser  email=' + email + '  phone=' + phone +
                '  plan=' + plan + '  gym=' + gymId);
    return this.identifyUser(userId, email, phone, plan, gymId);
  };
  try {
    var FA = Java.use('com.google.firebase.analytics.FirebaseAnalytics');
    FA.setUserProperty.implementation = function (name, value) {
      console.log('[firebase] setUserProperty ' + name + ' = ' + value);
      return this.setUserProperty(name, value);
    };
  } catch (e) {}

  console.log('[*] Combined observers armed (crypto + token + analytics).');
});
