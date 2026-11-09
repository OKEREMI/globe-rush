import 'package:flutter/material.dart';

import 'features/home/home_screen.dart';

void main() {
  runApp(const GlobeRushApp());
}

class GlobeRushApp extends StatelessWidget {
  const GlobeRushApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(
      debugShowCheckedModeBanner: false,
      home: HomeScreen(),
    );
  }
}
