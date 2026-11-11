/// Opens a web or store link outside the app. See `android/url_launcher_link_opener.dart`.
abstract interface class LinkOpener {
  /// True when another app (the browser or Play Store) opened the link.
  Future<bool> open(String url);
}

/// Linux preview and tests: nothing to open.
class NoLinkOpener implements LinkOpener {
  const NoLinkOpener();

  @override
  Future<bool> open(String url) async => false;
}
