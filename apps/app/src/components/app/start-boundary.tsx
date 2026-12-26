/**
 * Catches what fails above the router's own error page (CR-225): a start-up
 * file that did not download would otherwise leave a blank page. The browser
 * keeps a failed file for the tab, so the way on is a reload.
 */
import { Button, ErrorPage } from "@ce/ui";
import { Component, type ReactNode } from "react";
import { t } from "../../messages/index.ts";

export class StartBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="ce-app-center">
        <ErrorPage
          code={t("start.unreachable.code")}
          title={t("start.failed.title")}
          text={t("start.failed.text")}
          actions={
            <Button
              variant="primary"
              onClick={() => {
                window.location.reload();
              }}
            >
              {t("start.reload")}
            </Button>
          }
        />
      </main>
    );
  }
}
