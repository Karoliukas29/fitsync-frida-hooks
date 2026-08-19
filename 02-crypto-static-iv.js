/*
 * FitSync — Finding 2: AES-GCM with a STATIC IV                         [V-02]
 *
 * CryptoManager encrypts sensitive fields with AES/GCM/NoPadding but reuses a
 * hardcoded 12-byte IV for every call. Reusing an IV+key pair in GCM is
 * catastrophic — it leaks the XOR of plaintexts and voids the auth guarantee.
 *
 * This hook proves it two ways at runtime:
 *   1. Cipher.init — prints the IV on every call. Watch it never change.
 *   2. CryptoManager.encrypt/decrypt — prints the plaintext going in and out.
 *
 * Run — ATTACH to the running app (on this device -f/spawn crashes FitSync):
 *   PID=$(adb shell pidof com.fitsync.app | tr -d '\r')
 *   frida -U -p "$PID" -l 02-crypto-static-iv.js
 *   (then tap anything that reads/writes the token, e.g. View Members)
 */
function b2h(b) {
  if (!b) return 'null';
  var s = '';
  for (var i = 0; i < b.length; i++) s += ('0' + (b[i] & 0xff).toString(16)).slice(-2);
  return s;
}

Java.perform(function () {
  var Cipher  = Java.use('javax.crypto.Cipher');
  var GCMSpec = Java.use('javax.crypto.spec.GCMParameterSpec');

  // init(int, Key, AlgorithmParameterSpec) — the overload FitSync uses
  Cipher.init.overload('int', 'java.security.Key', 'java.security.spec.AlgorithmParameterSpec')
    .implementation = function (mode, key, spec) {
      try {
        var iv = Java.cast(spec, GCMSpec).getIV();
        console.log('[cipher] init mode=' + (mode === 1 ? 'ENCRYPT' : 'DECRYPT') +
                    '  IV=' + b2h(iv) + '   <-- identical every call = STATIC IV');
      } catch (e) { /* not a GCM spec */ }
      return this.init(mode, key, spec);
    };

  var CM = Java.use('com.fitsync.app.util.CryptoManager');
  CM.encrypt.implementation = function (plaintext, key) {
    var out = this.encrypt(plaintext, key);
    console.log('[crypto] encrypt("' + plaintext + '")\n         = ' + out);
    return out;
  };
  CM.decrypt.implementation = function (encoded, key) {
    var out = this.decrypt(encoded, key);
    console.log('[crypto] decrypt(' + encoded + ')\n         = "' + out + '"');
    return out;
  };

  console.log('[*] Crypto hooks armed. The IV should be byte-identical on every call.');
});
