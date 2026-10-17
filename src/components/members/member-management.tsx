import * as React from "react";
import Link from "next/link";
import {
  Crown,
  Info,
  Link2,
  LockKeyhole,
  MailPlus,
  Search,
  ShieldCheck,
  Trash2,
  UserRoundCheck,
  UsersRound,
} from "lucide-react";

import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  type MemberAvatarTone,
  type TripMemberRecordMock,
  type TripMemberRole,
  type TripMembersMock,
  type TripPlanMode,
} from "@/mocks/trip-members";

const avatarToneClasses: Record<MemberAvatarTone, string> = {
  primary: "border-primary-soft bg-primary text-primary-foreground",
  yellow: "border-yellow-soft bg-yellow text-foreground",
  coral: "border-coral-soft bg-coral text-[#202940]",
  neutral: "border-surface-muted bg-muted-foreground text-white",
};

export type MemberRoleFilter = "all" | "owner" | "member";

export interface MemberFilterOption {
  value: MemberRoleFilter;
  label: string;
  count: number;
  href: string;
}

function formatJoinedAt(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

export interface InviteMemberDialogProps extends React.HTMLAttributes<HTMLDivElement> {
  tripName: string;
  triggerLabel?: string;
  triggerVariant?: "primary" | "secondary";
  triggerClassName?: string;
}

export function InviteMemberDialog({
  tripName,
  triggerLabel = "Invite members",
  triggerVariant = "primary",
  triggerClassName,
  className,
  ...props
}: InviteMemberDialogProps) {
  return (
    <div className={className} {...props}>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant={triggerVariant} className={triggerClassName}>
            <MailPlus aria-hidden="true" />
            {triggerLabel}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite companions</DialogTitle>
            <DialogDescription>
              Create a time-limited invitation link for {tripName}. Signed-in people can use it to
              join.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="rounded-card border border-primary/15 bg-primary-soft p-4 text-sm leading-6 text-primary-hover">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <p>
                  The link can be used by multiple people before it expires; it is not tied to one
                  email address.
                </p>
              </div>
            </div>
            <label className="grid gap-1.5 text-sm font-semibold" htmlFor="invite-note">
              Message (optional)
              <Input id="invite-note" placeholder="Write a note for your companions" />
            </label>
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary" type="button">
                Cancel
              </Button>
            </DialogClose>
            <Button type="button" disabled title="This action is unavailable in the preview">
              Create invitation link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export interface RemoveMemberDialogProps extends React.HTMLAttributes<HTMLDivElement> {
  member: TripMemberRecordMock;
}

export function RemoveMemberDialog({ member, className, ...props }: RemoveMemberDialogProps) {
  return (
    <div className={className} {...props}>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Remove ${member.name} from the trip`}>
            <Trash2 aria-hidden="true" />
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {member.name} from the trip?</DialogTitle>
            <DialogDescription>
              This person will lose access. Their past expenses and plan activity will be retained.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary" type="button">
                Cancel
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              type="button"
              disabled
              title="This action is unavailable in the preview"
            >
              Remove member
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export interface MemberCardProps extends React.HTMLAttributes<HTMLLIElement> {
  member: TripMemberRecordMock;
  currentUserId: string;
  viewerRole: TripMemberRole;
  planMode: TripPlanMode;
}

export function MemberCard({
  member,
  currentUserId,
  viewerRole,
  planMode,
  className,
  ...props
}: MemberCardProps) {
  const isCurrentUser = member.userId === currentUserId;
  const isOwner = member.role === "OWNER";
  const canRemove = viewerRole === "OWNER" && !isOwner;

  return (
    <li
      className={cn(
        "flex flex-col gap-4 rounded-card border border-border bg-surface p-4 shadow-xs transition-[border-color,box-shadow] hover:border-primary/30 hover:shadow-card sm:flex-row sm:items-center sm:p-5",
        className,
      )}
      {...props}
    >
      <Avatar
        name={member.name}
        size="xl"
        className={cn("size-14 text-base", avatarToneClasses[member.avatarTone])}
      />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-bold sm:text-lg">{member.name}</h3>
          {isCurrentUser ? <span className="text-sm text-muted-foreground">(You)</span> : null}
          <Badge variant={isOwner ? "yellow" : "neutral"}>
            {isOwner ? <Crown className="size-3" aria-hidden="true" /> : null}
            {isOwner ? "Owner" : "Member"}
          </Badge>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 text-primary">
            {isOwner ? (
              <ShieldCheck className="size-4" aria-hidden="true" />
            ) : (
              <UserRoundCheck className="size-4" aria-hidden="true" />
            )}
            {isOwner
              ? "Manage trip"
              : planMode === "EDIT"
                ? "Edit plan together"
                : "View plan only"}
          </span>
          <span aria-hidden="true">•</span>
          <span>Joined {formatJoinedAt(member.joinedAt)}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border pt-3 sm:justify-end sm:border-0 sm:pt-0">
        <Badge variant={isOwner ? "yellow" : planMode === "EDIT" ? "primary" : "outline"}>
          {isOwner ? "Owner" : planMode === "EDIT" ? "Can edit" : "View only"}
        </Badge>
        {canRemove ? (
          <RemoveMemberDialog member={member} />
        ) : (
          <LockKeyhole
            className="size-4 text-muted-foreground"
            aria-label="Cannot remove the owner"
          />
        )}
      </div>
    </li>
  );
}

export interface MembersToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  action: string;
  query: string;
  options: MemberFilterOption[];
  activeFilter: MemberRoleFilter;
}

export function MembersToolbar({
  action,
  query,
  options,
  activeFilter,
  className,
  ...props
}: MembersToolbarProps) {
  return (
    <Card
      padding="sm"
      className={cn("grid gap-4 lg:grid-cols-[minmax(14rem,1fr)_auto] lg:items-center", className)}
      {...props}
    >
      <form action={action} role="search" className="flex min-w-0 items-center gap-2">
        <label className="relative min-w-0 flex-1" htmlFor="member-search">
          <span className="sr-only">Find members by name</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="member-search"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Search by name"
            className="pl-9"
          />
        </label>
        {activeFilter !== "all" ? <input type="hidden" name="role" value={activeFilter} /> : null}
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      <nav aria-label="Filter members" className="min-w-0 overflow-x-auto">
        <div className="flex min-w-max items-center gap-2">
          {options.map((option) => {
            const selected = option.value === activeFilter;
            return (
              <Button key={option.value} asChild size="sm" variant={selected ? "primary" : "ghost"}>
                <Link href={option.href} aria-current={selected ? "true" : undefined}>
                  {option.label} ({option.count})
                </Link>
              </Button>
            );
          })}
        </div>
      </nav>
    </Card>
  );
}

export interface MemberListProps extends React.HTMLAttributes<HTMLElement> {
  members: TripMemberRecordMock[];
  currentUserId: string;
  viewerRole: TripMemberRole;
  planMode: TripPlanMode;
}

export function MemberList({
  members,
  currentUserId,
  viewerRole,
  planMode,
  className,
  ...props
}: MemberListProps) {
  return (
    <section className={cn("min-w-0", className)} aria-labelledby="member-list-heading" {...props}>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 id="member-list-heading" className="text-xl font-bold tracking-tight">
            Companions
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            People who can access this private trip.
          </p>
        </div>
        <Badge variant="outline">Viewing {members.length} people</Badge>
      </div>

      {members.length > 0 ? (
        <ul className="grid gap-4">
          {members.map((member) => (
            <MemberCard
              key={member.userId}
              member={member}
              currentUserId={currentUserId}
              viewerRole={viewerRole}
              planMode={planMode}
            />
          ))}
        </ul>
      ) : (
        <Card
          variant="dashed"
          className="flex min-h-56 flex-col items-center justify-center text-center"
        >
          <UsersRound className="size-8 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 text-lg font-semibold">No members found</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
            Try another name or role filter.
          </p>
        </Card>
      )}
    </section>
  );
}

export interface InviteLinkPanelProps extends React.HTMLAttributes<HTMLElement> {
  tripName: string;
  viewerRole: TripMemberRole;
}

export function InviteLinkPanel({
  tripName,
  viewerRole,
  className,
  ...props
}: InviteLinkPanelProps) {
  if (viewerRole !== "OWNER") return null;

  return (
    <Card className={className}>
      <section aria-labelledby="invite-link-heading" {...props}>
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
            <Link2 className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="invite-link-heading" className="font-bold">
              Invitation link
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Create a time-limited link. Multiple signed-in people can use it before it expires.
            </p>
          </div>
        </div>
        <InviteMemberDialog
          tripName={tripName}
          triggerLabel="Create invitation link"
          triggerVariant="secondary"
          triggerClassName="mt-5 w-full"
        />
      </section>
    </Card>
  );
}

export interface MemberPermissionHelpProps extends React.HTMLAttributes<HTMLElement> {
  planMode: TripPlanMode;
  viewerRole: TripMemberRole;
}

export function MemberPermissionHelp({
  planMode,
  viewerRole,
  className,
  ...props
}: MemberPermissionHelpProps) {
  return (
    <Card className={className}>
      <section aria-labelledby="member-permissions-heading" {...props}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-control bg-yellow-soft text-foreground">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <h2 id="member-permissions-heading" className="font-bold">
              Roles and access
            </h2>
          </div>
          <Badge variant={planMode === "EDIT" ? "primary" : "outline"}>
            Plan: {planMode === "EDIT" ? "collaborative editing" : "view-only"}
          </Badge>
        </div>

        <ul className="mt-5 grid gap-4 text-sm">
          <li className="flex gap-3">
            <Crown className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="font-semibold">Owner</p>
              <p className="mt-1 leading-5 text-muted-foreground">
                Manages trip details, invitations, members, and plan editing permissions.
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <UserRoundCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="font-semibold">Member</p>
              <p className="mt-1 leading-5 text-muted-foreground">
                Can help manage expenses. Plan editing permissions apply to the whole group.
              </p>
            </div>
          </li>
        </ul>

        {viewerRole === "OWNER" ? (
          <div className="mt-5 rounded-card border border-border bg-surface-muted p-4">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <p className="text-sm leading-5 text-muted-foreground">
                Cannot change plan editing permissions here right now.
              </p>
            </div>
            <Button className="mt-4 w-full" variant="outline" disabled>
              Change plan editing permissions
            </Button>
          </div>
        ) : null}
      </section>
    </Card>
  );
}

export interface MemberManagementProps extends React.HTMLAttributes<HTMLElement> {
  data: TripMembersMock;
  members: TripMemberRecordMock[];
  filterOptions: MemberFilterOption[];
  activeFilter: MemberRoleFilter;
  query: string;
  routeBase: `/trips/${string}`;
  tripName: string;
}

export function MemberManagement({
  data,
  members,
  filterOptions,
  activeFilter,
  query,
  routeBase,
  tripName,
  className,
  ...props
}: MemberManagementProps) {
  return (
    <section className={cn("mt-7", className)} aria-label="Manage trip members" {...props}>
      <Card
        className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between"
        padding="lg"
      >
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Trip members</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Manage people planning {tripName} together ({data.members.length} joined).
          </p>
        </div>
        {data.currentUserRole === "OWNER" ? (
          <InviteMemberDialog tripName={tripName} triggerClassName="w-full sm:w-auto" />
        ) : null}
      </Card>

      <div className="mt-7 grid grid-cols-1 gap-7 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="min-w-0">
          <MembersToolbar
            action={`${routeBase}/members`}
            query={query}
            options={filterOptions}
            activeFilter={activeFilter}
          />
          <MemberList
            members={members}
            currentUserId={data.currentUserId}
            viewerRole={data.currentUserRole}
            planMode={data.planMode}
            className="mt-6"
          />
        </div>

        <aside className="grid content-start gap-5" aria-label="Member access">
          <InviteLinkPanel tripName={tripName} viewerRole={data.currentUserRole} />
          <MemberPermissionHelp planMode={data.planMode} viewerRole={data.currentUserRole} />
        </aside>
      </div>
    </section>
  );
}
