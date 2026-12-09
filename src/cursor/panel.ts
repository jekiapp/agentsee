import * as vscode from 'vscode';
import { html } from '../core/page';
import { FromWebview, PickerMessages } from '../core/protocol';

/** The picker, living in the AgentSee side bar tab. */
export class PickerView extends PickerMessages implements vscode.WebviewViewProvider {
  static readonly id = 'agentsee.picker';
  private view: vscode.WebviewView | undefined;

  constructor(
    private readonly onMessage: (msg: FromWebview) => void,
    private readonly onClosed: () => void,
  ) {
    super((msg) => void this.view?.webview.postMessage(msg));
  }

  /** Called by the editor the first time the tab is shown. */
  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.onDidReceiveMessage(this.onMessage);
    view.onDidDispose(() => {
      this.view = undefined;
      this.onClosed();
    });
    view.webview.html = html({ cspSource: view.webview.cspSource });
  }

  /** Whether the page has been created; if not, showing the tab creates it and it captures on load. */
  get open(): boolean {
    return this.view !== undefined;
  }
}
