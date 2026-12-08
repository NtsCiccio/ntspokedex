import { cn } from "cn";
import type { ReactNode } from "react";

interface Props {
  icon: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}

export function StateMessage({ icon, title, hint, action, className }: Props) {
  return (
    <div
      className={cn("flex flex-col items-center justify-center gap-3 p-12 text-center", className)}
    >
      {icon}
      <div>
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  );
}
