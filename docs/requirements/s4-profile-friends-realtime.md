# S4 – Profile, friends and realtime connection (frontend)

Covers: M2-01, M2-02, M2-03, M2-04, M2-05, plus the FE side of the S4 technical item (STOMP connection). Sources: roadmap v0.4 section 3 row "S4", stories `02-user-stories-mvp.md`, rules `01-phan-tich-nghiep-vu.md` M2, contract `05-api-contract.md` sections 2.2, 2.3, 3.

## Goal

A signed-in user can edit their profile, find someone by exact email, send and answer friend requests, and see and manage their friend list. Incoming requests and acceptances appear live without a reload, and the user can see when the live connection is lost and restored.

## Design status

`docs/design/Main.dc.html` has only the chat-list shell (a search box "Tìm bạn bè, nhóm" and conversation rows). There is no design for the profile, find-user, requests or friend-list screens, and none for a connection indicator. See Open questions Q1.

## User stories

- M2-01: As a user, I want to update my display name and bio (and avatar, see Q2), so that others recognise me.
- M2-02: As a user, I want to find another user by exact email, so that I can add them without browsing a user list.
- M2-03: As a user, I want to send and withdraw a friend request, so that I can connect with people and undo a mistake.
- M2-04: As a user, I want to accept or decline a friend request, so that I control who becomes my friend.
- M2-05: As a user, I want to see my friends and unfriend someone, so that I can manage my contacts.
- Technical (S4): As a user, I want new friend requests and acceptances to show up live, so that I don't need to refresh.

## Acceptance criteria

All text is an i18n key in `vi` and `en`; errors render by code (`errors.<CODE>`). Every screen works in light and dark and has loading, empty and error states.

### M2-01 Edit profile
- [ ] A signed-in user can open their profile editor and see current display name, bio and email (email read-only).
- [ ] Display name is required, 2–50 characters; a field-level message appears in the current language when invalid, and Save is blocked.
- [ ] Bio is optional; the maximum length is not defined (Q3).
- [ ] Saving shows a success confirmation and the new name appears everywhere the user's name is shown in the app shell without reload.
- [ ] While saving, Save is disabled and shows progress; on server error a message is shown and the typed values are kept.
- [ ] Leaving with unsaved changes does not silently lose them (Q4 for exact behaviour).
- [ ] Avatar: per Q2 (recommended: not in S4; avatar shows initials/placeholder everywhere).

### M2-02 Find by email
- [ ] A search field accepts an email; submitting a malformed email shows an inline validation message and sends nothing.
- [ ] A match shows the person (name, avatar or placeholder) and their relation: none, friend, outgoing request, incoming request, or self; the available action matches the relation (Add friend / Friends / Withdraw / Accept or Decline / none for self).
- [ ] No match shows one neutral "no user found" message. It is the same whether the email does not exist or the user is hidden from search.
- [ ] No suggestions, partial matches or lists are ever shown.
- [ ] Loading state while searching; network error shows a retry.

### M2-03 Send / withdraw request
- [ ] "Add friend" sends a request; the button changes to "Request sent / Withdraw" without reload.
- [ ] "Withdraw" cancels the request; the button returns to "Add friend". The user also sees a list of their outgoing requests with a Withdraw action.
- [ ] If the other person had already sent me a request, sending results in being friends immediately and the UI shows "Friends".
- [ ] Already friends or request already exists: a friendly message, and the UI updates to the true relation.
- [ ] Over the daily limit (30): a friendly message says the limit is reached and to try again tomorrow; the button is not left in a loading state.

### M2-04 Accept / decline
- [ ] An "incoming requests" list shows sender name/avatar, time, Accept and Decline, with a count badge on its entry point.
- [ ] Accept removes the request from the list, adds the person to the friend list, and shows a confirmation.
- [ ] Decline removes the request from the list; the sender is not told on screen (no event exists for it).
- [ ] Empty state: "No pending requests". Error on action keeps the request in the list and shows a message.

### M2-05 Friend list and unfriend
- [ ] The friend list is sorted by name and loads more on scroll or on "load more" (cursor paging).
- [ ] Empty state invites the user to find friends by email.
- [ ] Unfriend asks for confirmation, then removes the person from the list; cancelling changes nothing.
- [ ] After unfriending, the person can be found and added again.
- [ ] Error on unfriend keeps the person in the list and shows a message.

### Live updates (friend events only)
- [ ] When someone sends me a request, it appears in my incoming list and the badge count increases, without reload (`friend.requested`).
- [ ] When someone accepts my request, they appear in my friend list and the request disappears from my outgoing list, without reload (`friend.accepted`).
- [ ] The same update works if the same account is open in two tabs: an action in one tab is reflected in the other (Q5, no contract event for this).
- [ ] No event exists for decline, withdraw or unfriend by the other party; those changes are seen on next load or when the lists are refreshed (Q5).

### Connection status
- [ ] After sign-in the app connects automatically; there is no user action to connect. On sign-out the connection ends.
- [ ] If the connection drops, a non-blocking indicator tells the user live updates are paused (vi/en); the rest of the app stays usable.
- [ ] On reconnect the indicator disappears, and friend lists and request badge show current data (missed events are not lost).
- [ ] If the session expires while connected, the user stays signed in when refresh works; if it fails, they are returned to login as for any other 401.
- [ ] The indicator is readable in light and dark and announced to screen readers; no motion when reduced motion is on.

## Backend dependencies

Backend master today has only `/api/v1/auth/*`. Everything below is missing, so S4 runs on MSW mocks matching the contract until the backend catches up.

| Used by | Needed | Backend today |
|---|---|---|
| M2-01 | `GET /users/me`, `PATCH /users/me` (`displayName`, `bio`) | missing |
| M2-01 (if Q2 = yes) | `POST /uploads`, `POST /uploads/{id}/complete`, `avatarFileId` | missing |
| M2-02 | `GET /users/search?email=` (404 `NOT_FOUND` when none or hidden) | missing |
| M2-03 | `POST /friend-requests`, `DELETE /friend-requests/{id}`, `GET /friend-requests?direction=outgoing` | missing |
| M2-04 | `GET /friend-requests?direction=incoming`, `POST .../accept`, `POST .../decline` | missing |
| M2-05 | `GET /friends`, `DELETE /friends/{userId}` | missing |
| Errors | `ALREADY_FRIENDS`, `REQUEST_EXISTS`, `FRIEND_REQUEST_LIMIT` (429, `Retry-After`) | missing |
| Live | STOMP at `/ws` (plain WebSocket), `/user/queue/events` with `friend.requested`, `friend.accepted`; `/user/queue/acks` | missing; backend has SockJS `/ws-chat` with legacy destinations |
| Reconnect | `TOKEN_EXPIRED` close, heartbeat 10s | missing |

## Out of scope

- M2-06 block users; M2-07 message requests (Should).
- Chat, conversations, `settings.updated` and all other events in section 3.3 (later sprints).
- Avatar upload and cropping, unless Kam answers yes to Q2 (M5 is a later sprint).
- Cover image, birthday, search by phone or username.
- Offline outbox and message catch-up (section 3.4 steps 3–4, chat sprints).

## Open questions

1. Design: Main.dc.html has no profile, find-user, requests, friend-list or connection-indicator screens. Where do they live (settings page, side panel, modal)? Recommendation: Kam or the designer provides a quick wireframe before the Architect starts; otherwise the Architect proposes a layout inside the existing shell for Kam to approve.
2. Avatar in S4? M2-01 includes avatar (<= 5MB, jpg/png/webp, square crop), but it needs the `/uploads` flow (M5, later). Recommendation: ship name + bio only in S4 and show initials as placeholder; add avatar when M5 uploads exist. This saves the crop and upload work in a sprint that is already behind (~13/120 SP done). Note that this leaves M2-01 partly open, so Kam must confirm. Alternative: a mocked upload now, which is throwaway work.
3. Bio maximum length and display-name validation error code are not in the contract or stories. Recommendation: backend to define; FE assumes 160 characters for bio until told, with a counter.
4. Unsaved-changes behaviour on the profile editor. Recommendation: confirm before leaving; no autosave.
5. Contract has no event for decline, withdraw, unfriend, and none to sync two tabs of the same account. Recommendation: accept this for MVP; refetch the lists when the tab regains focus and after reconnect. Backend can add `friend.removed` later if Kam wants it.
6. Contract has no way to count pending incoming requests except fetching the list. Recommendation: use the list length for the badge (about 100 users, small lists).
7. The 429 for `FRIEND_REQUEST_LIMIT` is described as "try again tomorrow", but there is no reset time field. Recommendation: use `Retry-After` if present, otherwise the generic message.
8. Backend gap: the live part cannot be tested against the real server until `/ws` matches the contract. Recommendation: Kam asks the backend owner to prioritise `/ws`, `/user/queue/events` and the friend REST endpoints in the same sprint; FE ships on MSW (including a mock STOMP source) meanwhile.
