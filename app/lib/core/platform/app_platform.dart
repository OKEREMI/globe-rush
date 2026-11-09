import 'dart:io' show Platform;

/// True on a real phone build; false in the Linux desktop preview.
///
/// Phone-only plugins (ads, Play Integrity, ...) have no Linux version and
/// crash when called there. Import them only inside `lib/core/platform/android/`,
/// behind one of our own interfaces, and use this check to give the Linux
/// preview a harmless stand-in. `test/phone_plugin_imports_test.dart` enforces
/// the import rule.
bool get isPhone => Platform.isAndroid;
