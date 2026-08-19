/*
 * FitSync — Finding 4: PII shipped to analytics                [V-15][V-17][V-18]
 *
 * AnalyticsHelper.identifyUser() sends the user's email + phone both as Firebase
 * user properties (GDPR data-minimisation problem, PII leaving the EEA) and in a
 * cleartext HTTP telemetry URL with a live API key. This hook watches the PII
 * leave the device in real time — the runtime companion to what Article 2 saw in
 * Burp.
 *
 * Run — ATTACH to the running app (on this device -f/spawn crashes FitSync).
 * identifyUser() fires at login, so log OUT first, attach at the login screen,
 * THEN log in:
 *   PID=$(adb shell pidof com.fitsync.app | tr -d '\r')
 *   frida -U -p "$PID" -l 04-analytics-pii.js
 *   (then log in and land on the dashboard)
 */
Java.perform(function () {
  var AH = Java.use('com.fitsync.app.util.AnalyticsHelper');

  AH.identifyUser.implementation = function (userId, email, phone, plan, gymId) {
    console.log('\n[analytics] identifyUser()' +
                '\n            email = ' + email +
                '\n            phone = ' + phone +
                '\n            plan  = ' + plan +
                '\n            gym   = ' + gymId);
    return this.identifyUser(userId, email, phone, plan, gymId);
  };

  // Each PII field also goes to Firebase as a user property.
  try {
    var FA = Java.use('com.google.firebase.analytics.FirebaseAnalytics');
    FA.setUserProperty.implementation = function (name, value) {
      console.log('[firebase] setUserProperty  ' + name + ' = ' + value);
      return this.setUserProperty(name, value);
    };
  } catch (e) {
    console.log('[analytics] Firebase class not loaded yet (' + e + ')');
  }

  console.log('[*] Analytics hooks armed. Log in and land on the dashboard.');
});
