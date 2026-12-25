"use client";

import * as React from "react";

import type {
  PublicCommentListDto,
  PublicPlanDetailDto,
  PublicPlanEngagementDto,
} from "@/modules/community/domain/dto";
import { ClonePlanDialog } from "@/modules/community/ui/detail/clone-plan-dialog";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { CommentsSection } from "@/modules/community/ui/engagement/comments-section";
import { EngagementStats } from "@/modules/community/ui/engagement/engagement-stats";
import { LikeButton } from "@/modules/community/ui/engagement/like-button";
import { ReportDialog } from "@/modules/community/ui/engagement/report-dialog";
import { SaveButton } from "@/modules/community/ui/engagement/save-button";
import { useViewer } from "@/modules/identity/ui/viewer";
import { useMessages } from "@/shared/i18n/locale-provider";

// Plan 36 G2: /plans/[publicPlanId] is a static page, so its HTML holds what a signed-out visitor
// sees. For a signed-in visitor this provider loads their own view (likedByMe, which comments
// they may delete) from the public plan routes and the parts below re-render with it. Fresh
// counts are loaded for every visitor, since the static page may be up to an hour old.

interface ViewerState {
  signedIn: boolean;
  viewerName: string | null;
  /** Loaded from the routes; null until then (the static values are shown meanwhile). */
  plan: Pick<PublicPlanDetailDto, "likedByMe" | "engagement"> | null;
  comments: PublicCommentListDto | null;
  /** The comments request has answered or failed (V1 m10). */
  commentsSettled: boolean;
}

const PublicPlanViewerContext = React.createContext<ViewerState | null>(null);

/** Gọi API GET, lỗi thì trả null. */
async function getJson<T>(url: string): Promise<T | null> {
  try {
    // Gọi API GET chung cho dữ liệu của người xem.
    const response = await fetch(url, { headers: { accept: "application/json" } });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Tải dữ liệu riêng của người xem (đã thích, bình luận) ở trình duyệt. */
export function PublicPlanViewerProvider({
  publicPlanId,
  children,
}: {
  publicPlanId: string;
  children: React.ReactNode;
}) {
  const viewer = useViewer();
  const fallbackName = useMessages(detailMessages).fallbackUserName;
  const [plan, setPlan] = React.useState<ViewerState["plan"]>(null);
  const [comments, setComments] = React.useState<PublicCommentListDto | null>(null);
  const [commentsSettled, setCommentsSettled] = React.useState(false);
  const confirmedUserId = viewer.confirmed ? (viewer.user?.id ?? "") : null;

  React.useEffect(() => {
    // Wait for the session so a signed-in visitor gets likedByMe and canDelete in one load.
    if (confirmedUserId === null) return;
    let active = true;
    const base = `/api/v1/public-plans/${encodeURIComponent(publicPlanId)}`;
    // Gọi API GET /api/v1/public-plans/{id}: dữ liệu riêng của người xem.
    void getJson<PublicPlanDetailDto>(base).then((loaded) => {
      if (active && loaded) setPlan({ likedByMe: loaded.likedByMe, engagement: loaded.engagement });
    });
    // Every visitor: comments deleted since the page was built disappear; a signed-in one also
    // gets which comments they may delete.
    // Gọi API GET /api/v1/public-plans/{id}/comments: lấy bình luận.
    void getJson<PublicCommentListDto>(`${base}/comments`).then((loaded) => {
      if (!active) return;
      if (loaded) setComments(loaded);
      setCommentsSettled(true);
    });
    return () => {
      active = false;
    };
  }, [publicPlanId, confirmedUserId]);

  const value = React.useMemo<ViewerState>(
    () => ({
      signedIn: viewer.signedIn,
      viewerName: viewer.signedIn ? (viewer.user?.name ?? fallbackName) : null,
      plan,
      comments,
      commentsSettled,
    }),
    [viewer.signedIn, viewer.user?.name, fallbackName, plan, comments, commentsSettled],
  );
  return (
    <PublicPlanViewerContext.Provider value={value}>{children}</PublicPlanViewerContext.Provider>
  );
}

/** Hook lấy trạng thái người xem. */
function useViewerState(): ViewerState | null {
  return React.useContext(PublicPlanViewerContext);
}

type CloneProps = React.ComponentProps<typeof ClonePlanDialog>;

/** Nút sao chép plan theo trạng thái đăng nhập của người xem. */
export function ViewerClonePlanDialog(props: CloneProps) {
  const state = useViewerState();
  return <ClonePlanDialog {...props} isAuthenticated={state?.signedIn ?? props.isAuthenticated} />;
}

type LikeProps = React.ComponentProps<typeof LikeButton>;

/** Nút thích theo dữ liệu của người xem. */
export function ViewerLikeButton(props: LikeProps) {
  const state = useViewerState();
  if (!state) return <LikeButton {...props} />;
  if (state.plan) {
    return (
      /* Nút Thích */
      <LikeButton
        // Remount: LikeButton keeps its own state from the first props.
        key={`loaded:${String(state.plan.likedByMe)}`}
        {...props}
        initialLiked={state.plan.likedByMe}
        initialCount={state.plan.engagement.likeCount}
      />
    );
  }
  if (state.signedIn) {
    // Signed in, own like not loaded yet: the button without the sign-in link, not clickable.
    return (
      <div inert aria-busy="true" className="opacity-70">
        {/* Nút Thích */}
        <LikeButton {...props} initialLiked={false} />
      </div>
    );
  }
  return <LikeButton {...props} />;
}

/** Số liệu tương tác được cập nhật theo người xem. */
export function ViewerEngagementStats({ engagement }: { engagement: PublicPlanEngagementDto }) {
  const state = useViewerState();
  return <EngagementStats engagement={state?.plan?.engagement ?? engagement} />;
}

type CommentsProps = React.ComponentProps<typeof CommentsSection>;

/** Phần bình luận theo dữ liệu của người xem. */
export function ViewerCommentsSection(props: CommentsProps) {
  const state = useViewerState();
  if (!state) return <CommentsSection {...props} />;
  const page = state.comments ?? props.initialPage;
  const count = state.plan?.engagement.commentCount ?? props.initialCount;
  const viewer = state.viewerName ? { name: state.viewerName } : props.viewer;
  if (state.signedIn && !state.comments && !state.commentsSettled) {
    // V1 m5: the viewer's own page replaces this one; nothing typed or posted here would survive.
    return (
      <div inert aria-busy="true" className="opacity-70">
        {/* Khối bình luận */}
        <CommentsSection {...props} viewer={viewer} />
      </div>
    );
  }
  return (
    /* Khối bình luận */
    <CommentsSection
      // Remount when the viewer's own page arrives: CommentsSection keeps its list in state.
      key={state.comments ? "viewer" : "static"}
      {...props}
      initialPage={page}
      initialCount={count}
      viewer={viewer}
    />
  );
}

type SaveProps = Omit<React.ComponentProps<typeof SaveButton>, "signedIn"> & {
  isAuthenticated: boolean;
};

/** Nút Lưu dùng trạng thái đăng nhập của người xem (từ provider nếu có). */
export function ViewerSaveButton({ isAuthenticated, ...props }: SaveProps) {
  const state = React.useContext(PublicPlanViewerContext);
  return <SaveButton {...props} signedIn={state?.signedIn ?? isAuthenticated} />;
}

/** Nút báo cáo plan, chỉ hiện cho người đã đăng nhập. */
export function ViewerReportPlan({
  publicPlanId,
  photos,
  isAuthenticated,
}: {
  publicPlanId: string;
  photos: PublicPlanDetailDto["photos"];
  isAuthenticated: boolean;
}) {
  const state = React.useContext(PublicPlanViewerContext);
  if (!(state?.signedIn ?? isAuthenticated)) return null;
  return <ReportDialog publicPlanId={publicPlanId} photos={photos} />;
}
