import SwiftUI

struct AccountView: View {
    @State private var promotions = false

    var body: some View {
        List {
            Toggle("Promotions", isOn: $promotions)
                .accessibilityIdentifier("promotions_toggle")
            Button("Sign out") { signOut() }
            Text(String(localized: "account.version"))
        }
        .navigationTitle(Text("account.title"))
    }
}
