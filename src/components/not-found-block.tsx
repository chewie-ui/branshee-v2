import type { ReactNode } from "react";

/** « 404 » dont le zéro est une boussole, une phrase, et où aller ensuite. */
export function NotFoundBlock({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center">
      <p className="flex items-center gap-3 text-[7rem] leading-none font-bold tracking-tighter sm:gap-5 sm:text-[11rem]" role="img" aria-label="404">
        <span aria-hidden="true">4</span>
        <svg viewBox="0 0 100 100" className="size-28 rounded-[30px] bg-accent text-accent-foreground sm:size-44 sm:rounded-[46px]" fill="none" aria-hidden="true">
          <circle cx="50" cy="50" r="30" stroke="currentColor" strokeWidth="6" />
          <g data-needle>
            <path d="M62 38 55 55 38 62 45 45Z" fill="currentColor" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
          </g>
        </svg>
        <span aria-hidden="true">4</span>
      </p>
      <h1 className="mt-10 text-3xl font-bold tracking-tight text-balance sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-md text-lg text-balance text-muted">{text}</p>
      <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">{children}</div>
    </div>
  );
}
