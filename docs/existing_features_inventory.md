# Existing Features & Architecture Inventory — EngBattle

This document provides a comprehensive inventory of all existing functional modules, architectural patterns, backend endpoints, and frontend components currently implemented in the EngBattle codebase.

---

## 1. System Architecture Overview

- **Backend**: FastAPI (Python 3.11+), SQLAlchemy 2.0 (Async Engine with asyncpg), Pydantic v2 Settings, Redis 7 (caching, OTP, heartbeat presence), Uvicorn.
- **Frontend**: React 18, Vite, TypeScript, TailwindCSS, Axios Interceptors, Lucide Icons, Headless/Modal components.
- **External Services**: Google Gemini API (AI evaluation and exam generation), Cloudinary (avatar storage), VietQR (payment QR code generation), Google GIS (OAuth2).

---

## 2. Comprehensive Inventory of Implemented Features

### Feature 1: Authentication & Authorization (`auth`)
Secure user identity management, token-based authentication, and session control.

* **Backend (`backend/app/api/auth/`)**:
  - `POST /api/auth/register`: User registration with email, username, and password hash (bcrypt). Emits verification OTP.
  - `POST /api/auth/verify-otp`: Verification of registration OTP via Redis storage; activates user and issues tokens.
  - `POST /api/auth/resend-otp`: Re-issue OTP with rate limiting.
  - `POST /api/auth/login`: Authenticates user credentials, sets secure `HttpOnly` refresh cookie, and returns JWT access token.
  - `POST /api/auth/refresh`: Rotates access token using valid `HttpOnly` refresh token.
  - `POST /api/auth/logout`: Clears refresh token cookie and invalidates session.
  - `GET /api/auth/google/config`: Exposes Google Client ID for GIS button initialization.
  - `POST /api/auth/google`: Verifies Google ID token via `google.oauth2.id_token`, auto-provisions or authenticates account.
  - `POST /api/auth/forgot-password`: Generates reset OTP and stores in Redis.
  - `POST /api/auth/verify-reset-otp`: Validates reset OTP and issues temporary reset token.
  - `POST /api/auth/reset-password`: Updates password using validated reset token.
* **Frontend (`frontend/src/features/auth/`)**:
  - Components: [LoginForm.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/auth/components/LoginForm.tsx), [RegisterForm.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/auth/components/RegisterForm.tsx), [ForgotPasswordForm.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/auth/components/ForgotPasswordForm.tsx), [OtpVerificationModal.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/auth/components/OtpVerificationModal.tsx).
  - Hooks: `useLogin`, `useRegister`, `useGoogleAuth`, `useOtpVerification`.
  - Storage: Access token in `localStorage`, refresh token in `HttpOnly` cookie.

---

### Feature 2: Rooms & Matchmaking (`rooms`)
Lobby room management, PIN access, player slot coordination, and host controls.

* **Backend (`backend/app/api/rooms/`)**:
  - `GET /api/rooms`: List available public rooms with pagination, search, and status filters.
  - `POST /api/rooms`: Create a new room (configurable topic, target sentence count, time limit, max players, PIN protection).
  - `POST /api/rooms/join`: Join a room via room code and optional PIN. Validates slot limits.
  - `GET /api/rooms/{room_code}`: Retrieve current room state, participant list, and host info.
  - `POST /api/rooms/{room_code}/ready`: Toggle participant ready status.
  - `POST /api/rooms/{room_code}/start`: Host triggers match transition to `in_progress`.
  - `POST /api/rooms/{room_code}/leave`: Exit room; auto-transfers host role or destroys room if empty.
  - `POST /api/rooms/{room_code}/kick`: Host kicks a participant.
  - `PATCH /api/rooms/{room_code}/settings`: Host updates match duration, target score, or topic.
  - `PATCH /api/rooms/{room_code}/privacy`: Toggle public / PIN-protected room status.
  - `POST /api/rooms/{room_code}/heartbeat`: Refresh participant presence in Redis (`room:heartbeat:{code}:{user_id}`).
* **Frontend (`frontend/src/features/rooms/`)**:
  - Pages: [RoomListPage.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/rooms/components/RoomListPage.tsx), [WaitingRoomPage.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/rooms/components/WaitingRoomPage.tsx).
  - Modals: `CreateRoomModal`, `FindRoomModal`, `RoomInfoModal`, `RoomExitConfirmModal`.
  - Sync Mechanism: Polling every 2.5s with heartbeat pings to sync room participant state.

---

### Feature 3: Battle Arena & Translation Match Engine (`battles`)
Real-time bilingual translation competition between players.

* **Backend (`backend/app/api/battles/`)**:
  - `GET /api/battles/exam`: Retrieve battle exam paragraphs and translation sentences.
  - `POST /api/battles/submit-sentence`: Record player's sentence translation with timestamp.
  - `GET /api/battles/progress`: Retrieve current match progress, player scores, sentence completion count, and remaining time.
  - `GET /api/battles/result`: Calculate and return final match outcome, winner, rating deltas, and detailed score breakdown.
* **Frontend (`frontend/src/features/battles/`)**:
  - Pages: [BattlePage.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/battles/components/BattlePage.tsx), [BattleResultComparisonView.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/battles/components/BattleResultComparisonView.tsx).
  - Features: Paragraph context display, active sentence translation editor, draft persistence in local state, real-time countdown timer, progress polling every 3s.

---

### Feature 4: AI Evaluation & Key Management (`ai`)
Automated grading of translation submissions using Google Gemini API with fallback heuristics.

* **Backend (`backend/app/ai/`)**:
  - `GeminiKeyPool`: Multi-key rotation pool with rate-limit tracking and automatic cooldowns.
  - `GeminiClient`: Async HTTP client (`httpx`) calling Gemini API with JSON Schema output (`responseMimeType="application/json"`).
  - `AIEvaluationService` ([evaluator.py](file:///Users/dungnt/DungNT/EngBattle/backend/app/ai/services/evaluator.py)): Evaluates translated sentences against reference texts across 4 dimensions: Accuracy, Grammar, Vocabulary, Naturalness. Supports single and batch evaluation.
  - Heuristic `AIEvaluator` ([backend/app/api/battles/evaluator.py](file:///Users/dungnt/DungNT/EngBattle/backend/app/api/battles/evaluator.py)): Heuristic fallback evaluator using `difflib.SequenceMatcher` and regex checks when Gemini keys are unavailable.
  - `AISettingsService`: Dynamic sync between database settings and in-memory key pool.

---

### Feature 5: Exams & Topic Management (`exams`)
Question bank comprising bilingual reading articles and sentence-level translation pairs.

* **Backend (`backend/app/api/exams/`)**:
  - `GET /api/exams/topics`: Retrieve distinct exam topics and sentence counts.
  - `GET /api/exams`: Paginated list of exam sets.
  - `GET /api/exams/random`: Fetch random exam set filtered by topic or difficulty.
  - `GET /api/exams/{exam_id}`: Retrieve detailed exam including all sentences and reference translations.
  - `POST /api/exams`: Admin/Creator endpoint to store manual exam sets.
  - `POST /api/exams/generate`: Automated AI exam generator (`ExamGenerator`) producing articles and translation pairs via Gemini.
* **Frontend**:
  - Integrated into Room creation topic selector and Admin Exam Studio tab.

---

### Feature 6: User Profile & Gamification Stats (`profile`)
User identity customization, historical performance tracking, and ELO ranking.

* **Backend (`backend/app/api/profile/`)**:
  - `GET /api/profile/me`: Return authenticated user profile, tier, ELO rating, match win/loss records.
  - `PATCH /api/profile`: Update display name, bio, target level.
  - `POST /api/profile/avatar`: Upload custom avatar image via Cloudinary or select preset avatar.
  - `GET /api/profile/quotas`: Retrieve daily quotas (AI exam generation remaining).
* **Frontend (`frontend/src/features/profile/`)**:
  - Components: [ProfileSetup.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/profile/components/ProfileSetup.tsx), [ProfileSettingsModal.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/profile/components/ProfileSettingsModal.tsx), [ProfileDropdownModal.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/profile/components/ProfileDropdownModal.tsx).

---

### Feature 7: Subscriptions & VietQR Payments (`payments` / `subscription`)
Pro membership monetization via VietQR banking transactions.

* **Backend (`backend/app/api/payments/`)**:
  - `GET /api/payments/plans`: List active membership plans and pricing.
  - `POST /api/payments/create-order`: Generate payment order with unique payment transfer code.
  - `GET /api/payments/orders/{order_code}/status`: Check status of a pending order.
  - `POST /api/payments/orders/{order_code}/confirm-transfer`: User flags transfer as sent.
* **Frontend (`frontend/src/features/subscription/`)**:
  - Components: [UpgradeProModal.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/subscription/components/UpgradeProModal.tsx) (VietQR render, payment instructions, polling for order completion).

---

### Feature 8: Admin Dashboard & RBAC (`admin`)
Privileged administrative portal for platform monitoring and management.

* **Backend (`backend/app/api/admin/`)**:
  - `GET /api/admin/stats`: KPI metrics (Total users, active battles, revenue, AI latency).
  - `GET /api/admin/users`: User list with search, filter by role/tier/status.
  - `GET /api/admin/users/{user_id}`: Detailed user audit and history.
  - `PATCH /api/admin/users/{user_id}/status`: Ban / unban user account.
  - `PATCH /api/admin/users/{user_id}/role`: Elevate or revoke user roles (`user` / `admin`).
  - `PATCH /api/admin/users/{user_id}/tier`: Upgrade or downgrade user tier (`FREE` / `PRO`).
  - `GET /api/admin/rooms`: Monitor active and archived game rooms.
  - `GET /api/admin/payments/orders`: View payment order history with filters.
  - `POST /api/admin/payments/orders/{order_id}/approve`: Manually approve order and activate PRO tier.
  - `POST /api/admin/payments/orders/{order_id}/cancel`: Reject or cancel order.
  - `GET /api/admin/payments/vietqr-settings`: Fetch bank account and VietQR configuration.
  - `PUT /api/admin/payments/vietqr-settings`: Update payment recipient credentials.
  - `GET /api/admin/ai-settings`: Fetch active Gemini AI model and key pool configuration.
  - `PUT /api/admin/ai-settings`: Update Gemini AI keys and hyperparameters.
* **Frontend (`frontend/src/features/admin/`)**:
  - Pages & Tabs: [AdminDashboardPage.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/admin/components/AdminDashboardPage.tsx), [AdminOverviewTab.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/admin/components/AdminOverviewTab.tsx), [AdminUsersTab.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/admin/components/AdminUsersTab.tsx), [AdminBattlesTab.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/admin/components/AdminBattlesTab.tsx), [AdminExamStudioTab.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/admin/components/AdminExamStudioTab.tsx), [AdminAISettingsTab.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/admin/components/AdminAISettingsTab.tsx), [AdminPaymentsTab.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/admin/components/AdminPaymentsTab.tsx), [AdminUserDetailModal.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/admin/components/AdminUserDetailModal.tsx).

---

## 3. Preliminary Technical Observations & Audit Flags

| Area | Current Implementation | AGENTS.md / Sprint Compliance Note |
| :--- | :--- | :--- |
| **Real-time Sync** | HTTP Polling (`setInterval` 2.5s in Waiting Room, 3s in Battle) + Redis Heartbeat | Sprint planned Redis Pub/Sub WebSocket Hub; polling is currently in place. |
| **Fallbacks** | Heuristic `AIEvaluator` fallback (`backend/app/api/battles/evaluator.py`) when Gemini keys exhausted | **Rule 3 Violation Risk**: Fallback must be explicitly reviewed and confirmed by user. |
| **Automated Tests** | `backend/tests` is currently empty | **Rule 2 Quality Gate**: Features require test coverage before production readiness verdict. |
| **Comments & Docstrings** | Mixed comments (some explain "why" or include inline explanations) | **Rule 4**: Must be strictly English, capability only, zero "why" comments. |
| **Hardcoding** | Default models and cooldown values defined in constants | Must inspect configurable items to ensure proper separation via settings. |

---

## 4. Suggested Review Sequence

1. **Phase 1: Foundation & Security** — Authentication, Authorization, RBAC & Profile (`auth`, `profile`, `admin/users`)
2. **Phase 2: Core Domain & Data** — Exams & Question Bank (`exams`, `admin/exams`)
3. **Phase 3: Match Coordination & Presence** — Rooms, Lobby & Matchmaking (`rooms`, `admin/rooms`)
4. **Phase 4: Game Execution & Real-time Engine** — Battle Arena & Submissions (`battles`, `admin/battles`)
5. **Phase 5: AI Evaluation & Resilience** — Gemini AI Client, Key Pool & Evaluator (`ai`, `admin/ai-settings`)
6. **Phase 6: Monetization & Integration** — VietQR Payments & Subscriptions (`payments`, `subscription`, `admin/payments`)
