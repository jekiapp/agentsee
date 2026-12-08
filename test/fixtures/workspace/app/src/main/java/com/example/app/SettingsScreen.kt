package com.example.app

@Composable
fun SettingsScreen() {
    Column {
        Switch(checked = true, onCheckedChange = {}, modifier = Modifier.testTag("dark_mode_switch"))
        Text(stringResource(R.string.remember_me))
        Text("Delete account")
    }
}
