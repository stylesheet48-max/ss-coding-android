# SS Coding Master PRD — YouTube Agent Ecosystem

**Document status:** Requirements approved; technical design stage  
**Version:** 0.1 (YouTube Agent Architecture addition)  
**Date:** 2026-12-23  
**Product:** SS Coding Android (`com.stylesheet.sscoding`)  
**Scope:** Product requirements and architecture only. No implementation or coding is authorized by this document.

---

## 1. Approved Architecture Decisions

| ID | Requirement | Approved decision |
|---|---|---|
| YT-01 | Agent execution architecture | **Hybrid** — Local CLI + Cloud Agents |
| YT-02 | YouTube channel management | **Fully Automatic** within user-authorized scopes and configured policies |
| YT-03 | Agent creation model | **Dynamic Agent Builder** — create and configure agents at runtime from approved skills, plugins, and task requirements |

These are product decisions and must be preserved in subsequent design, workflow, and technical documents.

## 2. Product Vision

SS Coding shall remain an Android-first coding IDE while adding an integrated **AI Agent Workspace**. The workspace will let the user build, configure, run, monitor, and improve specialist agents. Those agents will collaborate to operate the user's connected YouTube channel as an automation system.

The existing Google Antigravity CLI and OpenCode CLI installation/integration experience is to remain part of SS Coding. The YouTube Agent Ecosystem is an additional product capability, not a replacement for the IDE or its existing CLI workflows.

## 3. Hybrid Execution Architecture (YT-01)

### 3.1 Local execution
- Reuse the existing Android terminal and PRoot integration as the local execution foundation.
- Provide runtime adapters for Google Antigravity CLI and OpenCode CLI.
- Keep local project files, generated assets, and user-selected local workflows accessible to local agents through scoped workspace access.
- Stream process output, progress, logs, and cancellation state to the Agent Workspace.
- Detect runtime availability, architecture compatibility, storage limits, and process termination.

### 3.2 Cloud execution
- Provide a cloud agent worker for long-running tasks, scheduled workflows, and tasks that must continue when the Android app is closed or the device is offline.
- Run agents in isolated, short-lived or managed workspaces with explicit resource and network policies.
- Store workflow state, job history, generated metadata, and required artifacts in managed cloud storage.
- Support reconnect/resume from the Android client without losing job state.
- Keep provider credentials and YouTube refresh tokens out of the Android WebView and agent prompts.

### 3.3 Orchestration
- A provider-neutral Agent Orchestrator shall assign tasks to local or cloud execution according to availability, task requirements, user settings, and cost/resource policy.
- Antigravity and OpenCode shall be treated as execution providers/adapters, not as the single source of truth for channel state or workflow scheduling.
- Prefer documented machine interfaces such as supported ACP/SDK interfaces where available; use a supervised process adapter only where a stable supported interface is unavailable.
- Normalize task lifecycle states: queued, running, waiting, completed, failed, cancelled, and needs-attention.
- Support retries with bounded exponential backoff, idempotency keys for external writes, and resumable uploads where supported.

### 3.4 Feasibility constraints
- Android local CLI execution is **conditional**, not guaranteed by the existence of the current terminal. Validate Linux ARM64 binary availability, runtime dependencies, authentication flow, process lifecycle, and resource use on supported devices before committing to production support.
- Android background execution cannot be the reliability guarantee for unattended automation. Cloud workers and a server-side scheduler are required for dependable 24/7 or scheduled operation.
- Cloud use is subject to provider account entitlements, authentication, supported headless interfaces, service terms, and operating cost.

## 4. Dynamic Agent Builder (YT-03)

### 4.1 Requirements
- Users can create agents from a natural-language goal, a selected template, or a combination of installed skills and plugins.
- The builder shall generate an agent manifest containing: unique ID, name, purpose, model/provider, instructions, tools, allowed skills, allowed plugins, input/output contract, memory scope, execution preference, retry policy, and permission policy.
- Agents can be versioned, edited, cloned, disabled, tested, and rolled back.
- Agents must be able to request other agents through the orchestrator; direct unrestricted agent-to-agent execution is prohibited.
- A generated agent must pass manifest validation, capability checks, and a test/simulation before it can enter an active production workflow.
- Agent creation must not silently grant new permissions or expand existing OAuth scopes.

### 4.2 Initial YouTube agent roles
The following are initial role templates, not a fixed limit. The Dynamic Agent Builder may create additional specialist agents.

1. Channel Manager / Orchestrator
2. Trend and Viral Research Agent
3. Content Strategy Agent
4. Script and Storyboard Agent
5. Voice and Audio Agent
6. Video Production Agent
7. Thumbnail and Visual Design Agent
8. SEO and Metadata Agent
9. Publishing and Scheduling Agent
10. Analytics and Optimization Agent
11. Community and Comment Management Agent
12. Policy, Copyright, and Quality Review Agent

### 4.3 Dynamic agent lifecycle
Discover capability → propose agent manifest → validate → sandbox test → activate → monitor → evaluate → update or roll back.

## 5. Skills and Plugin Ecosystem

- Skills provide reusable procedures, domain knowledge, and task instructions.
- Plugins provide executable capabilities, external service integrations, and event/tool interfaces.
- Support discovery, installation, version pinning, enable/disable, update, uninstall, dependency resolution, and compatibility checks.
- Every skill/plugin must declare its publisher/source, version, permissions, network destinations, data access, dependencies, and integrity metadata.
- Treat third-party skill and plugin content as untrusted input. Scan and validate manifests; sandbox executable code; restrict file, shell, network, and credential access.
- Skill instructions must never override system policy, user permissions, or channel authorization.
- Agents receive only the skills and tools required for their assigned task (least privilege).

## 6. Fully Automatic YouTube Channel Management (YT-02)

### 6.1 User experience
After the user connects a YouTube channel using Google OAuth and configures the automation policy, routine approved workflows shall execute without asking for approval at every step.

The user can configure channel goals, language, content categories, publishing cadence, privacy defaults, permitted actions, budget/resource limits, and notification preferences.

### 6.2 End-to-end workflow
1. Collect channel context and authorized analytics.
2. Research topics and trends within permitted sources.
3. Rank opportunities against the channel's niche and strategy.
4. Generate content briefs, scripts, storyboards, and production tasks.
5. Produce or import media with rights/provenance checks.
6. Generate thumbnails, titles, descriptions, tags, and other metadata.
7. Run policy, copyright, quality, and metadata validation.
8. Upload and schedule/publish through authorized YouTube APIs.
9. Monitor processing status and published content.
10. Analyze performance and feed findings into future strategy.

### 6.3 YouTube integration
- Use the official YouTube Data API for supported channel and video operations.
- Use the YouTube Analytics API for supported channel/video performance reporting.
- Use OAuth 2.0 for private channel data and write operations. Request the narrowest practical scopes and explain each scope to the user.
- Keep access/refresh tokens in encrypted server-side secret storage; support revocation and disconnect.
- Implement quota accounting, rate limiting, resumable uploads, retries, and audit logs.
- API availability and quota are not unlimited. The default YouTube Data API allocation and method-specific quota buckets must be monitored and must not be represented as guaranteed capacity.
- Do not scrape private account data or bypass YouTube access controls.

### 6.4 Automation policy and safety boundaries
"Fully Automatic" means routine tasks inside the user's explicit configuration can proceed without per-task approval. It does **not** mean unrestricted access.

- Initial Google OAuth consent, channel selection, and policy configuration are mandatory.
- The user must explicitly enable automatic public publishing and define permitted content categories, privacy defaults, and schedule.
- Automatic publishing is allowed only for content that passes configured checks and has documented rights/provenance.
- Deleting videos, permanently deleting comments, changing account ownership/security, changing monetization/payment settings, or expanding OAuth scopes require explicit confirmation.
- Stop or quarantine a workflow when copyright ownership, likeness/voice consent, policy compliance, or account authorization is uncertain.
- Maintain an immutable action log with actor/agent, channel, resource, timestamp, API operation, result, and policy decision.
- Provide emergency pause, per-agent disable, channel disconnect, and token revocation controls.

## 7. Agent Workspace Requirements

The Android UI shall provide:
- Agent dashboard with active, queued, failed, and completed jobs.
- Agent Builder and agent library.
- Skills and Plugins marketplace/manager.
- Local/Cloud runtime selector and runtime health.
- Workflow builder, scheduler, and execution history.
- YouTube channel connection and permission status.
- Content pipeline board: research → planning → production → review → scheduled → published.
- Analytics and reporting dashboard.
- Notifications, failure recovery, logs, and audit history.
- Per-agent, per-workflow, and global pause controls.

## 8. Security, Privacy, and Reliability Requirements

- Enforce least-privilege permissions at user, agent, plugin, workflow, and channel levels.
- Keep secrets out of source code, logs, generated prompts, and client-side storage.
- Use encrypted transport and encrypted credential storage.
- Isolate cloud jobs and untrusted plugin execution.
- Validate file types, upload sizes, URLs, and external tool arguments.
- Protect against prompt injection in fetched pages, comments, transcripts, skill files, and plugin output.
- Require idempotency and duplicate detection for upload/publish actions.
- Support durable job state, bounded retries, dead-letter handling, and operator-visible failure reasons.
- Provide export/delete controls for stored workflow data and disconnect cleanup.

## 9. Acceptance Criteria

1. The IDE remains usable if either agent CLI is unavailable.
2. Local and cloud jobs can be created, monitored, cancelled, and resumed through a common interface.
3. A job can continue in the cloud when the Android app is closed or the device is offline.
4. The system can generate a new agent from a goal and approved capabilities, validate it, test it, and activate it.
5. A newly installed skill/plugin cannot gain permissions without explicit policy authorization.
6. A connected channel can complete an authorized end-to-end test workflow, including a private/unlisted test upload before public publishing is enabled.
7. Routine publishing can run automatically after explicit user configuration and successful rights/policy checks.
8. Destructive or security-sensitive actions are blocked pending explicit user confirmation.
9. OAuth revocation, emergency pause, audit history, retry, and duplicate prevention work reliably.
10. The system exposes quota usage and handles quota exhaustion without repeated uncontrolled retries.

## 10. Delivery Plan (PRD-level; no implementation started)

- **Phase A — Discovery and proof of feasibility:** verify current CLI installation flows, Android ARM64 compatibility, supported headless interfaces, OAuth architecture, and cloud execution requirements.
- **Phase B — Runtime and security design:** define provider adapters, orchestrator, permission model, credential vault, job state model, and isolation boundaries.
- **Phase C — Agent and capability design:** define agent manifests, dynamic builder, skill/plugin contracts, validation, and lifecycle.
- **Phase D — YouTube workflow design:** define channel onboarding, content pipeline, automation policy, API scopes, quota management, and failure handling.
- **Phase E — UX and acceptance design:** finalize screens, states, reporting, notifications, and end-to-end acceptance tests.

No source code, build files, dependencies, or application behavior are changed by this PRD addition.


---

## 11. Built-in Browser + Browser MCP Automation (YT-04)

**Status:** Approved product requirement; architecture reference reviewed; implementation not started.

### 11.1 Core decision

SS Coding shall include its own first-party, in-app Android browser. The YouTube Agent Ecosystem shall interact with websites through this browser using a first-party Browser MCP server. The browser is part of the application, not a link-out to Chrome and not a requirement to install a separate desktop browser extension.

**Browser-first rule:** For website UI tasks—including reading pages, navigating, clicking, typing, scrolling, taking screenshots, uploading user-approved files, entering titles/descriptions/hashtags, and publishing through a website UI—the agent must use the in-app Browser MCP tools. It must not silently switch to direct website APIs, hidden HTTP endpoints, or DOM/network shortcuts as an alternative execution path.

### 11.2 API-key and authentication policy

- Do not require a YouTube Data API key or YouTube API integration for the browser-driven channel workflow.
- Do not ask the user to paste website passwords, session cookies, or API keys into agent prompts.
- The user signs into YouTube and other websites directly in the built-in browser. The browser retains the site's authenticated session using Android WebView's protected app-private profile/storage.
- The agent operates through the already-authenticated browser session and visible website UI, subject to the site's normal authentication and security challenges.
- AI model/CLI provider authentication is a separate concern: use the supported CLI's own sign-in/OAuth flow where available. This browser requirement does not magically remove the need for an authenticated AI runtime.
- No claim of "zero credentials of any kind": website login and model-provider login may still be needed, but users should not need to create/paste a YouTube API key for the specified browser workflow.
- OAuth tokens, browser cookies, passwords, and session storage must never be exposed to agent context, tool output, screenshots, logs, or generated reports.

### 11.3 Browser application requirements

- First-party browser screen embedded in SS Coding, with address/search bar, back/forward, reload, tab switcher, new tab, close tab, desktop/mobile mode, downloads, and browser settings.
- Multi-tab browser session management with per-tab URL, title, loading state, and active/agent-controlled state.
- Persistent authenticated profile with user-controlled clear site data, clear cookies, and sign-out controls.
- Support file upload through Android document picker and downloads through controlled app storage.
- Provide visible browser status when an agent is observing or controlling a tab.
- Provide pause/stop/unlock controls so the user can immediately regain control.
- Support screenshots and page content inspection without exposing password fields, one-time codes, payment fields, or other sensitive values to the agent.
- Preserve normal Android WebView security controls; do not disable TLS validation or broadly grant file access.

### 11.4 Browser MCP tool contract

Expose browser capabilities as a first-party MCP server available to compatible local and cloud agent runtimes. The initial tool contract shall include:

- `browser_list_tabs`: list tabs and agent-control status.
- `browser_open_url`: navigate to a URL.
- `browser_read_page`: read page structure/accessibility information and visible content.
- `browser_find`: find an element by visible text, role, or description and return a fresh element reference.
- `browser_get_page_text`: extract readable page text.
- `browser_screenshot`: capture the visible browser page.
- `browser_computer`: click, type, press keys, hover, scroll, and perform coordinate-based interaction against the latest screenshot.
- `browser_form_input`: fill text fields, select options, and toggle supported controls.
- `browser_batch`: execute a bounded sequence of predictable browser actions.
- `browser_upload_file`: upload a user-selected file through the document picker.
- `browser_handle_dialog`: handle visible alert, confirm, and prompt dialogs.
- `browser_lock`: lock/unlock browser tabs during multi-step agent tasks.
- `browser_get_console` / `browser_get_network`: inspect permitted console and network diagnostics where supported.

Tool names and schemas may be refined during technical design, but all browser interactions must remain auditable MCP tool calls.

### 11.5 Agent interaction loop

The standard interaction loop is:

1. Open the requested website in the built-in browser.
2. Read the page structure and visible text.
3. Identify the next target element and action.
4. Execute one or a bounded set of MCP actions.
5. Re-read the page or capture a screenshot to verify the result.
6. Recover from navigation, modal, stale element, or loading changes by inspecting the page again.
7. Continue until the requested task is complete or requires user input.
8. Report the final result and relevant evidence.

The agent must not assume that a click succeeded. It must verify the resulting page state before proceeding to the next consequential step.

### 11.6 YouTube browser workflow

The YouTube agent shall use the browser MCP for the following UI-driven operations:

- Open YouTube Studio and inspect the currently signed-in channel.
- Read channel/video dashboard information visible to the user.
- Open content creation/upload pages.
- Select and upload the approved media file.
- Enter title, description, hashtags, tags, and other visible metadata.
- Set audience, visibility, scheduling, and other available publishing options.
- Review the final upload form and publishing state.
- Submit the publish/schedule action according to the user's saved automation policy.
- Reopen the relevant page and verify that the video appears with the expected status.
- Read available analytics and comments through the authenticated website UI.

The agent must stop for user intervention if the site requests CAPTCHA, security verification, re-authentication, or an unexpected sensitive confirmation. It must not attempt to bypass those controls.

### 11.7 Permissions and action policy

- Reading pages and screenshots is allowed only for the user-authorized active website/session.
- Navigation, search, scrolling, and ordinary form preparation may be automated within the configured workflow.
- Public publishing is permitted only after the user explicitly enables automatic publishing and defines channel, content, visibility, and schedule policies.
- Before final public publish, the agent must validate the content and the target channel against the configured policy. If a material detail is uncertain or outside policy, pause and ask.
- Deleting videos, permanently deleting comments, account/security changes, payment actions, purchases, and changes to ownership require explicit user confirmation.
- Browser actions must be attributable to an agent, workflow, tab, and timestamp in the audit log.
- Provide emergency stop, per-tab unlock, global browser automation pause, and channel workflow pause.

### 11.8 Technical feasibility and limitations

- **High feasibility** for an Android in-app WebView with a native CDP bridge and an MCP tool server. AntiGem demonstrates this architectural pattern in its Android application.
- A WebView CDP bridge can provide page inspection, screenshots, input events, console diagnostics, and tab control. The exact implementation must be validated against the SS Coding Cordova/WebView architecture; AntiGem's Kotlin implementation is a reference, not a drop-in dependency.
- The current SS Coding app is Cordova/WebView-based, whereas AntiGem's browser implementation is Android-native WebView. A secure native Cordova plugin/bridge is therefore the likely integration boundary.
- Google sign-in and other sites may behave differently inside embedded WebViews. The app must test sign-in compatibility and provide a safe user-driven authentication fallback; do not promise every website will allow embedded login.
- Browser UI automation is inherently more fragile than a stable official API: website layout changes, localization, modals, bot checks, CAPTCHA, session expiry, upload limits, and quota/rate limits can interrupt workflows.
- Browser-based automation does not bypass YouTube policies, account restrictions, copyright rules, or website terms.
- Cloud agents cannot directly control a browser that exists only on an offline phone. Cloud-to-device browser control requires the phone to be online and connected through an authenticated, encrypted bridge; otherwise the job must wait or use a separately provisioned browser session only if the user explicitly permits it.
- Do not promise unattended 24/7 browser control on Android. Reliable scheduled execution requires an online device/browser session or a separately authorized cloud browser session.

### 11.9 Acceptance criteria

1. SS Coding opens and manages websites inside its own browser without launching Chrome.
2. User can sign into YouTube manually in the browser and the session remains available after normal app restarts, subject to site/session expiry.
3. No YouTube API key is required for the browser-driven workflow.
4. An agent can list tabs, open a page, read its structure/text, find a button, click it, type text, scroll, and capture a screenshot through MCP.
5. Agent actions are visibly indicated and can be stopped/unlocked by the user.
6. The agent verifies page state after consequential actions and does not assume success.
7. Sensitive form values and authentication material are redacted from tool results and logs.
8. A test upload can be completed as private/unlisted using the browser workflow before public automation is enabled.
9. Public publishing only proceeds when the user's explicit automation policy permits it.
10. CAPTCHA, re-authentication, security challenges, unexpected confirmations, or policy ambiguity safely pause the workflow.
11. Cloud agents can only control the device browser while the authenticated device bridge is online and authorized.
12. No source code or build configuration is changed as part of this PRD update.
