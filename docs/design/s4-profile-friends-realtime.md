# S4 – Profile, friends and realtime: frontend design

Requirement: `docs/requirements/s4-profile-friends-realtime.md` (M2-01..05 + STOMP connection). Extends `docs/plan/06-kien-truc-frontend.md`; contract is `docs/plan/05-api-contract.md` (called "contract" below, sections as `§`).

Decisions already approved by Kam: no avatar upload (initials placeholder); bio max 160 with counter; confirm before leaving unsaved profile edits; refetch friend lists on tab focus and after reconnect; badge = incoming list length; `FRIEND_REQUEST_LIMIT` uses `Retry-After` if present; no new wireframe (layout below is for Kam to review); where the backend has no logic yet, the frontend pins the model (section 9).

## 1. Layout and routes

Today `/` is a temporary `HomePage`. S4 adds the first real piece of the shell from `Main.dc.html`: a 4.25rem icon rail (Messages, Contacts, theme toggle, Settings) on the left, content on the right. The 20.5rem conversation column is not built until the chat sprint.

```
┌────┬──────────────────────────────────────────────┐
│rail│ [connection banner: only when live updates paused]
│ Msg│                                                │
│Cont│   GlassPanel (max-w 560, centered, scrolls)    │
│Thm │   Contacts tabs or Profile form                │
│Set │                                                │
└────┴──────────────────────────────────────────────┘
(< md: rail becomes a bottom bar, same 4 buttons)
```

| Route | Screen | Notes |
|---|---|---|
| `/` | `HomePage` (existing, trimmed to the card content; logout button moves to the profile screen footer, keep it on `HomePage` too until chat exists) | inside `AppShell` |
| `/contacts/:tab?` | `ContactsPage`, tab = `friends` (default) \| `requests` \| `add` | tab is in the URL so the rail badge can deep-link to `requests`; unknown tab redirects to `friends`. Plan §3 had `/contacts`; this only adds the optional param |
| `/settings/profile` | `ProfilePage` | page, not a dialog (simpler with the unsaved-changes blocker). Plan §3 `/settings/:tab?` stays for later tabs; `/settings` redirects to `/settings/profile` |

Router change: one layout route `{ loader: requireAuth, element: <AppShell/>, children: [...] }` replaces the current `requireAuth` group. `AppShell` (in `src/app/AppShell.tsx`) renders `AuroraBackground` once, the rail, `ConnectionBanner`, `<Outlet/>`, the Sonner `<Toaster/>`, and calls `useRealtime(...)` (section 5). It also redirects to `/login` when `accessToken` becomes null (forced sign-out after a failed refresh).

Visual language: `login-spec.md` tokens. `GlassPanel` for the frame only; rows are plain (no glass). Inputs 2.75rem / radius 0.75rem, primary action `Button variant="gradient"`, errors in `danger` / `danger-soft`. Light and dark come from existing CSS variables.

### Contacts screen (`ContactsPage`)

Tabs (Radix tabs): **Friends**, **Requests** (count badge), **Add friend**.

- **Friends**: list sorted by name, each row `PersonRow` (avatar, name, "Unfriend" ghost button). "Load more" button when `nextCursor` (explicit button, not infinite scroll: simpler and keyboard-friendly; satisfies "scroll or load more"). Empty state: text + button that switches to `add` tab. Unfriend opens `AlertDialog` (confirm / cancel).
- **Requests**: two sections, "Received" (Accept, Decline, relative time) and "Sent" (Withdraw). Section-level empty states ("No pending requests"). Accept shows a toast.
- **Add friend**: one email field + "Search" button (zod email). Result card = `PersonRow` with the relation action (table below). Neutral "No user found" for 404. No suggestions ever.

| `relation` | Shown on the result row |
|---|---|
| `none` | "Add friend" button |
| `friend` | "Friends" chip (no action) |
| `outgoing_request` | "Request sent" + "Withdraw" (uses `requestId`) |
| `incoming_request` | "Accept" + "Decline" (uses `requestId`) |
| `self` | "This is you", no action |

### Profile screen (`ProfilePage`)

`GlassPanel` with: initials avatar (large, not editable), email (read-only input, `aria-readonly`), display name input, bio textarea with `n/160` counter, Save (`SubmitButton`), then a footer with "Sign out" (`useLogout`). Save is disabled unless the form is dirty. Success: toast, form `reset()` to the saved values, name updates in the rail avatar tooltip and `HomePage` because both read `useSession().user`. Server error: `FormAlert` with `errorMessage(error)`, typed values kept. Unsaved changes: react-router `useBlocker(isDirty)` opens an `AlertDialog` ("Discard changes?" Stay / Discard) and a `beforeunload` listener covers tab close. No autosave.

### Connection indicator (`ConnectionBanner`)

Slim pill at the top of the content area, `role="status"` `aria-live="polite"`, icon `WifiOff`, text "Live updates paused. Reconnecting..." Shown only when status is `disconnected`, or `connecting` after having connected before, and only after it has persisted 2 seconds (avoids flicker on blips and on the expected token-refresh reconnect). Solid `--glass-bg-strong` pill, no motion (fade in only inside `motion-safe:`). The rest of the app stays usable.

## 2. Existing components reused

`GlassPanel`, `AuroraBackground`, `ThemeToggle`, `Button` (`gradient`, `outline`, `ghost`), `Input`, `Label`, `FormAlert`, `SubmitButton`, `FormField`, `errorMessage()`, `ApiError`, `useSession`, `useLogout`, `http()`.

`FormField`, `FormAlert`, `SubmitButton` live in `features/auth/components/FormParts.tsx` and a feature may not deep-import another. First commit moves them to `src/components/common/FormParts.tsx` (mechanical, update auth imports) and gives `FormField` an optional `ns` prop (default `'auth'`) for the error-key namespace. `AuthTitle` and `OrDivider` stay in auth.

New shared components (all in `src/components/common/`): `UserAvatar` (image if `avatarUrl`, falls back to initials on missing or `onError`; sizes `sm|md|lg`; plain `<img>` + one accent gradient, no Radix avatar), `ConnectionBanner`, `PersonRow` (avatar, name, optional subtitle, `actions` slot; used by friends, requests and search result).

## 3. Dependencies to add

`package.json` has neither `@stomp/stompjs` nor a toast library, and `src/components/ui/` has only button, input, input-otp, label.

- npm: `@stomp/stompjs` (v7; needs `reconnectTimeMode` for exponential backoff) and `sonner` (toasts, aria-live built in).
- shadcn components (generated via CLI, the umbrella `radix-ui` is already installed): `tabs`, `alert-dialog`, `textarea`, `skeleton`, `sonner` (replace its `next-themes` import with `useIsDark()` from `@/lib/theme`).
- Not added: avatar, badge, dialog, any date or form library. Relative time uses `Intl.RelativeTimeFormat` in a 10-line `src/lib/time.ts` (`timeAgo(iso, lang)`).
- `vite.config.ts` already proxies `/ws` with `ws: true`; `VITE_WS_URL` already declared. Default socket URL: `VITE_WS_URL ?? ws(s)://<location.host>/ws`.

## 4. Feature folders

```
src/features/profile/
  api.ts                 useUpdateProfile()
  schema.ts              profileSchema (zod), BIO_MAX = 160, NAME_MIN/MAX = 2/50
  components/ProfileForm.tsx, UnsavedChangesDialog.tsx
  pages/ProfilePage.tsx
  index.ts               export { ProfilePage }

src/features/friends/
  api.ts                 queries + mutations (below)
  events.ts              friendEventHandlers: Record<'friend.requested'|'friend.accepted', Handler>
  components/            FriendList.tsx, RequestList.tsx, FindByEmail.tsx, RelationAction.tsx, UnfriendDialog.tsx
  pages/ContactsPage.tsx
  index.ts               export { ContactsPage, friendEventHandlers, useIncomingRequestCount }

src/lib/realtime/
  client.ts              stomp transport (activate, subscribe, backoff, token)
  use-realtime.ts        useRealtime(handlers): lifecycle hook used by AppShell
  index.ts               export { useRealtime }  (types: RealtimeEvent, Handler)
src/stores/connection.ts Zustand { status, everConnected, set... }
src/lib/query-keys.ts    qk (new file, matches plan §4)
src/lib/query-client.ts  QueryClient moved out of providers.tsx so lib and stores can reach it
src/lib/time.ts          timeAgo
src/types/api.ts         + UserSummary, FriendRequest, RelationStatus, Page<T>, UserSearchResult, UpdateMeRequest, RealtimeEvent
src/stores/session.ts    + setUser(user: Me)
```

`lib/` never imports a feature. The dependency goes the other way: `AppShell` passes `friendEventHandlers` into `useRealtime`, so adding chat handlers later is a one-line change there.

## 5. Server data, endpoints and cache

### Query keys (`lib/query-keys.ts`, plan §4 plus search)

```ts
export const qk = {
  friends: ['friends'] as const,                                   // useInfiniteQuery
  friendRequests: (dir: 'incoming' | 'outgoing') => ['friendRequests', dir] as const,
  userSearch: (email: string) => ['userSearch', email] as const,
}
```

`qk.me` from the plan is not used in S4: `Me` already arrives in `AuthResponse` and lives in `useSession`; a second copy would drift. `PATCH /users/me` returns `Me` and `onSuccess` calls `useSession.setUser(me)`. `GET /users/me` is implemented in MSW but not called by S4 (open question 2).

### Endpoints (contract §2.2, §2.3; shapes pinned in section 9)

| Hook | Call | Cache effect |
|---|---|---|
| `useUpdateProfile` | `PATCH /users/me` `{displayName, bio}` | `session.setUser(me)`; toast |
| `useFriends` | `GET /friends?limit=20&cursor=` (infinite, `getNextPageParam: nextCursor ?? undefined`) | key `qk.friends` |
| `useFriendRequests(dir)` | `GET /friend-requests?direction=dir&limit=100` (single page, no paging) | key `qk.friendRequests(dir)` |
| `useIncomingRequestCount` | derives from `useFriendRequests('incoming')`: `items.length`; rail shows `99+` if over 99 or `nextCursor != null` | none |
| `useUserSearch(email)` | `GET /users/search?email=`, `enabled: !!email`, `retry: false`, `staleTime: 0`; 404 is data, not a crash | key `qk.userSearch(email)` |
| `useSendRequest` | `POST /friend-requests` `{toUserId}` | see below |
| `useAcceptRequest(id)` | `POST /friend-requests/{id}/accept` | remove from incoming; invalidate friends |
| `useDeclineRequest(id)` | `POST /friend-requests/{id}/decline` | remove from incoming |
| `useWithdrawRequest(id)` | `DELETE /friend-requests/{id}` | remove from outgoing |
| `useUnfriend(userId)` | `DELETE /friends/{userId}` | invalidate friends |

All mutations are **pessimistic** (no optimistic update): the row shows a pending state, disables its buttons (`mutation.variables === id`), and changes only on success. This satisfies "error keeps the request/person in the list" with no rollback code, and latency is small at ~100 users.

After every mutation, `onSettled` also runs `invalidateQueries({ queryKey: ['userSearch'] })` so a visible search result shows the true relation (this also covers `ALREADY_FRIENDS` / `REQUEST_EXISTS` / `NOT_FOUND`: show the message, the relation refetches).

`useSendRequest.onSuccess(request)`: if `request.status === 'accepted'` (auto-accept), remove the matching incoming item and invalidate friends, toast "You are now friends"; otherwise prepend to `friendRequests('outgoing')`. Removal helper: `setQueryData(key, p => p && { ...p, items: p.items.filter(r => r.id !== id) })`.

Errors: `errorMessage(error)` everywhere, except `FRIEND_REQUEST_LIMIT`: if `details.retryAfterSec > 0` show `friends:limit.retryIn` with `hours = ceil(sec/3600)`, else `errors.FRIEND_REQUEST_LIMIT` ("try again tomorrow"). `http.ts` already copies the `Retry-After` header into `details.retryAfterSec`, so no change there. A `NOT_FOUND` on accept/decline/withdraw means the request was already handled elsewhere: show `errors.NOT_FOUND` and drop the item from the cache.

### Realtime events patch the cache (contract §3.3)

> `friend.requested` | `FriendRequest` | Người nhận lời mời
> `friend.accepted` | `{ user: UserSummary }` | Người gửi lời mời

`events.ts` (handlers receive `(data, queryClient)`):

- `friend.requested` (`FriendRequest`, status pending, `from` = sender): `setQueryData(qk.friendRequests('incoming'))`; if the cache exists and no item has that `id`, prepend. If the cache does not exist yet, do nothing (the first fetch will include it). The rail badge updates because it derives from this same query. Then `invalidateQueries(['userSearch'])`.
- `friend.accepted` (`{ user }`): in `friendRequests('outgoing')` remove items where `to.id === user.id` (patch). For `friends`: `invalidateQueries({ queryKey: qk.friends })`. This is the one deliberate refetch exception to "events patch, don't refetch": the list is server-sorted and cursor-paged, so a client-side insert is only correct when every page is loaded; a refetch of the loaded pages is one small request. Then `invalidateQueries(['userSearch'])`.
- Any other `type` is ignored (`console.debug` in dev). Parse errors are caught and dropped.

Freshness without events: default `staleTime` is 30s and TanStack's `refetchOnWindowFocus` default is on, so friend lists and the badge refetch when the tab regains focus with no extra code. After a reconnect the client calls `queryClient.invalidateQueries()` (active queries refetch, inactive become stale). In S4 that is only friend queries; the chat sprint replaces it with contract §3.4 catch-up. Decline / withdraw / unfriend by the other party and actions from another tab of the same account arrive via these refetches only (requirement Q5).

On sign-out, `lib/query-client.ts` subscribes to `useSession` and calls `queryClient.clear()` when `accessToken` goes from set to null, so the next user never sees the previous user's friends.

## 6. STOMP client lifecycle (`lib/realtime`)

`useRealtime(handlers)` runs in `AppShell`, which only mounts for authenticated routes.

1. `useEffect` keyed on `isSignedIn = !!accessToken` (not on the token value, so token refreshes do not reconnect). Signed in: create transport and `activate()`. Cleanup (logout, forced clear, unmount): `deactivate()`, status to `idle`. React StrictMode double-mount is safe because stompjs v7 `activate()` waits for a pending `deactivate()`.
2. Client config: `brokerURL`, `heartbeatIncoming/Outgoing: 10000` (contract §3), `reconnectDelay: 1000`, `reconnectTimeMode: EXPONENTIAL`, `maxReconnectDelay: 30000` (1, 2, 4, 8... capped at 30s; contract §3.4 says 1, 2, 5, 30 and the difference is cosmetic).
3. **Token on CONNECT** (contract §3): `beforeConnect` sets `connectHeaders = { Authorization: 'Bearer ' + session.accessToken }` on every attempt, so a reconnect after a refresh uses the new token. The token is never in the URL.
4. `onConnect`: status `connected`; subscribe `/user/queue/events`; each message is `JSON.parse`d to `{type, ts, data}` and dispatched to `handlers[type]`. `/user/queue/acks` is not subscribed in S4 (nothing sends yet; the chat sprint adds it). If `everConnected` was already true, run the resync (`invalidateQueries()`); then set `everConnected`.
5. `onWebSocketClose` / `onWebSocketError`: status `disconnected` (stompjs keeps retrying by itself).
6. `onStompError` with header `message` = `TOKEN_EXPIRED` or `UNAUTHORIZED` (pinned in section 9 E2): `await refreshSession()` (existing single-flight); on success stompjs reconnects with the new token in `beforeConnect`; on failure `refreshSession` already clears the session, which triggers cleanup 1 and the `AppShell` redirect to `/login`. Other STOMP errors: stay `disconnected`, let stompjs retry.

`stores/connection.ts` (Zustand): `{ status: 'idle'|'connecting'|'connected'|'disconnected', everConnected: boolean }`. It is client state about this browser tab's socket, not server data, and nothing else in the app owns it.

**Mock transport seam.** The only abstraction: `useRealtime` obtains a transport `{ start(callbacks), stop() }`; real = `createStompTransport()`, and when `VITE_USE_MOCKS === 'true'` it dynamically imports `@/mocks/realtime` (kept out of the production bundle). MSW 2 can intercept WebSocket, but hand-encoding STOMP frames costs more than this seam.

## 7. MSW handlers and mock realtime

All S4 endpoints, in `src/mocks/users.ts` and `src/mocks/friends.ts`, appended to `handlers`. Shapes and errors exactly as section 9, with `delay(300-600)` like auth.

Small refactor so handlers know who is calling: `authResponse()` in `handlers.ts` records `token -> user` and exports `sessionUser(request)` (reads the Bearer header); missing or unknown returns 401 `UNAUTHORIZED`. (Mock `/auth/refresh` always returns 401, so a page reload goes to login, as today.)

| Endpoint | Mock behaviour |
|---|---|
| `GET /users/me`, `PATCH /users/me` | validates displayName 2–50 and bio ≤160 after trim; `400 VALIDATION_FAILED {fields}`; updates the stored user |
| `GET /users/search` | seeded users by exact lowercase email; bad format 400; own email gives `self`; `hidden@webchat.test` and unknown give 404 `NOT_FOUND`; relation and `requestId` computed from the in-memory db |
| `GET /friends` | seed ~25 friends sorted by name, `limit`/`cursor` (cursor = base64 of last index) so paging is testable |
| `GET /friend-requests` | pending only, `direction` required, newest first; seed 2 incoming and 1 outgoing |
| `POST /friend-requests` | 201; reverse pending exists gives `status: "accepted"` (auto-accept); `ALREADY_FRIENDS` / `REQUEST_EXISTS` 409; `limit@webchat.test` gives `429 FRIEND_REQUEST_LIMIT` with `Retry-After: 18000`; after a successful send to `minh@webchat.test`, emits mock `friend.accepted` after 4s |
| `POST .../accept`, `.../decline`, `DELETE /friend-requests/{id}`, `DELETE /friends/{userId}` | per section 9; 404 for unknown or non-pending ids |

`src/mocks/realtime.ts`: `createMockTransport()` plus an emitter; connects after ~300ms with `status: connected`. In dev it also sets `window.mockRealtime = { incomingRequest(), accepted(name), drop(), restore() }`: `incomingRequest()` adds a pending request to the mock db and emits `friend.requested`; `drop()` / `restore()` simulate loss and reconnect (restore triggers the resync path). This is how QA checks the banner, badge and refetch without a backend.

## 8. i18n, errors, accessibility

New namespaces `profile` and `friends` (1:1 with the feature folders; plan §8 had `settings` / `contacts`, same idea, shorter wiring). Register them in `src/lib/i18n.ts` (`resources`, `ns`) and `types/i18next.d.ts`. Keep vi/en key sets identical.

| Namespace | Keys |
|---|---|
| `common` | `nav.messages`, `nav.contacts`, `nav.settings`, `nav.requestsBadge` (aria-label, `{{count}}`), `connection.paused`, `connection.statusLabel` |
| `profile` | `title`, `email`, `emailReadOnly`, `displayName`, `bio`, `bioPlaceholder`, `bioCounter` (`{{count}}`, `{{max}}`), `save`, `saving`, `saved`, `signOut`, `validation.displayNameRequired`, `validation.displayNameLength`, `validation.bioMax`, `unsaved.title`, `unsaved.body`, `unsaved.stay`, `unsaved.discard` |
| `friends` | `tabs.friends`, `tabs.requests`, `tabs.add`, `friends.empty`, `friends.emptyCta`, `friends.loadMore`, `friends.unfriend`, `friends.unfriendTitle`, `friends.unfriendBody` (`{{name}}`), `friends.unfriended`, `requests.received`, `requests.sent`, `requests.emptyReceived`, `requests.emptySent`, `requests.accept`, `requests.decline`, `requests.withdraw`, `requests.accepted`, `requests.sentAt` (`{{time}}`), `search.label`, `search.placeholder`, `search.submit`, `search.notFound`, `search.retry`, `search.validation.emailInvalid`, `relation.add`, `relation.friends`, `relation.requestSent`, `relation.self`, `limit.retryIn` (`{{hours}}`), `nowFriends`, `aria.acceptFrom`, `aria.declineFrom`, `aria.withdrawTo`, `aria.unfriend` (all with `{{name}}`) |
| `errors` (add) | `NOT_FOUND`, `ALREADY_FRIENDS`, `REQUEST_EXISTS`, `FRIEND_REQUEST_LIMIT`; `VALIDATION_FAILED`, `RATE_LIMITED`, `NETWORK_ERROR`, `INTERNAL_ERROR` already exist |

Loading / empty / error per screen:

| Screen | Loading | Empty | Error |
|---|---|---|---|
| Friends | 5 `Skeleton` rows; "Load more" shows spinner | `friends.empty` + CTA to `add` | inline message + Retry button (`refetch`) |
| Requests | 3 skeleton rows per section | per-section empty text | same as above; action errors toast and keep the row |
| Add friend | spinner inside Search button, result area `aria-busy` | none until first search; 404 shows `search.notFound` | network error shows message + `search.retry`; `RATE_LIMITED` via `errorMessage` |
| Profile | form is ready immediately (session user) | n/a | `FormAlert`, values kept |

Accessibility: Radix tabs and AlertDialog give roles, arrow-key navigation, focus trap and focus return. Lists are `<ul>`; every action button has a person-specific `aria-label`. The rail badge has an `aria-label` with the count. When a row is removed, focus moves to the list heading (`tabIndex={-1}`) so it is not lost. Search result region is `aria-live="polite"`. Field errors use `aria-invalid` and `aria-describedby` (as `FormField` does). The banner is `role="status"`. Spinners are the only motion and are fine under reduced motion; fades use `motion-safe:`. Colours come from the AA-checked tokens in `login-spec.md`.

## 9. Backend contract additions (delta to `docs/plan/05-api-contract.md`)

Kam asked the frontend to pin what is open. Everything here follows contract conventions (§0 JSON, camelCase, ISO times, cursor paging `{items, nextCursor}`; §0.1 error body; §0.2 statuses; §5 codes). No new error codes. Kam applies these to the contract; "Where" is the section to edit.

**A. Users (§2.2)**

- A1. `PATCH /users/me` body is partial: `{ displayName?: string, bio?: string | null }`. Server trims both. `displayName` 2–50 chars after trim; `bio` 0–160 chars after trim, `""`/whitespace/`null` all store `null`. Length is Java `String.length()` (UTF-16 units), identical to JS `.length`, so client and server agree. `\n` allowed, no markup interpretation. Unknown fields (including `avatarFileId`, until M5) are ignored. Response `200 Me`. Invalid: `400 VALIDATION_FAILED` with `details.fields` = names from the request body, e.g. `["displayName"]`, `["bio"]`. Where: §2.2, §4 (new row "Bio | 160 chars | `VALIDATION_FAILED`").
- A2. `GET /users/me` returns `200 Me` (already in §2.2; confirm it includes `bio`).
- A3. `GET /users/search?email=`: `email` required, trimmed, matched case-insensitively and exactly. Malformed email: `400 VALIDATION_FAILED {fields:["email"]}`. Response is extended to `200 { user: UserSummary, relation: RelationStatus, requestId: string | null }`: `requestId` is the pending request id when `relation` is `incoming_request` or `outgoing_request`, otherwise `null`. Searching your own email returns `200` with `relation: "self"`. Unknown or hidden: `404 NOT_FOUND`, identical body for both. Recommended: `429 RATE_LIMITED` at 20 searches/minute/user to limit email enumeration. Reason for `requestId`: the UI needs it for Withdraw/Accept/Decline and the contract response has no other way to get it.

**B. Friends (§2.3)**

- B1. `GET /friends?cursor=&limit=`: `200 { items: UserSummary[], nextCursor: string | null }`. Sort by `displayName` ascending, case- and diacritic-insensitive (Vietnamese collation), tie-break by `id`. `limit` default 20, max 100 (larger values are clamped). Bad cursor: `400 VALIDATION_FAILED {fields:["cursor"]}`.
- B2. `DELETE /friends/{userId}`: `204`, idempotent (also `204` if they were not friends). No event to the other user in S4.
- B3. `GET /friend-requests?direction=incoming|outgoing&cursor=&limit=`: `direction` required (else `400 VALIDATION_FAILED {fields:["direction"]}`). Returns only `status = "pending"` as `{ items: FriendRequest[], nextCursor }`, newest `createdAt` first, same `limit` rules (default 20, max 100; the client asks for 100).
- B4. `POST /friend-requests { toUserId }`: `201 FriendRequest`. `status` is `"pending"`, or `"accepted"` when the target already had a pending request to me (auto-accept, per §2.3 rule): then the friendship is created, the reverse request is closed, and the original sender gets `friend.accepted { user: me }`. Errors: `409 ALREADY_FRIENDS`, `409 REQUEST_EXISTS` (I already have a pending request to them), `404 NOT_FOUND` (unknown user), `400 VALIDATION_FAILED {fields:["toUserId"]}` (malformed id or own id), `429 FRIEND_REQUEST_LIMIT`. Both users sending at the same moment must still yield exactly one friendship (serialize on the user pair).
- B5. Limit 30 is a **rolling 24 hours** count of requests created (auto-accepts count, withdraw/decline do not refund). `429 FRIEND_REQUEST_LIMIT` must send the `Retry-After` header (seconds until a slot frees) and `details.retryAfterSec` with the same value, like `RATE_LIMITED` in §0. Where: §2.3, §4.
- B6. `POST /friend-requests/{id}/accept`: `200 FriendRequest` (`status: "accepted"`); only the recipient. Sends `friend.accepted { user: accepter }` to the sender.
- B7. `POST /friend-requests/{id}/decline`: `204`; only the recipient; no event.
- B8. `DELETE /friend-requests/{id}`: `204`; only the sender; no event.
- B9. For B6–B8, an id that does not exist, is not mine, or is no longer `pending` (already accepted, declined, withdrawn) returns `404 NOT_FOUND` (no extra code, no information leak). After decline or withdraw the sender may send a new request (subject to B5).

**C. Realtime (§3, §3.3)**

- C1. Endpoint `/ws` is a plain WebSocket (`registry.addEndpoint("/ws")` without `.withSockJS()`), matching §3. Allowed origins: the web domain (dev goes through the Vite proxy, same origin). The legacy `/ws-chat` SockJS endpoint can stay until the chat sprint but the frontend does not use it.
- C2. Auth on `CONNECT`: native header `Authorization: Bearer <accessToken>` (the frontend sets it on every connect attempt). A `ChannelInterceptor` validates it and sets the STOMP `Principal` name to the user id, so `convertAndSendToUser(userId, "/queue/events", ...)` reaches every session of that user. Missing/invalid token: reply STOMP `ERROR` with header `message: UNAUTHORIZED`, then close. Expired token: `ERROR` with `message: TOKEN_EXPIRED`, then close. Both with a JSON body `{ "error": { "code": "<same code>" } }`. Also when a connected session's access token passes its `exp`, the server sends `ERROR TOKEN_EXPIRED` and closes (§3 already says the connection ends with `TOKEN_EXPIRED`; this pins the frame and the timing). Where: §3 table.
- C3. Heartbeat `10000,10000` (requires a `TaskScheduler` on the simple broker). Subscriptions are allowed only to `/user/queue/events` and `/user/queue/acks`; any other destination is rejected with `ERROR` (matches "Client only subscribes" in §3).
- C4. Event frames are JSON with the §3.3 envelope `{ "type", "ts", "data" }` and `content-type: application/json`. `friend.requested` data = `FriendRequest` with `status: "pending"` (recipient, all devices). `friend.accepted` data = `{ user: UserSummary }` (sender, all devices), also emitted on auto-accept (B4).
- C5. No events are replayed after a reconnect. The frontend refetches the REST lists, so REST must always reflect the true state.
- C6. **Decision, no new events in S4**: no `friend.removed`, no decline/withdraw event, no cross-tab sync event (requirement Q5). Their effects are seen on the next focus/reconnect refetch, and a stale action returns `404 NOT_FOUND` (B9), which the UI handles. If Kam wants them later, additive events fit §6 without changing existing shapes (suggested names: `friend.removed { userId }`, `friend-request.cancelled { requestId }`).

**D. Small clarifications**

- D1. `Me.bio` is `null` when empty (already `string | null` in §1).
- D2. `FriendRequest.status` may be `"accepted"` in a `POST` / `accept` response (it is already in the §1 union).

## 10. Implementation order (small commits on `feat/s4-profile-friends-realtime`)

1. `chore(deps): add @stomp/stompjs and sonner; shadcn tabs, alert-dialog, textarea, skeleton, sonner`.
2. `refactor(common): move FormParts to components/common (ns prop)`; auth imports updated, nothing else changes.
3. `feat(core): api types, query keys, query-client module, session.setUser, time helper, i18n namespaces` (empty vi/en files registered and typed).
4. `feat(shell): AppShell, rail, routes /contacts and /settings/profile (placeholders), UserAvatar, PersonRow`; `HomePage` loses its own background.
5. `feat(mocks): users and friends MSW handlers with sessionUser`.
6. `feat(profile): ProfileForm, schema, unsaved-changes blocker, toasts`.
7. `feat(friends): lists, requests, find by email, relation actions, rail badge, unfriend dialog`.
8. `feat(realtime): connection store, STOMP transport, useRealtime, friend event handlers, reconnect resync, ConnectionBanner, mock transport and window.mockRealtime`.
9. `chore(i18n): add NOT_FOUND, ALREADY_FRIENDS, REQUEST_EXISTS, FRIEND_REQUEST_LIMIT; vi/en parity pass; lint, typecheck, build`.

No test runner exists, so QA is manual against MSW (magic emails and `window.mockRealtime` above). Switching to the real backend only needs `VITE_USE_MOCKS` off once section 9 is implemented.

## 11. Open questions

1. (Kam) Layout review: single centered `GlassPanel` per screen, tabs on Contacts, profile as a page, rail only (no conversation column yet). Is a page better than the dialog suggested in plan §3 for settings?
2. (Kam) `useSession().user` stays the only copy of `Me`; `GET /users/me` is built in MSW but not called. Recommend the same in plan §4 (replace `qk.me` with session). OK?
3. (Backend) Section 9 as a whole, especially A3 (`requestId` in search), B5 (rolling 24h + `Retry-After`), C2 (`ERROR` frames and expiry handling), and C1 (drop SockJS for `/ws`).
4. (Kam, optional) Add `friend.removed` / `friend-request.cancelled` events now instead of C6? Not needed for the MVP criteria; cheaper later.
5. (Kam, optional) Toast when a live `friend.requested` arrives, in addition to the badge. Skipped by default.
6. (Plan 06) Recommend noting there: namespaces `profile` / `friends` instead of `settings` / `contacts`; `lib/query-client.ts`; `useRealtime(handlers)` composed in `AppShell`.
