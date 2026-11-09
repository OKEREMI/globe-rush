import 'package:flutter/material.dart';

/// `surface` (light) from docs/design/tokens.json.
const Color homeBackground = Color(0xFFF4F6FB);

/// Blank home screen. Its content arrives in later milestones.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return const Scaffold(backgroundColor: homeBackground);
  }
}
