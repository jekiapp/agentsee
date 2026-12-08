import 'package:flutter/material.dart';

class HomeHeader extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Row(children: [
      Text('Recent sales'),
      Semantics(identifier: 'see_all_button', child: TextButton(onPressed: null, child: Text('See all'))),
    ]);
  }
}
