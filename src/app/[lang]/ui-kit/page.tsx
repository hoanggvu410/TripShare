import { notFound } from "next/navigation";
import {
  CalendarDays,
  Landmark,
  MapPinned,
  MoreHorizontal,
  Plane,
  Plus,
  ReceiptText,
  Route,
  Users,
  WalletCards,
} from "lucide-react";

import { ExpenseItem } from "@/modules/expenses/ui/expense-item";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { ItineraryItem } from "@/modules/planning/ui/itinerary-item";
import { SummaryCard } from "@/modules/trips/ui/summary-card";
import { TripHeader } from "@/modules/trips/ui/trip-header";
import { TripTabs } from "@/modules/trips/ui/trip-tabs";
import { Avatar, AvatarStack } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/ui/sheet";
import { uiPreviewUser } from "@/shared/ui/__fixtures__/ui-preview";

export const dynamic = "force-dynamic";

const people = [
  { name: "Hoang Nguyen" },
  { name: "Minh Le" },
  { name: "Lan Tran" },
  { name: "Duc Pham" },
  { name: "Anh Nguyen" },
  { name: "Mai Pham" },
];

const tabs = [
  { value: "overview", label: "Overview", href: "#overview" },
  { value: "plan", label: "Plan", href: "#plan", count: 7 },
  { value: "expenses", label: "Expenses", href: "#expenses" },
  { value: "members", label: "Members", href: "#members", count: 5 },
];

/** Một khối mục trong trang mẫu giao diện. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      className="scroll-mt-24 py-10"
      aria-labelledby={title.toLowerCase().replaceAll(" ", "-")}
    >
      <h2
        id={title.toLowerCase().replaceAll(" ", "-")}
        className="mb-6 text-2xl font-bold tracking-tight"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Trang mẫu giao diện (chỉ có khi phát triển). */
export default function UIKitPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <>
      <GlobalNavbar
        activeHref="/trips/japan-spring-2027"
        newTripHref="#buttons"
        profileHref="#avatars"
        user={uiPreviewUser}
      />
      <PageContainer as="main" className="pb-24">
        <div className="border-b border-border py-12">
          <Badge variant="primary">Development only</Badge>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight sm:text-6xl">
            TripShare UI kit
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
            Approved color tokens and the reusable foundation shared by private Trip and community
            experiences.
          </p>
        </div>

        <Section title="Approved palette">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Background", "bg-background"],
              ["Surface", "bg-surface"],
              ["Deep Ocean", "bg-primary-fill text-primary-foreground"],
              ["Deep Ocean hover", "bg-primary-fill-hover text-primary-foreground"],
              ["Vista Blue", "bg-vista text-foreground"],
              ["Sand Dollar", "bg-sand-dollar text-foreground"],
              ["Crab", "bg-crab text-board"],
              ["Butterscotch", "bg-yellow text-board"],
              ["Text", "bg-foreground text-background"],
              ["Border", "bg-border text-foreground"],
              ["Paper raised (ticket stub)", "bg-surface-raised text-foreground"],
              ["Stamp", "bg-stamp text-primary-foreground"],
              ["Board", "bg-board text-board-foreground"],
              ["Board raised", "bg-board-raised text-board-accent"],
            ].map(([label, classes]) => (
              <div
                key={label}
                className={`rounded-card border border-border p-5 shadow-xs ${classes}`}
              >
                <span className="text-sm font-semibold">{label}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="accent">Accent</Button>
            <Button variant="destructive">Destructive</Button>
            <Button variant="link">Link button</Button>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button size="sm">Small</Button>
            <Button>Default</Button>
            <Button size="lg">Large</Button>
            <Button size="icon-sm" variant="secondary" aria-label="Small icon button">
              <MoreHorizontal aria-hidden="true" />
            </Button>
            <Button size="icon" variant="primary" aria-label="Add item">
              <Plus aria-hidden="true" />
            </Button>
            <Button disabled>Disabled</Button>
          </div>
        </Section>

        <Section title="Cards">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(["default", "elevated", "muted", "interactive", "dashed"] as const).map((variant) => (
              <Card key={variant} variant={variant}>
                <CardHeader>
                  <CardTitle className="capitalize">{variant} card</CardTitle>
                  <CardDescription>
                    Reusable surface treatment with semantic tokens.
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-sm">
                  Compose page content without page-local visual values.
                </CardContent>
                <CardFooter>
                  <Button size="sm" variant="secondary">
                    Action
                  </Button>
                </CardFooter>
              </Card>
            ))}
            <Card variant="hero">
              <CardHeader>
                <CardTitle>Hero card</CardTitle>
                <p className="text-sm text-primary-foreground/75">High-emphasis Trip context.</p>
              </CardHeader>
              <CardFooter>
                <Button size="sm" variant="accent">
                  View Trip
                </Button>
              </CardFooter>
            </Card>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Card padding="sm">Small padding</Card>
            <Card padding="default">Default padding</Card>
            <Card padding="lg">Large padding</Card>
          </div>
        </Section>

        <Section title="Inputs and badges">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <div className="grid gap-4">
                <label className="grid gap-2 text-sm font-semibold">
                  Destination
                  <Input placeholder="Where do you want to go?" />
                </label>
                <label className="grid gap-2 text-sm font-semibold">
                  Validation state
                  <Input
                    defaultValue=""
                    placeholder="Trip name"
                    invalid
                    aria-describedby="trip-name-error"
                  />
                  <span id="trip-name-error" className="text-xs font-medium text-coral">
                    Enter a trip name.
                  </span>
                </label>
                <Input disabled placeholder="Disabled input" />
              </div>
            </Card>
            <Card>
              <div className="flex flex-wrap gap-3">
                <Badge>Neutral</Badge>
                <Badge variant="primary">Active planning</Badge>
                <Badge variant="coral">Needs attention</Badge>
                <Badge variant="yellow">Owner</Badge>
                <Badge variant="outline">Read only</Badge>
                <Badge variant="confirmed">Confirmed</Badge>
                <Badge variant="voting">Voting 2 of 4</Badge>
              </div>
            </Card>
          </div>
        </Section>

        <Section title="Avatars">
          <Card className="flex flex-wrap items-center gap-6">
            <Avatar name="Hoang Nguyen" size="sm" />
            <Avatar name="Minh Le" />
            <Avatar name="Lan Tran" size="lg" />
            <Avatar name="Duc Pham" size="xl" />
            <AvatarStack people={people} max={4} />
          </Card>
        </Section>

        <Section title="Overlays">
          <div className="flex flex-wrap gap-3">
            <Dialog>
              <DialogTrigger asChild>
                <Button>Open dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add a place</DialogTitle>
                  <DialogDescription>
                    Add details now; itinerary placement can happen later.
                  </DialogDescription>
                </DialogHeader>
                <label className="grid gap-2 text-sm font-semibold">
                  Place name
                  <Input placeholder="Tsukiji Outer Market" autoFocus />
                </label>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="secondary">Cancel</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button>Save place</Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">Open drawer</Button>
              </SheetTrigger>
              <SheetContent side="right">
                <SheetHeader>
                  <SheetTitle>Place details</SheetTitle>
                  <SheetDescription>
                    Context stays beside the Plan on larger screens.
                  </SheetDescription>
                </SheetHeader>
                <Card variant="muted">
                  <CardTitle>Tsukiji Outer Market</CardTitle>
                  <CardDescription className="mt-2">Food market · Chuo City, Tokyo</CardDescription>
                </Card>
                <SheetFooter>
                  <SheetClose asChild>
                    <Button>Done</Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>

            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">Open left sheet</Button>
              </SheetTrigger>
              <SheetContent side="left">
                <SheetHeader>
                  <SheetTitle>Navigation sheet</SheetTitle>
                  <SheetDescription>
                    Left-side treatment for compact global navigation.
                  </SheetDescription>
                </SheetHeader>
                <SheetFooter>
                  <SheetClose asChild>
                    <Button>Done</Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>

            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">Open bottom sheet</Button>
              </SheetTrigger>
              <SheetContent side="bottom">
                <SheetHeader>
                  <SheetTitle>Mobile action sheet</SheetTitle>
                  <SheetDescription>
                    Bottom treatment for narrow-screen contextual actions.
                  </SheetDescription>
                </SheetHeader>
                <SheetFooter className="sm:flex-row sm:justify-end">
                  <SheetClose asChild>
                    <Button>Done</Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>
        </Section>

        <Section title="Trip shell">
          <Card padding="none" className="overflow-hidden">
            <div className="px-5 sm:px-6">
              <TripHeader
                title="Japan Spring 2027"
                destination="Tokyo, Kyoto and Osaka"
                dateRange="10–17 Mar 2027"
                status="Active planning"
                members={people}
                canShare
                showMore
              />
              <TripTabs items={tabs} activeValue="plan" />
            </div>
          </Card>
        </Section>

        <Section title="Summary cards">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard
              label="Active trips"
              value="4"
              helper="Across two destinations"
              icon={MapPinned}
            />
            <SummaryCard
              label="Your balance"
              value="+₫1.25m"
              helper="You are owed overall"
              icon={WalletCards}
              tone="primary"
            />
            <SummaryCard
              label="Open items"
              value="3"
              helper="Need group review"
              icon={ReceiptText}
              tone="coral"
            />
            <SummaryCard
              label="Days left"
              value="17"
              helper="Until departure"
              icon={CalendarDays}
              tone="yellow"
            />
          </div>
        </Section>

        <Section title="Itinerary items">
          <div className="grid gap-3">
            <ItineraryItem
              time="08:00"
              period="Morning"
              title="Tsukiji Outer Market"
              category="Food & Market"
              duration="2h duration"
              metadata="Explore famous fresh sushi stalls and seafood auction area."
              icon={Landmark}
              canDrag
            />
            <ItineraryItem
              time="11:00"
              period="Morning"
              title="Sensō-ji Temple"
              category="Culture"
              duration="1.5h duration"
              metadata="Historic Buddhist temple in Asakusa."
              icon={Route}
              selected
              canDrag
            />
            <ItineraryItem
              time="15:40"
              title="Arrive in Tokyo"
              category="Transport"
              metadata="Narita Express to Shinjuku"
              icon={Plane}
              readOnly
            />
          </div>
        </Section>

        <Section title="Expense items">
          <Card padding="none" className="overflow-hidden">
            <ExpenseItem
              title="Kyoto Hotel"
              category="Lodging"
              date="12 Mar 2027"
              paidBy="Hoang"
              amount="7,200,000"
              currency="VND"
              splitSummary="Split equally (4)"
              balanceLabel="You lent 5,400,000 VND"
              balanceTone="positive"
              canEdit
            />
            <ExpenseItem
              title="Shinkansen Tickets"
              category="Transit"
              date="11 Mar 2027"
              paidBy="Minh"
              amount="5,600,000"
              currency="VND"
              splitSummary="Split equally (4)"
              balanceLabel="You owe 1,400,000 VND"
              balanceTone="negative"
            />
            <ExpenseItem
              title="Dinner in Gion"
              category="Dining"
              date="12 Mar 2027"
              paidBy="Lan"
              amount="3,200,000"
              currency="VND"
              splitSummary="Custom split"
            />
          </Card>
        </Section>

        <Section title="Disabled and permission states">
          <Card
            variant="muted"
            className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <div className="flex items-center gap-2">
                <Users className="size-5 text-primary" aria-hidden="true" />
                <h3 className="font-bold">Plan is read only</h3>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                You can view this Plan and comment, but itinerary editing is disabled.
              </p>
            </div>
            <Button disabled>Add place</Button>
          </Card>
        </Section>
      </PageContainer>
    </>
  );
}
