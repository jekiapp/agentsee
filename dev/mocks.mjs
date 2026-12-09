// Mock Android screens for the panel preview (npm run preview).
// Each screen is a node tree. The preview turns it into uiautomator XML (parsed by the real
// parser) and paints the same tree onto a canvas as the "screenshot".

const W = 1080;
const H = 2400;

/** el(className, attrs, children). attrs: id, text, desc, hint, b:[x1,y1,x2,y2], flags, draw. */
function el(cls, attrs = {}, children = []) {
  return { cls, ...attrs, children };
}

const statusBar = (dark) => el('android.view.View', { id: 'android:id/statusBarBackground', b: [0, 0, W, 63], draw: { k: 'status', dark } });

// ---------- Views: login ----------
const login = el('android.widget.FrameLayout', { b: [0, 0, W, H], draw: { k: 'bg', c: '#ffffff' } }, [
  statusBar(false),
  el('android.widget.LinearLayout', { id: 'root', b: [0, 63, W, H] }, [
    el('android.widget.ImageView', { id: 'logo', desc: 'Shop logo', b: [440, 240, 640, 440], draw: { k: 'circle', c: '#6750A4', t: 'S' } }),
    el('android.widget.TextView', { id: 'title', text: 'Welcome back', b: [72, 520, 1008, 610], draw: { k: 'text', size: 64, w: 700 } }),
    el('android.widget.TextView', { id: 'subtitle', text: 'Sign in to continue shopping', b: [72, 625, 1008, 685], draw: { k: 'text', size: 40, c: '#6b6b6b' } }),
    el('android.widget.EditText', { id: 'email_input', desc: 'Email', hint: 'Email', flags: 'clickable focusable focused long-clickable', b: [72, 780, 1008, 920], draw: { k: 'input', focus: true } }),
    el('android.widget.EditText', { id: 'password_input', desc: 'Password', hint: 'Password', flags: 'clickable focusable password', b: [72, 960, 1008, 1100], draw: { k: 'input' } }),
    el('android.widget.CheckBox', { id: 'remember_me', text: 'Remember me', flags: 'clickable checkable checked', b: [72, 1140, 560, 1220], draw: { k: 'checkbox', on: true } }),
    el('android.widget.TextView', { id: 'forgot_password', text: 'Forgot password?', flags: 'clickable', b: [640, 1140, 1008, 1220], draw: { k: 'text', size: 40, c: '#6750A4', align: 'right' } }),
    el('android.widget.Button', { id: 'login_button', flags: 'clickable focusable', b: [72, 1290, 1008, 1430], draw: { k: 'button', c: '#6750A4' } }, [
      el('android.widget.TextView', { text: 'Sign in', b: [420, 1330, 660, 1390], draw: { k: 'text', size: 44, w: 600, c: '#ffffff', align: 'center' } }),
    ]),
    el('android.widget.Button', { id: 'google_button', text: 'Continue with Google', flags: 'clickable focusable', b: [72, 1470, 1008, 1610], draw: { k: 'outline' } }),
    el('android.widget.TextView', { id: 'signup_link', text: 'New here? Create an account', flags: 'clickable', b: [72, 2180, 1008, 2260], draw: { k: 'text', size: 40, c: '#6750A4', align: 'center' } }),
  ]),
]);

// ---------- Views: long settings list ----------
const settingsRows = [];
let y = 231;
const sections = [
  ['General', [['Language', 'English (US)'], ['Dark theme', null, true], ['Notifications', 'Orders, promos', null], ['Sounds', null, false]]],
  ['Account', [['Profile', 'Name, photo'], ['Addresses', '3 saved'], ['Payment methods', 'Visa ending 4242'], ['Two-step verification', null, true]]],
  ['Orders', [['Auto-reorder', null, false], ['Delivery instructions', 'Leave at the door'], ['Receipts by email', null, true], ['Order history', 'Last 90 days']]],
  ['About', [['Version', '4.12.0 (4120)'], ['Licenses', null], ['Privacy policy', null]]],
];
for (const [section, rows] of sections) {
  settingsRows.push(el('android.widget.TextView', { id: 'section_title', text: section, b: [48, y + 30, 1032, y + 90], draw: { k: 'text', size: 34, w: 700, c: '#6750A4' } }));
  y += 100;
  for (const [title, summary, toggle] of rows) {
    const top = y;
    const kids = [el('android.widget.TextView', { id: 'title', text: title, b: [48, top + (summary ? 30 : 52), 820, top + (summary ? 86 : 108)], draw: { k: 'text', size: 44 } })];
    if (summary) kids.push(el('android.widget.TextView', { id: 'summary', text: summary, b: [48, top + 92, 820, top + 140], draw: { k: 'text', size: 36, c: '#6b6b6b' } }));
    if (toggle !== undefined && toggle !== null) {
      kids.push(el('android.widget.Switch', { id: 'switch_widget', flags: `checkable${toggle ? ' checked' : ''}`, b: [880, top + 50, 1032, top + 110], draw: { k: 'switch', on: toggle } }));
    }
    settingsRows.push(el('android.widget.LinearLayout', { flags: 'clickable focusable', b: [0, top, W, top + 160], draw: { k: 'row' } }, kids));
    y += 160;
  }
}
const settings = el('android.widget.FrameLayout', { b: [0, 0, W, H], draw: { k: 'bg', c: '#fdfbff' } }, [
  statusBar(false),
  el('android.widget.LinearLayout', { id: 'settings_root', b: [0, 63, W, H] }, [
    el('android.view.ViewGroup', { id: 'toolbar', b: [0, 63, W, 231], draw: { k: 'toolbar' } }, [
      el('android.widget.ImageButton', { desc: 'Navigate up', flags: 'clickable focusable', b: [12, 87, 132, 207], draw: { k: 'icon', t: '←' } }),
      el('android.widget.TextView', { text: 'Settings', b: [160, 112, 700, 182], draw: { k: 'text', size: 56, w: 600 } }),
    ]),
    el('androidx.recyclerview.widget.RecyclerView', { id: 'settings_list', flags: 'scrollable focusable', b: [0, 231, W, H] }, settingsRows.filter((r) => r.b[1] < H).map((r) => ({ ...r, b: [r.b[0], r.b[1], r.b[2], Math.min(r.b[3], H)] }))),
  ]),
]);

// ---------- Jetpack Compose: dark dashboard (ids are testTags) ----------
const order = (i, name, status, price, top) =>
  el('android.view.View', { id: `order_card_${i}`, flags: 'clickable focusable', b: [48, top, 1032, top + 230], draw: { k: 'card', c: '#24232a' } }, [
    el('android.widget.TextView', { text: name, b: [96, top + 40, 760, top + 100], draw: { k: 'text', size: 44, w: 600, c: '#ecebf2' } }),
    el('android.widget.TextView', { text: status, b: [96, top + 120, 600, top + 175], draw: { k: 'text', size: 36, c: status === 'Delivered' ? '#7ee2a8' : '#f5c26b' } }),
    el('android.widget.TextView', { text: price, b: [700, top + 80, 984, top + 140], draw: { k: 'text', size: 42, w: 600, c: '#ecebf2', align: 'right' } }),
  ]);
const navItem = (i, label, x, selected) =>
  el('android.view.View', { id: `nav_${label.toLowerCase()}`, desc: label, flags: `clickable focusable${selected ? ' selected' : ''}`, b: [x, 2190, x + 270, 2370], draw: { k: 'nav', t: label, on: selected } });
const compose = el('android.widget.FrameLayout', { b: [0, 0, W, H], draw: { k: 'bg', c: '#141318' } }, [
  statusBar(true),
  el('androidx.compose.ui.platform.ComposeView', { b: [0, 63, W, H] }, [
    el('android.view.View', { id: 'home_screen', b: [0, 63, W, H] }, [
      el('android.widget.TextView', { id: 'greeting', text: 'Good morning', b: [48, 140, 800, 220], draw: { k: 'text', size: 60, w: 700, c: '#ecebf2' } }),
      el('android.view.View', { id: 'avatar', desc: 'Profile', flags: 'clickable', b: [904, 128, 1032, 256], draw: { k: 'circle', c: '#d0bcff', t: 'A', tc: '#381e72' } }),
      el('android.view.View', { id: 'balance_card', flags: 'clickable', b: [48, 300, 1032, 640], draw: { k: 'card', c: '#4f378b' } }, [
        el('android.widget.TextView', { text: 'Wallet balance', b: [96, 350, 700, 410], draw: { k: 'text', size: 38, c: '#e8def8' } }),
        el('android.widget.TextView', { id: 'balance_amount', text: 'Rp 2.450.000', b: [96, 430, 900, 530], draw: { k: 'text', size: 78, w: 700, c: '#ffffff' } }),
      ]),
      el('android.widget.Button', { id: 'action_topup', text: 'Top up', flags: 'clickable focusable', b: [48, 690, 354, 830], draw: { k: 'pill', c: '#2b2930', tc: '#d0bcff' } }),
      el('android.widget.Button', { id: 'action_transfer', text: 'Transfer', flags: 'clickable focusable', b: [387, 690, 693, 830], draw: { k: 'pill', c: '#2b2930', tc: '#d0bcff' } }),
      el('android.widget.Button', { id: 'action_history', text: 'History', flags: 'clickable focusable', b: [726, 690, 1032, 830], draw: { k: 'pill', c: '#2b2930', tc: '#d0bcff' } }),
      el('android.widget.TextView', { text: 'Recent orders', b: [48, 900, 700, 970], draw: { k: 'text', size: 46, w: 600, c: '#ecebf2' } }),
      el('android.view.View', { id: 'orders_list', flags: 'scrollable', b: [0, 1000, W, 2170] }, [
        order(1, 'Order #1042 · 3 items', 'Delivered', 'Rp 184.000', 1010),
        order(2, 'Order #1041 · 1 item', 'On the way', 'Rp 62.500', 1270),
        order(3, 'Order #1039 · 5 items', 'Delivered', 'Rp 310.000', 1530),
        order(4, 'Order #1036 · 2 items', 'Delivered', 'Rp 98.000', 1790),
      ]),
      el('android.widget.Button', { id: 'new_order_fab', desc: 'New order', flags: 'clickable focusable', b: [856, 1960, 1032, 2136], draw: { k: 'fab', c: '#d0bcff', t: '+' } }),
      el('android.view.View', { id: 'bottom_nav', b: [0, 2170, W, H], draw: { k: 'bg', c: '#211f26' } }, [
        navItem(0, 'Home', 0, true),
        navItem(1, 'Orders', 270, false),
        navItem(2, 'Catalog', 540, false),
        navItem(3, 'Account', 810, false),
      ]),
    ]),
  ]),
]);

// ---------- iOS: SwiftUI account screen, as Device Hub's accessibility tree ----------
// Classes are AX roles; the preview runs them through the real axToHierarchy.
const ax = (role, attrs = {}, children = []) => ({ cls: role, ...attrs, children });
const tab = (i, t, on) => ax('AXButton', { desc: `${t}\nTab ${i + 1} of 4`, flags: on ? 'selected' : '', b: [i * 270, 2230, i * 270 + 270, 2400], draw: { k: 'nav', t, on, ios: true } });
const iosAccount = ax('Screen', { b: [0, 0, W, H], draw: { k: 'bg', c: '#f2f2f7' } }, [
  ax('AXHeading', { desc: 'Account', b: [48, 170, 700, 270], draw: { k: 'text', size: 88, w: 700, c: '#000000' } }),
  ax('AXTextField', { id: 'search_field', desc: 'Search settings', b: [48, 300, 1032, 410], draw: { k: 'input', ios: true, hint: 'Search settings' } }),
  ax('AXButton', { id: 'profile_card', desc: 'Alex Rivera\nalex@example.com\nEdit profile', b: [48, 460, 1032, 680], draw: { k: 'card', c: '#ffffff' } }, []),
  ax('AXStaticText', { desc: 'Alex Rivera', b: [260, 500, 900, 570], draw: { k: 'text', size: 52, w: 600, c: '#000000' } }),
  ax('AXImage', { desc: 'Profile photo', b: [84, 495, 234, 645], draw: { k: 'circle', c: '#007aff', t: 'A' } }),
  ax('AXStaticText', { desc: 'alex@example.com', b: [260, 580, 900, 640], draw: { k: 'text', size: 40, c: '#8e8e93' } }),
  ax('AXStaticText', { desc: 'NOTIFICATIONS', b: [84, 740, 700, 800], draw: { k: 'text', size: 34, c: '#8e8e93' } }),
  ax('AXGroup', { b: [48, 810, 1032, 1150], draw: { k: 'card', c: '#ffffff' } }, [
    ax('AXCheckBox', { id: 'order_updates_toggle', subrole: 'AXSwitch', title: 'Order updates', value: '1', b: [48, 810, 1032, 980], draw: { k: 'row' } }, []),
    ax('AXCheckBox', { id: 'promotions_toggle', subrole: 'AXSwitch', title: 'Promotions', value: '0', b: [48, 980, 1032, 1150] }, []),
  ]),
  ax('AXStaticText', { desc: 'Order updates', b: [96, 860, 700, 930], draw: { k: 'text', size: 46, c: '#000000' } }),
  ax('AXStaticText', { desc: 'Promotions', b: [96, 1030, 700, 1100], draw: { k: 'text', size: 46, c: '#000000' } }),
  ax('AXImage', { b: [850, 865, 990, 925], draw: { k: 'switch', on: true, ios: true } }),
  ax('AXImage', { b: [850, 1035, 990, 1095], draw: { k: 'switch', on: false, ios: true } }),
  ax('AXButton', { id: 'sign_out_button', desc: 'Sign out', b: [48, 1230, 1032, 1360], draw: { k: 'card', c: '#ffffff', t: 'Sign out', tc: '#ff3b30' } }),
  ax('AXStaticText', { desc: 'Version 3.4.1 (812)', b: [48, 1400, 1032, 1460], draw: { k: 'text', size: 34, c: '#8e8e93', align: 'center' } }),
  ax('AXGroup', { b: [0, 2230, W, H], draw: { k: 'bg', c: '#f9f9f9' } }, []),
  tab(0, 'Home', false),
  tab(1, 'Orders', false),
  tab(2, 'Cart', false),
  tab(3, 'Account', true),
]);

const emulators = [
  { serial: 'emulator-5554', label: 'Login 1 (emulator)', group: 'Emulators' },
  { serial: 'emulator-5558', label: 'Galaxy S21 FE (emulator)', group: 'Emulators' },
  { serial: 'ios:FDE04B9F', label: 'iPhone 17 (iOS 26.5)', group: 'iOS Simulators' },
  { serial: 'R5CR30ABCDE', label: 'SM S921B', group: 'Devices' },
];

export const screens = {
  login: { tree: login, activity: 'com.example.shop/.auth.LoginActivity', layout: 'app/src/main/res/layout/activity_login.xml', code: 'app/src/main/java/com/example/shop/auth/LoginActivity.kt' },
  settings: { tree: settings, activity: 'com.example.shop/.settings.SettingsActivity', layout: 'app/src/main/res/layout/item_setting.xml', code: 'app/src/main/java/com/example/shop/settings/SettingsAdapter.kt' },
  ios: { tree: iosAccount, platform: 'ios', heading: 'iPhone 17 (iOS 26.5)', code: 'ios/Shop/Account/AccountView.swift' },
  compose: { tree: compose, activity: 'com.example.shop/.MainActivity', compose: 'app/src/main/java/com/example/shop/home/HomeScreen.kt' },
};

/** Preview cases: which screen to show, which devices to list, and what state to start in. */
export const cases = [
  { id: 'login', title: 'Views · Login', screen: 'login', devices: emulators, selected: 'emulator-5558' },
  { id: 'picked', title: 'Views · 3 picks with notes', screen: 'login', devices: emulators, selected: 'emulator-5558',
    picks: [['email_input', 'placeholder should say "Work email"'], ['login_button', 'use the outlined style'], ['forgot_password', '']] },
  { id: 'settings', title: 'Views · Long settings list', screen: 'settings', devices: emulators, selected: 'emulator-5554', picks: [['switch_widget#2', 'off by default']] },
  { id: 'compose', title: 'Compose · Dark dashboard', screen: 'compose', devices: emulators, selected: 'emulator-5558', picks: [['balance_card', ''], ['action_transfer', 'hide for new users']] },
  { id: 'ios', title: 'iOS · SwiftUI account (Device Hub)', screen: 'ios', devices: emulators, selected: 'ios:FDE04B9F',
    picks: [['promotions_toggle', 'should default to off'], ['profile_card', '']] },
  { id: 'ios-area', title: 'iOS · Drag-selected card', screen: 'ios', devices: emulators, selected: 'ios:FDE04B9F',
    drags: [[[30, 790, 1050, 1170], 'group these under one header']] },
  { id: 'ios-no-window', title: 'State · iOS: Device Hub not showing it', devices: emulators, selected: 'ios:FDE04B9F',
    empty: ['Show iPhone 17 in Device Hub', 'AgentSee reads the iOS screen from the window that shows it. Open Device Hub (Xcode › Open Developer Tool) and show <b>iPhone 17</b> in a window, then press Recapture.'],
    status: ['No Device Hub window is showing iPhone 17.', 'error'] },
  { id: 'capturing', title: 'State · Recapturing (same device)', screen: 'login', devices: emulators, selected: 'emulator-5558', busy: 'Capturing…' },
  { id: 'first-capture', title: 'State · First capture (loading)', screen: 'login', devices: emulators, selected: 'emulator-5558', hold: true },
  { id: 'loading', title: 'State · Looking for devices', devices: emulators, loading: true },
  { id: 'no-device', title: 'State · No device', devices: [], empty: ['No device connected', 'Start an emulator or connect a device with USB debugging on, then press Recapture.'], status: ['No device', 'error'] },
  { id: 'unauthorized', title: 'State · Unauthorized device', devices: [{ serial: 'R5CR30ABCDE', label: 'SM S921B', group: 'Devices', disabled: 'unauthorized: accept the USB debugging prompt on the device' }],
    empty: ['Allow USB debugging', 'Unlock the device and accept the <b>Allow USB debugging?</b> prompt, then press Recapture.'], status: ['Device not authorized', 'error'] },
  { id: 'adb-missing', title: 'State · adb not found', devices: [], empty: ['adb not found', 'Install Android SDK platform-tools, or set <code>agentsee.adbPath</code> in Settings.'], status: ['adb not found', 'error'] },
  { id: 'capture-error', title: 'State · Capture failed', devices: emulators, selected: 'emulator-5554',
    status: ['uiautomator dump returned no hierarchy. The screen may be animating; try again.', 'error'] },
];

export const size = { W, H };
