"use client";

import * as React from "react";
import Image from "next/image";
import { ArrowRight, Minus, Plus } from "lucide-react";

import { LANDING_DESTINATIONS } from "@/app/[lang]/(landing)/_components/landing-data";
import { landingAlt, landingMessages } from "@/app/[lang]/(landing)/_components/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { cn } from "@/shared/utils";

// Crew faces on the stub: the three avatar illustrations the app ships, then initials.
const CREW = [
  { initial: "M", avatar: "/avatars/avatar-01.svg" },
  { initial: "L", avatar: "/avatars/avatar-02.svg" },
  { initial: "H", avatar: "/avatars/avatar-03.svg" },
  { initial: "T", tone: "bg-primary-fill text-primary-foreground" },
  { initial: "A", tone: "bg-stamp text-primary-foreground" },
  { initial: "K", tone: "bg-board text-board-foreground" },
  { initial: "P", tone: "bg-primary-fill text-primary-foreground" },
  { initial: "N", tone: "bg-stamp text-primary-foreground" },
  { initial: "Q", tone: "bg-board text-board-foreground" },
  { initial: "V", tone: "bg-primary-fill text-primary-foreground" },
];

/** Ô tăng giảm số lượng bằng nút cộng trừ. */
function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  less,
  more,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  less: string;
  more: string;
}) {
  const id = React.useId();
  const button =
    "grid size-11 place-items-center rounded-control bg-foreground text-background transition-transform hover:opacity-85 active:scale-90 disabled:opacity-35 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="text-[0.8125rem] text-muted-foreground">
        {label}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        {/* Nút giảm số lượng */}
        <button
          type="button"
          className={button}
          aria-label={less}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          <Minus className="size-5" aria-hidden="true" />
        </button>
        <output aria-live="polite" className="font-condensed text-[2.375rem] font-extrabold">
          {value}
        </output>
        {/* Nút tăng số lượng */}
        <button
          type="button"
          className={button}
          aria-label={more}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          <Plus className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/**
 * The landing's one live thing: pick a destination on the ticket, set crew and nights, and the
 * departure board below shows that place's sample day one. Static content only.
 */
/** Vé tương tác trên landing: chọn điểm đến, số người, số đêm. */
export function TicketExperience({ intro }: { intro: React.ReactNode }) {
  const messages = useMessages(landingMessages);
  const t = messages.ticket;
  const [destinationId, setDestinationId] = React.useState(LANDING_DESTINATIONS[0].id);
  const [crew, setCrew] = React.useState(4);
  const [nights, setNights] = React.useState(3);
  const destination =
    LANDING_DESTINATIONS.find((item) => item.id === destinationId) ?? LANDING_DESTINATIONS[0];
  const voting = t.voting({ votes: Math.max(1, Math.ceil(crew / 2)), crew });

  return (
    <>
      {/* Khối vé chọn chuyến đi */}
      <section className="mx-auto grid w-full max-w-screen-xl items-center gap-10 px-4 pb-20 pt-4 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:pb-32 lg:pt-10 xl:px-10">
        {intro}
        <div className="min-w-0">
          <div className="grid rounded-card-lg bg-surface shadow-elevated motion-safe:animate-[ticket-in_.8s_.1s_both] sm:grid-cols-[minmax(0,1fr)_12.25rem] lg:-rotate-3">
            <div className="min-w-0">
              <div className="relative h-44 overflow-hidden rounded-t-card-lg sm:h-60 sm:rounded-tr-none">
                <Image
                  key={destination.id}
                  src={destination.image}
                  alt={landingAlt(messages, destination.image, destination.alt)}
                  fill
                  priority={destination.id === LANDING_DESTINATIONS[0].id}
                  sizes="(min-width: 1024px) 40vw, 100vw"
                  className="object-cover motion-safe:animate-[photo-in_.5s_both]"
                />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-3 px-5 pt-5 sm:px-6">
                <div className="min-w-0">
                  <p className="text-[0.8125rem] text-muted-foreground">{t.from}</p>
                  <p className="font-condensed text-4xl font-extrabold leading-[0.95] [overflow-wrap:anywhere] sm:text-[3.125rem]">
                    {destination.from}
                  </p>
                </div>
                <ArrowRight className="mb-1.5 size-7 text-crab" aria-hidden="true" />
                <div className="min-w-0 text-right">
                  <p className="text-[0.8125rem] text-muted-foreground">{t.to}</p>
                  <p className="font-condensed text-4xl font-extrabold leading-[0.95] [overflow-wrap:anywhere] sm:text-[3.125rem]">
                    {destination.name}
                  </p>
                </div>
              </div>
              <dl className="flex flex-wrap gap-x-8 gap-y-2 px-5 pb-6 pt-4 sm:px-6">
                <div>
                  <dt className="text-[0.8125rem] text-muted-foreground">{t.starterPlan}</dt>
                  <dd className="font-bold">{destination.planTitle}</dd>
                </div>
                <div>
                  <dt className="text-[0.8125rem] text-muted-foreground">{t.dayOne}</dt>
                  <dd className="font-bold">{t.stops(destination.stops.length)}</dd>
                </div>
              </dl>
            </div>
            <div className="relative flex gap-5 rounded-b-card-lg border-t-2 border-dashed border-border-strong bg-surface-raised p-5 sm:flex-col sm:justify-between sm:rounded-bl-none sm:rounded-tr-card-lg sm:border-l-2 sm:border-t-0">
              <span
                aria-hidden="true"
                className="absolute -left-3.5 -top-3.5 size-7 rounded-full bg-background max-sm:-top-3.5 max-sm:left-[-13px]"
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-3.5 -left-3.5 size-7 rounded-full bg-background max-sm:-top-3.5 max-sm:bottom-auto max-sm:left-auto max-sm:right-[-13px]"
              />
              <div className="flex-1">
                <Stepper
                  label={t.crew}
                  value={crew}
                  min={2}
                  max={10}
                  onChange={setCrew}
                  less={t.fewerFriend}
                  more={t.moreFriend}
                />
                <div className="mt-2.5 flex flex-wrap" aria-hidden="true">
                  {CREW.slice(0, crew).map((person, index) => (
                    <span
                      key={index}
                      className={cn(
                        "-mr-2 grid size-7 place-items-center overflow-hidden rounded-full text-[0.6875rem] font-extrabold ring-[3px] ring-surface-raised motion-safe:animate-[stamp_.25s_both]",
                        person.tone,
                      )}
                    >
                      {person.avatar ? (
                        <Image src={person.avatar} alt="" width={28} height={28} unoptimized />
                      ) : (
                        person.initial
                      )}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex-1">
                <Stepper
                  label={t.nights}
                  value={nights}
                  min={1}
                  max={7}
                  onChange={setNights}
                  less={t.fewerNight}
                  more={t.moreNight}
                />
              </div>
            </div>
          </div>
          <div className="mt-9">
            <p id="pick-destination" className="text-sm font-semibold text-secondary-foreground">
              {t.pick}
            </p>
            <div
              role="group"
              aria-labelledby="pick-destination"
              className="mt-2.5 flex flex-wrap gap-2"
            >
              {LANDING_DESTINATIONS.map((item) => {
                const selected = item.id === destination.id;
                return (
                  /* Nút chọn điểm đến */
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDestinationId(item.id)}
                    className={cn(
                      "min-h-10 rounded-full px-4 text-[0.9375rem] font-bold transition-[background-color,color,transform] hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transform-none",
                      selected
                        ? "bg-foreground text-background"
                        : "bg-surface-muted text-foreground",
                    )}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Khối bảng lịch trình mẫu */}
      <section
        id="board"
        aria-labelledby="board-heading"
        className="mx-auto w-full max-w-screen-xl px-4 pb-20 sm:px-6 lg:pb-32 xl:px-10"
      >
        <div className="rounded-card-lg bg-board px-5 py-7 text-board-foreground sm:p-14">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2
              id="board-heading"
              className="font-display text-[2.5rem] font-extrabold leading-[0.98] tracking-[-0.03em] sm:text-[4rem]"
            >
              {t.boardTitle}
            </h2>
            <p className="text-board-muted">
              {destination.from} → {destination.name} · {t.boardSummary({ crew, nights })}
            </p>
          </div>
          <p className="mt-3.5 max-w-[46ch] text-lg text-board-muted">{t.boardLead}</p>
          <ol className="mt-6">
            {destination.stops.map((item, index) => (
              <li
                key={`${destination.id}-${item.time}`}
                className="mt-2 grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-control bg-board-raised px-3.5 py-3 motion-safe:animate-[board-flip_.45s_both] sm:grid-cols-[5.75rem_minmax(0,1fr)_auto] sm:gap-x-[1.125rem] sm:px-[1.125rem] sm:py-3.5"
                style={{ animationDelay: `${index * 70}ms` }}
              >
                <span className="font-condensed text-2xl font-extrabold text-board-accent sm:text-[2rem]">
                  {item.time}
                </span>
                <span className="min-w-0">
                  <span className="block font-condensed text-[1.3125rem] font-extrabold leading-none sm:text-[1.625rem]">
                    {item.place}
                  </span>
                  <span className="mt-1 block text-[0.8125rem] text-board-muted">
                    {t.addedBy(item.addedBy)}
                  </span>
                </span>
                <span
                  className={cn(
                    "col-start-2 w-fit whitespace-nowrap rounded-full px-[0.6875rem] py-1 text-[0.8125rem] font-bold sm:col-start-auto",
                    item.confirmed
                      ? "bg-board-chip text-board-chip-foreground"
                      : "bg-yellow text-board",
                  )}
                >
                  {item.confirmed ? t.confirmed : voting}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
