// Deja los proyectos de iPhone y Android listos para Apple y Google.
// Se puede correr las veces que quieras (no duplica cambios). Uso: npm run native:setup
//
// iPhone:  textos de permisos (cámara, fotos), cifrado declarado, solo iPhone (sin iPad), solo vertical,
//          idioma español, notificaciones (AppDelegate + Background Modes + entitlements),
//          archivo de privacidad de Apple (PrivacyInfo.xcprivacy).
// Android: permisos (cámara, notificaciones), solo vertical, ícono y canal de notificaciones,
//          fondo de la pantalla de inicio.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const log = (ok, msg) => console.log(`${ok ? '✓' : '·'} ${msg}`);
const edit = (file, fn) => { const a = readFileSync(file, 'utf8'); const b = fn(a); if (a !== b) writeFileSync(file, b); return a !== b; };

// ------------------------------------------------------------------ iPhone
const IOS = 'ios/App';
if (existsSync(IOS)) {
  const plist = `${IOS}/App/Info.plist`;
  const KEYS = {
    NSCameraUsageDescription: 'GoodPull Binder usa la cámara para leer el número de tus cartas y agregarlas a tu colección.',
    NSPhotoLibraryUsageDescription: 'GoodPull Binder abre tus fotos solo cuando eliges escanear una carta desde una imagen.',
    NSPhotoLibraryAddUsageDescription: 'Para guardar en tus fotos la imagen de tu colección que quieres compartir.',
  };
  edit(plist, s => {
    for (const [k, v] of Object.entries(KEYS)) {
      if (!s.includes(`<key>${k}</key>`)) s = s.replace(/<dict>/, `<dict>\n\t<key>${k}</key>\n\t<string>${v}</string>`);
    }
    if (!s.includes('ITSAppUsesNonExemptEncryption')) s = s.replace(/<dict>/, '<dict>\n\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>');
    if (!s.includes('UIBackgroundModes')) s = s.replace(/<dict>/, '<dict>\n\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>remote-notification</string>\n\t</array>');
    s = s.replace(/(<key>CFBundleDevelopmentRegion<\/key>\s*<string>)[^<]*(<\/string>)/, '$1es$2');
    // Solo vertical en iPhone
    s = s.replace(/(<key>UISupportedInterfaceOrientations<\/key>\s*<array>)[\s\S]*?(<\/array>)/, '$1\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t$2');
    return s;
  });
  log(true, 'iPhone: permisos, cifrado, español, notificaciones y orientación vertical (Info.plist)');

  // Solo iPhone (sin iPad) + entitlements de notificaciones
  edit(`${IOS}/App.xcodeproj/project.pbxproj`, s => {
    s = s.replace(/TARGETED_DEVICE_FAMILY = "1,2";/g, 'TARGETED_DEVICE_FAMILY = 1;');
    if (!s.includes('CODE_SIGN_ENTITLEMENTS')) s = s.replace(/(INFOPLIST_FILE = App\/Info.plist;)/g, '$1\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/App.entitlements;');
    // Archivo de privacidad de Apple como recurso de la app
    if (!s.includes('PrivacyInfo.xcprivacy')) {
      const FILE = 'A1B2C3D4E5F6A7B8C9D0E1F2', BUILD = 'A1B2C3D4E5F6A7B8C9D0E1F3';
      s = s.replace('/* Begin PBXBuildFile section */', `/* Begin PBXBuildFile section */\n\t\t${BUILD} /* PrivacyInfo.xcprivacy in Resources */ = {isa = PBXBuildFile; fileRef = ${FILE} /* PrivacyInfo.xcprivacy */; };`);
      s = s.replace('/* Begin PBXFileReference section */', `/* Begin PBXFileReference section */\n\t\t${FILE} /* PrivacyInfo.xcprivacy */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };`);
      s = s.replace(/(\t+[0-9A-F]{24} \/\* capacitor\.config\.json \*\/,\n)/, `$1\t\t\t\t${FILE} /* PrivacyInfo.xcprivacy */,\n`);
      s = s.replace(/(\t+[0-9A-F]{24} \/\* capacitor\.config\.json in Resources \*\/,\n)/, `$1\t\t\t\t${BUILD} /* PrivacyInfo.xcprivacy in Resources */,\n`);
    }
    return s;
  });
  log(true, 'iPhone: solo iPhone (sin iPad), entitlements y archivo de privacidad en el proyecto');

  writeFileSync(`${IOS}/App/App.entitlements`, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>aps-environment</key>
	<string>development</string>
</dict>
</plist>
`);

  // Lo que la app declara a Apple: sin rastreo; datos ligados a la cuenta solo para que la app funcione
  const data = (type) => `\t\t<dict>
\t\t\t<key>NSPrivacyCollectedDataType</key>
\t\t\t<string>${type}</string>
\t\t\t<key>NSPrivacyCollectedDataTypeLinked</key>
\t\t\t<true/>
\t\t\t<key>NSPrivacyCollectedDataTypeTracking</key>
\t\t\t<false/>
\t\t\t<key>NSPrivacyCollectedDataTypePurposes</key>
\t\t\t<array>
\t\t\t\t<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
\t\t\t</array>
\t\t</dict>`;
  writeFileSync(`${IOS}/App/PrivacyInfo.xcprivacy`, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSPrivacyTracking</key>
	<false/>
	<key>NSPrivacyTrackingDomains</key>
	<array/>
	<key>NSPrivacyCollectedDataTypes</key>
	<array>
${['NSPrivacyCollectedDataTypeEmailAddress', 'NSPrivacyCollectedDataTypeOtherUserContent', 'NSPrivacyCollectedDataTypePurchaseHistory', 'NSPrivacyCollectedDataTypeDeviceID', 'NSPrivacyCollectedDataTypeCrashData'].map(data).join('\n')}
	</array>
	<key>NSPrivacyAccessedAPITypes</key>
	<array>
		<dict>
			<key>NSPrivacyAccessedAPIType</key>
			<string>NSPrivacyAccessedAPICategoryUserDefaults</string>
			<key>NSPrivacyAccessedAPITypeReasons</key>
			<array>
				<string>CA92.1</string>
			</array>
		</dict>
	</array>
</dict>
</plist>
`);
  log(true, 'iPhone: PrivacyInfo.xcprivacy (sin rastreo)');

  // Notificaciones: entregar el token de Apple al plugin de Firebase
  edit(`${IOS}/App/AppDelegate.swift`, s => {
    if (s.includes('capacitorDidRegisterForRemoteNotifications')) return s;
    const add = `
    // Notificaciones push (Firebase): entrega el token de Apple al plugin
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any], fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        NotificationCenter.default.post(name: Notification.Name.init("didReceiveRemoteNotification"), object: completionHandler, userInfo: userInfo)
    }
`;
    const i = s.lastIndexOf('}');
    return s.slice(0, i) + add + s.slice(i);
  });
  log(true, 'iPhone: AppDelegate preparado para notificaciones');
  log(existsSync(`${IOS}/App/GoogleService-Info.plist`), existsSync(`${IOS}/App/GoogleService-Info.plist`)
    ? 'iPhone: GoogleService-Info.plist encontrado'
    : 'iPhone: falta GoogleService-Info.plist (Firebase). Sin él la app funciona, pero no recibe notificaciones. Ver LANZAMIENTO.md');
}

// ------------------------------------------------------------------ Android
const AND = 'android/app/src/main';
if (existsSync(AND)) {
  edit(`${AND}/AndroidManifest.xml`, s => {
    const perms = ['android.permission.CAMERA', 'android.permission.POST_NOTIFICATIONS'];
    for (const p of perms) if (!s.includes(p)) s = s.replace('<uses-permission android:name="android.permission.INTERNET" />', `<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="${p}" />`);
    if (!s.includes('android.hardware.camera')) s = s.replace('</manifest>', '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>');
    if (!s.includes('screenOrientation')) s = s.replace('android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:screenOrientation="portrait"');
    if (!s.includes('default_notification_icon')) s = s.replace(/(<application[^>]*>)/, `$1
        <meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/ic_stat_goodpull" />
        <meta-data android:name="com.google.firebase.messaging.default_notification_color" android:resource="@color/ic_launcher_background" />
        <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="novedades" />`);
    return s;
  });
  log(true, 'Android: permisos (cámara, notificaciones), vertical, ícono y canal de notificaciones');
  edit(`${AND}/res/values/ic_launcher_background.xml`, s => s.includes('splash_background') ? s
    : s.replace('</resources>', '    <color name="splash_background">#F2ECE1</color>\n</resources>'));
  if (!existsSync(`${AND}/res/drawable-xxxhdpi/ic_stat_goodpull.png`)) console.log('! Falta el ícono de notificaciones: corre primero npm run icons');
  edit(`${AND}/res/values/styles.xml`, s => s.includes('windowSplashScreenBackground') ? s
    : s.replace('<item name="android:background">@drawable/splash</item>', '<item name="android:background">@drawable/splash</item>\n        <item name="windowSplashScreenBackground">@color/splash_background</item>'));
  log(existsSync('android/app/google-services.json'), existsSync('android/app/google-services.json')
    ? 'Android: google-services.json encontrado'
    : 'Android: falta android/app/google-services.json (Firebase). Sin él la app funciona, pero no recibe notificaciones. Ver LANZAMIENTO.md');
}
