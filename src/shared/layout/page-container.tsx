import * as React from "react";

import { cn } from "@/shared/utils";

export interface PageContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  as?: "div" | "main" | "section";
}

/** Khung nội dung của trang. */
export function PageContainer({ as: Comp = "div", className, ...props }: PageContainerProps) {
  return (
    <Comp
      id={Comp === "main" ? "main-content" : undefined}
      className={cn("mx-auto w-full max-w-screen-xl px-4 sm:px-6 xl:px-10", className)}
      {...props}
    />
  );
}
