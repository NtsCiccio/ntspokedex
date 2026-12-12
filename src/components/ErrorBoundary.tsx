import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import i18n from "@/i18n";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // the fallback screen hides the cause: keep it in the console for a bug report
    console.error("uncaught render error", error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background p-8 text-center">
        <p className="text-sm font-medium">{i18n.t("error_title")}</p>
        <p className="text-xs text-muted-foreground">{i18n.t("error_hint")}</p>
        <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
          {i18n.t("retry")}
        </Button>
      </div>
    );
  }
}
