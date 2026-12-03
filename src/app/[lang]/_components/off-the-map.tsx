import type { ReactNode } from "react";

/** UI-02 404 layout: a huge display headline with the coral "404" stamp. */
/** Khung giao diện trang không tìm thấy (404). */
export function OffTheMap({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid min-h-[60vh] max-w-4xl place-content-center py-10 text-center">
      <div className="relative">
        <h1 className="font-display text-[4.25rem] font-extrabold leading-[0.88] tracking-[-0.05em] sm:text-[8rem] lg:text-[10rem]">
          {title}
        </h1>
        <span
          aria-hidden="true"
          className="absolute -top-10 right-0 grid size-24 -rotate-12 place-items-center rounded-full border-4 border-stamp font-condensed text-2xl font-extrabold text-stamp motion-safe:animate-[stamp_.5s_.2s_both] sm:-right-6 sm:size-30 sm:text-[1.625rem]"
        >
          404
        </span>
        <p className="mx-auto mt-6 max-w-[40ch] text-lg text-secondary-foreground sm:text-[1.1875rem]">
          {description}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div>
      </div>
    </div>
  );
}
