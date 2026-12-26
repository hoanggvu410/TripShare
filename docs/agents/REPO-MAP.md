# TripShare repo map

<!-- repo-map commit: 206da25 -->
Generated 2026-12-26 from `wave-l` @ `206da25` by `node scripts/repo-map.mjs` (do not edit by hand).

**Navigation only.** It tells you where code lives, not what it does: open the file you are about to edit.
Before trusting it run `node scripts/repo-map.mjs --check` (lists files changed since the commit above).

## Rules in one glance
- Module rank (a module may import only lower ones): collaboration < identity < trips < expenses, planning < community; expenses and planning never import each other. `shared/` never imports modules.
- From outside a module import only `@/modules/<m>/server` (server code) or `@/modules/identity/session` (src/app only); `domain/` and `ui/` are imported by path.
- Commands: `corepack pnpm typecheck|lint|format:check|test:unit|test:integration|test:e2e|build`; gates skill: `gates`. Env files are never read; use `.env.example`.

## Modules (src/modules/<m>/{domain,server,ui})
Format: `file: exported values (+n more)`; `ui/` lists file names per folder.

### collaboration
- domain/: yjs-document: PLAN_SCHEMA_VERSION, createEmptyPlanDocument, encodePlanDocument, decodePlanDocument, decodePlanSnapshot
- server/: liveblocks: liveblocksServer, canonicalRoomId, quarantineRoomId, getRoomOrNull | permission-cutover-service: withPermissionCutover, withAccountPermissionCutover, withTripDeletionCutover | realtime-lock: lockTripRealtime | realtime-service: withRealtimeTimings, logRealtimeEvent, timeRealtimeStep, roomAccesses, roomAccessesMatch, +3
- server.ts: * liveblocks, * permission-cutover-service, * realtime-lock, * realtime-service

### identity
- domain/: account-deletion: 1 types | bank-account: VIETQR_BANKS, findVietQrBank, toAccountHolderName, bankAccountSchema | constants: AUTH_TOKEN_BYTES, EMAIL_VERIFICATION_TTL_MS, PASSWORD_RESET_TTL_MS, AUTH_TOKEN_ISSUE_COOLDOWN_MS, JWT_MAX_AGE_SECONDS, +1 | notification-messages: notificationMessages | notification-text: describeNotification | notification: NOTIFICATION_TYPES, NOTIFICATION_SNIPPET_MAX, NOTIFICATION_PAGE_SIZE, NOTIFICATION_RETENTION_DAYS, notificationSnippet, +3 | push: PUSH_SUBSCRIPTIONS_PER_USER, PUSH_TTL_SECONDS, pushSubscriptionSchema, pushUnsubscribeSchema, buildPushPayload | redirect: getSafeAuthRedirect | validation: registerSchema, emailOnlySchema, resendVerificationSchema, tokenOnlySchema, resetPasswordSchema, +3
- server/: account-deletion-service: getAccountDeletionPreview, deleteOwnAccount | adapter: tripShareAdapter | admin-service: isAdmin, requireAdmin | auth-service: registerWithEmail, resendVerification, requestPasswordReset, verifyEmail, resetPassword, +5 | auth: authConfig | bank-account-service: toBankAccountDto, getOwnBankAccount, saveOwnBankAccount | credentials-authorize: EmailNotVerifiedError, RateLimitedError, authorizeCredentials | current-user: resolveCurrentUser, requireCurrentUser | email-content: authEmailContent | email-service: emailDelivery | notification-service: notify, countUnreadNotifications, listNotifications, markNotificationsRead | password: hashPassword, verifyPassword, performDummyPasswordVerification | push-service: getPushConfig, savePushSubscription, deletePushSubscription, schedulePush, sendPushNotifications | request-auth: requireApiUser, assertSameOrigin | token: createRawAuthToken, hashAuthToken | verification-ticket: createVerificationTicket, readVerificationTicket, getVerificationStatus
- ui/: {account-controls, auth-forms, auth-shell, auth-ticket-parts, auth-toast-bridge, bank-account-form, delete-account, email-verified-signal, messages, notification-bell, notifications, push-toggle, verification-poll, viewer}
- server.ts: * account-deletion-service, * adapter, * auth-service, * bank-account-service, * email-service, * notification-service, * password, * token, * admin-service, * push-service, * verification-ticket
- session.ts: * current-user, * request-auth, handlers

### trips
- domain/: activity: ACTIVITY_TYPES, ACTIVITY_SNIPPET_MAX, ACTIVITY_PAGE_SIZE, activitySnippet, parseActivityData, +1 | booking: BOOKING_KINDS, BOOKING_TITLE_MAX, BOOKING_CODE_MAX, BOOKING_ADDRESS_MAX, BOOKING_URL_MAX, +7 | checklist: CHECKLIST_TEXT_MAX, CHECKLIST_MAX_ITEMS, CHECKLIST_ERRORS, createChecklistItemSchema, updateChecklistItemSchema, +4 | permissions: canPerformTripAction | photos: TRIP_PHOTO_MAX_COUNT, TRIP_PHOTO_MAX_BYTES, TRIP_PHOTO_MAX_EDGE, TRIP_PHOTO_MAX_DIMENSION, TRIP_PHOTO_CAPTION_MAX, +9 | poll: POLL_QUESTION_MAX, POLL_OPTION_MAX, POLL_MIN_OPTIONS, POLL_MAX_OPTIONS, POLL_MAX_PER_TRIP, +7 | validation: createTripSchema, updateTripSchema, updatePlanModeSchema, acceptInviteSchema, updateTripCoverSchema
- server/: activity-service: recordTripActivity, listTripActivity | booking-service: listBookings, createBooking, updateBooking, deleteBooking | checklist-service: listChecklist, createChecklistItem, createChecklistItems, updateChecklistItem, deleteChecklistItem | invite-token: DEFAULT_INVITE_TTL_SECONDS, InviteTokenError, createInviteToken, verifyInviteToken | member-service: listTripMembers, issueTripInvite, acceptTripInvite, removeTripMember, leaveTrip | poll-service: listPolls, createPoll, votePoll, setPollClosed, deletePoll | trip-access: requireActiveActor, requireMembership | trip-currency-guard: assertTripCurrencyChangeAllowed | trip-photo-service: listTripPhotos, uploadTripPhoto, blockPublicPhoto, updateTripPhoto, reorderTripPhotos, +2 | trip-service: createTrip, listTripsForUser, getTripForUser, updateTrip, updateTripCover, +2
- ui/: activity/{activity-text, trip-activity} | bookings/{booking-format, trip-bookings} | checklist/{trip-checklist} | directory/{trip-directory} | management/{trip-actions, trip-details-settings, trip-form} | members/{invite-accept, invite-qr, member-actions} | {messages, summary-card, trip-attribution, trip-header, trip-navigation, trip-tabs} | photos/{photos-api, prepare-photo, trip-photos-dialog} | polls/{trip-polls}
- server.ts: * checklist-service, * invite-token, * member-service, * trip-currency-guard, * trip-photo-service, * trip-service, * poll-service, * booking-service, * activity-service

### expenses
- domain/: dto: 4 types | expense-csv: csvCell, buildExpenseCsv | foreign-amount: FOREIGN_CURRENCIES, RATE_MAX_FRACTION_DIGITS, foreignCurrencyDigits, foreignAmountSchema, foreignAmountFits, +7 | money: currencyPrecision, decimalToMinorUnits, minorUnitsToDecimalString, minorUnitsToDecimal | receipt-scan: EXPENSE_CATEGORY_PRESETS, RECEIPT_DESCRIPTION_MAX, RECEIPT_SCAN_ERRORS, knownCurrencyFractionDigits, normalizeReceiptAmount, +2 | settle-summary: buildSettleSummary | settlement: countBaselineObligations, simplifyBalances, calculateSettlement | spending-insights: tripBudgetSchema, fractionDigitsOf, toMinor, fromMinor, summarizeBudget, +5 | splits: normalizeSplits, splitAmountsAsStrings | validation: createExpenseSchema, updateExpenseSchema, createSettlementPaymentSchema | vietqr: VIETQR_MEMO_MAX, crc16Ccitt, toVietQrMemo, buildVietQrPayload
- server/: budget-service: getTripBudget, setTripBudget | exchange-rate-service: getExchangeRate | expense-locks: lockTrip, lockActiveActor | expense-service: listExpenses, getExpense, createExpense, updateExpense, deleteExpense, +1 | payment-reminder-service: PAYMENT_REMINDER_COOLDOWN_MS, remindPayment | settlement-payment-service: createSettlementPayment, deleteSettlementPayment | settlement-service: toSettlementPaymentDto, readTripSettlement, readMemberBalance, getSettlement | transfer-payee-service: getTransferPayee
- ui/: {category-icon, expense-dashboard, expense-item, foreign-amount-fields, messages, receipt-scan-button, settle-foreign-form, settle-up, spending-insights, vietqr-transfer}
- server.ts: * expense-service, * settlement-payment-service, * transfer-payee-service, * budget-service, * payment-reminder-service, * exchange-rate-service, getSettlement, readMemberBalance

### planning
- domain/: date-intent: newDateIntent, encodeDateIntent, decodeDateIntent | date-transform: DateShrinkConflict, planMatchesDateRange, matchesAuthorizedDateTarget, classifyDateChange, dateChangeSteps, +1 | dto: 9 types | ics: escapeIcsText, foldIcsLine, buildTripCalendar, calendarFileName | itinerary-text: buildItineraryText | itinerary: isItineraryDateInRange | offline-itinerary: offlineItinerarySchema, parseOfflineItinerary, offlineItineraryKey, completeTripDays | permissions: canWritePlan, canCreateComment, canDeleteComment | place-vote: summarizePlaceVotes, placeVoteSummary, sortPlacesByVotes, togglePlaceVote | plan-time: PLAN_TIME_PATTERN, parsePlanTime, formatPlanTimeInput | route-sketch: routeSketch, mapsAppLink | travel: WALK_LIMIT_KM, haversineKm, estimateTravel, routeKm, nearestNeighbourOrder, +1 | validation: createPlaceSchema, updatePlaceSchema, placeSearchQuerySchema, destinationSuggestQuerySchema, createCommentSchema | weather: WEATHER_FORECAST_DAYS, WEATHER_KINDS, weatherKindOf, addCalendarDays, forecastWindow, +1 | yjs-mutations: addPlanItem, removePlanItem, movePlanItem, reorderPlanItem, setPlanDayNotes, +9
- server/: calendar-service: getTripCalendar, getItineraryText, getOfflineItinerary | comment-service: listComments, createComment, deleteComment | date-change-service: applyPendingDateUnderLock, changeTripDates | date-intent-service: readValidatedDateIntent, writeDateIntent, clearDateIntent, sqlDateBounds, assertDateState | destination-suggest: classifyPhotonTags, classifyLocationIq, foldText, isWardName, isAirportName, +5 | geocode-common: NAME_MAX_LENGTH, ADDRESS_MAX_LENGTH, CATEGORY_MAX_LENGTH, truncate, isNonLatinName, +7 | itinerary-service: validateItineraryDate, getMaterializedItinerary | itinerary-sync-service: syncItinerary, prepareRealtimeConnect, syncItineraryHint | locationiq-client: LOCATIONIQ_LIMIT, LOCATIONIQ_RETRY, LocationIqUnavailable, mapLocationIqResult, mapLocationIqResponse, +4 | place-search-service: PLACE_SEARCH_LIMIT, PHOTON_BACKED_TIMEOUT_MS, mapPhotonFeature, mapPhotonExtent, mapPhotonResponse, +11 | place-service: listPlaces, getPlace, createPlace, updatePlace, deletePlace | place-vote-service: listPlaceVotes, setPlaceVote | plan-access: requirePlanAccess | plan-materialization: materializePlan | weather-service: getTripWeather
- ui/: {collaborative-plan-workspace, copy-itinerary-button, day-route, destination-combobox, geocoder-attribution, itinerary-item, messages, offline-auto-refresh, offline-day-sketch, offline-sync, offline-trips, place-map-loader, place-map, place-search, place-vote-button, plan-item-editor, plan-item-row, plan-place-workspace, plan-preview, plan-session, plan-time-field, realtime-plan-boundary, save-offline-button, saved-place-picker, sync-hint-controller, trip-weather, use-place-votes}
- server.ts: * comment-service, * calendar-service, * itinerary-service, * itinerary-sync-service, * place-search-service, * place-service, * place-vote-service, * weather-service, changeTripDates

### community
- domain/: assistant: ASSISTANT_MESSAGE_MAX_LENGTH, ASSISTANT_HISTORY_MAX_MESSAGES, ASSISTANT_MAX_PLACES, ASSISTANT_CONVERSATIONS_MAX, ASSISTANT_STORED_MESSAGES_MAX, +16 | cursor: encodePublicPlanCursor, decodePublicPlanCursor, encodePublicPlanLikesCursor, decodePublicPlanLikesCursor, encodePublicCommentCursor, +1 | destinations: FALLBACK_DESTINATIONS, DESTINATION_SUGGESTION_COUNT, mergeDestinationSuggestions | dto: 18 types | duplicate-trip: DUPLICATE_TRIP_NAME_MAX, duplicateTripSchema | engagement: PUBLIC_COMMENT_MAX_LENGTH, PUBLIC_COMMENT_PAGE_SIZE, PUBLIC_COMMENT_PAGE_MAX, DELETED_USER_NAME, FALLBACK_USER_NAME, +5 | moderation: REPORT_QUEUE_STATUSES, REPORT_RESOLUTIONS, resolveReportsSchema, REPORT_QUEUE_NOTES | plan-draft: PLAN_DRAFT_MAX_DAYS, PLAN_DRAFT_MAX_ITEMS_PER_DAY, PLAN_DRAFT_NOTE_MAX, PLAN_DRAFT_MAX_PLACES, PLAN_DRAFT_INTERESTS, +22 | projector: referencedPlaceIds, projectPublicPlanSnapshot | report: REPORT_REASONS, REPORT_NOTE_MAX, createReportSchema | spend: SPEND_TIER_THRESHOLDS_VND, SPEND_RATES_TO_VND, PEOPLE_FILTERS, SPEND_FILTERS, perPersonPerDayMinor, +1 | validation: publishPlanSchema, publicPlanListQuerySchema, createPublicCommentSchema, publicCommentListQuerySchema, publicPlanSnapshotV1Schema, +1
- server/: ai-client: AiInvalidJsonError, aiDraftFailedError, aiUnavailableError, AI_MAX_OUTPUT_TOKENS, AI_REQUEST_TIMEOUT_MS, +8 | assistant-history-service: listAssistantConversations, getAssistantConversation, deleteAssistantConversation, deleteAllAssistantConversations, saveAssistantTurn | assistant-knowledge: TRIPSHARE_GUIDE | assistant-prompt: assistantSystemPrompt | assistant-service: ASSISTANT_MAX_OUTPUT_TOKENS, ASSISTANT_GEOCODE_BUDGET_MS, startAssistantReply, toNdjsonStream | assistant-trip-context: loadAssistantTripContext, tripContextJson | author-plans-service: MORE_BY_AUTHOR_LIMIT, listMorePlansByAuthor | clone-plan-service: clonePublicPlan | duplicate-trip-service: duplicateTrip | moderation-service: listReportQueue, resolveReports, reinstatePublicPlan | plan-draft-prompt: PLAN_DRAFT_EXAMPLE_REQUEST, PLAN_DRAFT_EXAMPLE_RESPONSE, PLAN_DRAFT_EXAMPLE_RESPONSE_EN, planDraftBudgetText, planDraftSystemPrompt, +3 | plan-draft-service: getAiProvider, GEOCODE_PACING, DRAFT_DEADLINE, REGION_WITHOUT_EXTENT_FLOOR_KM, PHOTON_ERROR_STREAK_LIMIT, +2 | plan-draft-trip-service: createTripFromDraft | public-plan-comment-service: commentAvatarSeed, listPublicPlanComments, createPublicPlanComment, deletePublicPlanComment | public-plan-engagement-service: VIEW_PRUNE_PROBABILITY, setPublicPlanLike, publicPlanViewerKey, recordPublicPlanView, loadPublicPlanEngagement | public-plan-save-service: getPublicPlanSave, setPublicPlanSave, listSavedPublicPlans | public-plan-service: authoritativeSnapshot, publishPlan, getTripPublication, unpublishPlan, listPublicPlans, +3 | receipt-scan-service: receiptJsonSchema, receiptSystemPrompt, scanReceipt | report-service: reportContent | snapshot-trip: createTripFromSnapshot
- ui/: {api-errors, i18n.fixture, messages, spend-label, spend-tier-badge} | assistant/{assistant-api, assistant-history, assistant-launcher, assistant-panel, assistant-place-card, assistant-trip-picker, messages} | detail/{clone-plan-dialog, messages, plan-snapshot-view, public-plan-detail, public-plan-leaflet-map, public-plan-map, public-plan-viewer, spend-summary} | draft/{create-trip-from-draft-dialog, messages, plan-draft-api, plan-draft-form, plan-draft-options, plan-draft-preview, plan-draft-waiting, plan-draft-workspace, plan-draft.fixture} | engagement/{comments-section, engagement-stats, like-button, messages, report-dialog, save-button, view-tracker} | explore/{discover, filters-menu, messages, plan-card-menu, sort-menu, use-popover-menu} | moderation/{messages, report-queue} | publication/{messages, publication-management}
- server.ts: * assistant-history-service, * assistant-service, * assistant-trip-context, * clone-plan-service, * plan-draft-service, * plan-draft-trip-service, * public-plan-comment-service, * public-plan-engagement-service, * public-plan-service, * receipt-scan-service, * duplicate-trip-service, * public-plan-save-service, * author-plans-service, * report-service, * moderation-service

## Shared (src/shared)
- cache/: public-plan-page: revalidatePublicPlanPage
- calendar/: calendar-date: parseCalendarDate, serializeCalendarDate, isCalendarDate
- covers/: catalog: COVER_GROUPS, COVERS, COVER_KEYS, isCoverKey, getCover, +1
- db/: index: prisma
- env/: core: EnvironmentValidationError, parseEnvironment | public: parsePublicEnvironment, publicEnvironment | schema: serverEnvironmentSchema, authEnvironmentSchema, DEFAULT_GEOCODING_BASE_URL, geocodingEnvironmentSchema, DEFAULT_LOCATIONIQ_BASE_URL, +13 | server: getServerEnvironment, getAuthEnvironment, getSiteUrl, getGeocodingEnvironment, getAiEnvironment, +5
- format/: date: formatCalendarDate, formatCalendarRange, calendarDateInZone, formatInstant | file-name: asciiFileName | local-time: LocalTime | plural: plural
- http/: errors: AppError, serializeHttpError | log: logUnexpectedError | origin: isAllowedMutationOrigin | rate-limit: RATE_LIMITS, rateLimitingEnabled, clientIp, rateLimitKey, consumeRateLimit, +2 | request-locale: requestLocale | route: DEFAULT_MAX_JSON_BODY_BYTES, readLimitedBytes, parseJsonBody, errorResponse
- i18n/: format: formatDate, formatDateRange, formatTimestamp, formatAmount, formatMoney, +2 | locale-cookie: writeLocaleCookie, reloadPage | locale-provider: LocaleProvider, useLocale, useMessages | locales: LOCALES, DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, INTL_LOCALE, +6 | messages: defineMessages
- layout/: brand-mark: BrandMark | brand-wordmark: BrandWordmark | brand: Brand | expense-trip-picker: ExpenseTripPicker | global-navbar: GlobalNavbar, StaticPageNavbar | locale-select: LocaleSelect | messages: layoutMessages | page-container: PageContainer
- money/: format-money: formatAmount, currencyLabel, formatMoney, currencyFractionDigits, compactVietnameseNumber
- observability/: sentry-options: stripQuery, scrubEvent, sentryOptions
- offline/: clear-offline-data: clearOfflineData | offline-store: OFFLINE_DB_NAME, offlineStoreSupported, putOfflineRecord, getOfflineRecord, listOfflineRecords, +2 | offline-worker: SERVICE_WORKER_URL, SHELL_CACHE_PREFIX, serviceWorkerSupported, prepareOfflineShell, removeOfflineShell | testing/fake-indexeddb: createFakeIndexedDb
- push/: push-client: pushSupported, base64UrlToBytes, devicePushState, turnPushOn, turnPushOff
- storage/: photo-storage: resolvePhotoStorageDriver, PhotoStorageError, LOCAL_PHOTO_URL_PREFIX, readLocalPhoto, isLocalPhotoStorage, +3
- ui/: __fixtures__/ui-preview: uiPreviewUser | avatar: DEFAULT_AVATAR_COUNT, avatarSeedHash, defaultAvatarSrc, Avatar, AvatarStack | badge: badgeVariants, Badge | button: buttonVariants, Button | card: Card, CardHeader, CardTitle, CardDescription, CardContent, +1 | destination-mark: DESTINATION_TONES, TRIP_COVER_COUNT, destinationToneIndex, destinationCoverSrc, DestinationMark | dialog: Dialog, DialogTrigger, DialogClose, DialogOverlay, DialogContent, +4 | input: Input | map-tiles: mapTileLayerOptions, resolveMapTheme, useMapTheme, MAP_THEME_STYLES, nameMapContainer | messages: uiMessages | photo-image: canResizePhoto, PhotoImage, preloadPhoto | photo-stack: PhotoStack | qr-code: encodeQr, qrPath, downloadQrPng, QrCode | sheet: Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, +3 | sonner: Toaster | stable-hash: stableHash | trip-cover: TripCover
- utils: cn, getInitials

## API routes (src/app/api, `METHOD path → imported module services`)
- ? /api/auth/[...nextauth]
- GET /api/health
- POST /api/v1/admin/public-plans/[publicPlanId]/reinstate → reinstatePublicPlan
- POST /api/v1/admin/reports/resolve → resolveReports
- GET /api/v1/admin/reports → listReportQueue
- POST /api/v1/assistant/chat → getAiProvider, loadAssistantTripContext, saveAssistantTurn, startAssistantReply, toNdjsonStream
- GET/DELETE /api/v1/assistant/conversations/[conversationId] → deleteAssistantConversation, getAssistantConversation
- GET/DELETE /api/v1/assistant/conversations → deleteAllAssistantConversations, listAssistantConversations
- POST /api/v1/auth/forgot-password → requestPasswordReset
- POST /api/v1/auth/register → registerWithEmail
- POST /api/v1/auth/resend-verification → resendVerification
- POST /api/v1/auth/reset-password → resetPassword
- GET /api/v1/auth/verification-status → getVerificationStatus
- POST /api/v1/auth/verify-email → verifyEmail
- GET /api/v1/destinations/suggest → suggestDestinations
- GET /api/v1/dev-photos/[...key]
- POST /api/v1/invites/accept → acceptTripInvite
- POST /api/v1/liveblocks/webhook → syncItineraryHint
- POST /api/v1/notifications/read → markNotificationsRead
- GET /api/v1/notifications → listNotifications
- GET /api/v1/notifications/unread-count → countUnreadNotifications
- POST /api/v1/plan-drafts → generatePlanDraft, getAiProvider, streamPlanDraft
- POST /api/v1/plan-drafts/trips → createTripFromDraft
- PUT/DELETE /api/v1/profile/bank-account → saveOwnBankAccount
- DELETE /api/v1/profile → deleteOwnAccount
- POST /api/v1/public-plans/[publicPlanId]/clone → clonePublicPlan
- DELETE /api/v1/public-plans/[publicPlanId]/comments/[commentId] → deletePublicPlanComment
- GET/POST /api/v1/public-plans/[publicPlanId]/comments → createPublicPlanComment, listPublicPlanComments
- PUT/DELETE /api/v1/public-plans/[publicPlanId]/like → setPublicPlanLike
- POST /api/v1/public-plans/[publicPlanId]/reports → reportContent
- GET /api/v1/public-plans/[publicPlanId] → getPublicPlan
- GET/PUT/DELETE /api/v1/public-plans/[publicPlanId]/save → getPublicPlanSave, setPublicPlanSave
- POST /api/v1/public-plans/[publicPlanId]/views → recordPublicPlanView
- GET /api/v1/public-plans → listPublicPlans
- GET /api/v1/push/config → getPushConfig
- POST/DELETE /api/v1/push/subscriptions → deletePushSubscription, savePushSubscription
- GET /api/v1/trips/[tripId]/activity → listTripActivity
- PATCH/DELETE /api/v1/trips/[tripId]/bookings/[bookingId] → deleteBooking, updateBooking
- GET/POST /api/v1/trips/[tripId]/bookings → createBooking, listBookings
- GET/PUT /api/v1/trips/[tripId]/budget → getTripBudget, setTripBudget
- GET /api/v1/trips/[tripId]/calendar → getTripCalendar
- PATCH/DELETE /api/v1/trips/[tripId]/checklist/[itemId] → deleteChecklistItem, updateChecklistItem
- POST /api/v1/trips/[tripId]/checklist/bulk → createChecklistItems
- GET/POST /api/v1/trips/[tripId]/checklist → createChecklistItem, listChecklist
- PUT /api/v1/trips/[tripId]/cover → updateTripCover
- POST /api/v1/trips/[tripId]/duplicate → duplicateTrip
- GET /api/v1/trips/[tripId]/exchange-rate → getExchangeRate
- GET/PATCH/DELETE /api/v1/trips/[tripId]/expenses/[expenseId] → deleteExpense, getExpense, updateExpense
- POST /api/v1/trips/[tripId]/expenses/receipt-scan → getAiProvider, scanReceipt
- GET/POST /api/v1/trips/[tripId]/expenses → createExpense, listExpenses
- POST /api/v1/trips/[tripId]/invites → issueTripInvite
- POST /api/v1/trips/[tripId]/itinerary-sync → syncItineraryHint
- GET /api/v1/trips/[tripId]/itinerary-text → getItineraryText
- GET /api/v1/trips/[tripId]/itinerary → getMaterializedItinerary
- POST /api/v1/trips/[tripId]/leave → readMemberBalance, leaveTrip
- DELETE /api/v1/trips/[tripId]/members/[userId] → readMemberBalance, removeTripMember
- GET /api/v1/trips/[tripId]/members → listTripMembers
- GET /api/v1/trips/[tripId]/offline → getOfflineItinerary
- PATCH/DELETE /api/v1/trips/[tripId]/photos/[photoId] → deleteTripPhoto, updateTripPhoto
- PUT /api/v1/trips/[tripId]/photos/order → reorderTripPhotos
- GET/POST /api/v1/trips/[tripId]/photos → listTripPhotos, uploadTripPhoto
- GET /api/v1/trips/[tripId]/place-search → searchPlaces
- DELETE /api/v1/trips/[tripId]/places/[placeId]/comments/[commentId] → deleteComment
- GET/POST /api/v1/trips/[tripId]/places/[placeId]/comments → createComment, listComments
- GET/PATCH/DELETE /api/v1/trips/[tripId]/places/[placeId] → deletePlace, getPlace, updatePlace
- PUT/DELETE /api/v1/trips/[tripId]/places/[placeId]/vote → setPlaceVote
- GET/POST /api/v1/trips/[tripId]/places → createPlace, listPlaces
- GET /api/v1/trips/[tripId]/places/votes → listPlaceVotes
- PATCH /api/v1/trips/[tripId]/plan-mode → updateTripPlanMode
- PATCH/DELETE /api/v1/trips/[tripId]/polls/[pollId] → deletePoll, setPollClosed
- PUT /api/v1/trips/[tripId]/polls/[pollId]/vote → votePoll
- GET/POST /api/v1/trips/[tripId]/polls → createPoll, listPolls
- GET/POST/DELETE /api/v1/trips/[tripId]/publication → getTripPublication, publishPlan, unpublishPlan
- POST /api/v1/trips/[tripId]/realtime-auth → authorizeRealtime, prepareRealtimeConnect
- GET/PATCH/DELETE /api/v1/trips/[tripId] → changeTripDates, deleteTrip, getTripForUser, updateTrip
- GET /api/v1/trips/[tripId]/settlement/payee → getTransferPayee
- DELETE /api/v1/trips/[tripId]/settlement/payments/[paymentId] → deleteSettlementPayment
- POST /api/v1/trips/[tripId]/settlement/payments → createSettlementPayment
- POST /api/v1/trips/[tripId]/settlement/reminders → remindPayment
- GET /api/v1/trips/[tripId]/settlement → getSettlement
- GET /api/v1/trips/[tripId]/weather → getTripWeather
- GET/POST /api/v1/trips → createTrip, listTripsForUser

## Pages (src/app, page.tsx)
/[lang]/(auth)/forgot-password · /[lang]/(auth)/login · /[lang]/(auth)/register · /[lang]/(auth)/reset-password · /[lang]/(auth)/verify-email · /[lang]/(landing)/@modal/(.)login · /[lang]/(landing)/@modal/(.)register · /[lang]/(landing) · /[lang]/admin/reports · /[lang]/discover · /[lang]/invites/accept · /[lang]/offline · /[lang]/plans/[publicPlanId] · /[lang]/profile · /[lang]/trips/[tripId]/(overview) · /[lang]/trips/[tripId]/expenses · /[lang]/trips/[tripId]/members · /[lang]/trips/[tripId]/plan · /[lang]/trips/new/draft · /[lang]/trips/new · /[lang]/trips · /[lang]/ui-kit

## Database (prisma/)
- Models (32): User, Trip, TripMember, YjsDocument, Place, Comment, Itinerary, ItineraryItem, Expense, ExpenseSplit, SettlementPayment, PublicPlan, PublicPlanSave, PublicPlanLike, PublicPlanView, PublicPlanComment, Account, AuthToken, RateLimitBucket, TripPhoto, TripMemberRemoval, TripChecklistItem, PlaceVote, Notification, TripPoll, TripPollOption, TripPollVote, TripBooking, TripActivity, ContentReport, AssistantConversation, PushSubscription
- Enums: UserStatus, AuthTokenType, TripRole, PlanMode, ExpenseSplitType, PublicPlanStatus, PublicPlanSpendTier, NotificationType
- Migrations: 32, latest `20261226020000_assistant_conversation`

## Tests
- unit: 254 files colocated next to the code (`*.test.ts(x)`)
- integration (src/test/integration): account-deletion, assistant-history, assistant-route, auth, clone-plan, date-change, demo-seed, duplicate-trip, engagement-seed, expense-currency, expense, itinerary-hint, moderation, notification, payment-reminder, place-vote, plan-draft-trip, plan, public-plan-comment, public-plan-engagement, public-plan-save, public-plan, push, rate-limit-routes, rate-limit, realtime-auth, sample-plans, trip-activity, trip-booking, trip-budget, trip-calendar, trip-checklist, trip-photo-publication, trip-photo-schema, trip-photo, trip-poll, trip, vietqr-payee
- e2e (src/test/e2e): assistant-flow, auth-flow, community-flow, engagement-flow, expense-flow, landing-flow, locale-flow, offline-flow, plan-draft, plan-flow, publication-flow, trip-flow, trip-photos-flow
- provider (src/test/provider): assistant-eval, draft-name-lookup-eval, geocoder-eval, liveblocks-m4-cutover, liveblocks-m4-spike, locationiq-fixtures-eval, photon-suggest-fixtures-eval, plan-draft-eval

## Docs (source of truth; read a section, not the file: `rg -n "^#{1,2} " docs/<file>`)
- 01-overview-final.md (20 KB) — TripShare — Product Overview
- 02-erd-final.md (42 KB) — TripShare — Data Model (ERD)
- 03-api-routes.md (92 KB) — TripShare — API Routes
- 04-auth-permissions.md (38 KB) — TripShare — Authentication & Permissions
- 05-services.md (58 KB) — TripShare — Service Layer
- 06-debt-simplification-revised.md (17 KB) — TripShare — Debt Simplification
- 07-realtime-sync.md (12 KB) — TripShare — Realtime Sync
- 08-route-optimization.md (8 KB) — TripShare — Route Optimization
- 09-testing-strategy.md (30 KB) — TripShare — Testing Strategy
- 10-deployment.md (25 KB) — TripShare — Deployment
- 11-community-decisions.md (15 KB) — TripShare — Community Decisions
- 13-ui-ux-spec.md (52 KB) — TripShare — UI/UX Specification
- TRIPSHARE-CODEX-HANDOFF.md (25 KB) — TripShare — Codex Handoff Context
- auth-account-lifecycle-runbook.md (5 KB) — TripShare — M1 Account Lifecycle Runbook
- release-runbook.md (15 KB) — Runbook release (M9-D1)
- security-origin-csrf-policy.md (2 KB) — TripShare — Origin and CSRF Policy Draft

## Plans (docs/plans; each starts with a TL;DR — read that first)
- 12-implementation-plan (31 KB)
- 14-m0-m3-implementation-plan (48 KB)
- 15-m4-m8-implementation-plan (21 KB)
- 16-m4-detailed-implementation-plan (47 KB)
- 17-m5-detailed-implementation-plan (25 KB)
- 18-m6-detailed-implementation-plan (13 KB)
- 19-m7-detailed-implementation-plan (9 KB)
- 20-m8-detailed-implementation-plan (11 KB)
- 21-ref-01-modular-monolith-plan (25 KB) — R9 PASS WITH NOTES (2026-10-17)
- 22-ui-01-consistency-plan (18 KB) — P0–P2 implemented, 2026-10-18.
- 23-feat-01-pre-release-plan (12 KB) — FROZEN 2026-10-18
- 24-feat-01-detailed-implementation-plan (31 KB)
- 25-m9-release-plan (43 KB) — FROZEN 2026-10-22
- 26-m9-trip-covers-plan (14 KB) — FROZEN 2026-10-20
- 27-m9-explore-notes-polish-plan (8 KB) — FROZEN 2026-10-22
- 28-ui-02-travel-ticket-theme-plan (23 KB) — FROZEN 2026-10-23
- 29-ai-01-plan-draft-plan (70 KB) — FROZEN 2026-10-25
- 30-wave-a-ux-reliability-plan (20 KB) — FROZEN 2026-10-29
- 31-wave-b-community-engagement-plan (62 KB) — FROZEN 2026-11-01
- 32-wave-c-ai-assistant-plan (65 KB) — FROZEN 2026-11-02
- 33-wave-d-trip-photos-plan (46 KB)
- 34-wave-e-faster-ai-drafts-plan (27 KB)
- 35-wave-f-draft-geocode-resilience-plan (25 KB)
- 36-wave-g-suggestions-speed-plan (29 KB)
- 37-wave-h-member-lifecycle-plan (23 KB)
- 38-wave-i-plan-editing-explore-filters-plan (29 KB)
- 39-wave-j-bilingual-ui-plan (18 KB)
- 40-wave-k-backlog-plan (31 KB)
- 41-wave-l-feature-growth-plan (28 KB)
