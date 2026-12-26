# Designing Software With "Concepts": Reading Notes on Daniel Jackson's *The Essence of Software*

These reading notes synthesize publicly available free materials for Daniel Jackson's *The Essence of Software: Why Concepts Matter for Great Design* (Princeton University Press, 2021)—authored by the creator of the Alloy specification language. Rather than reading the full book, these notes cover the materials published on https://essenceofsoftware.com/:
- **Sample Chapters** (https://essenceofsoftware.com/posts/sample-chapters/): Chapter 1 (*Why I Wrote This Book*, `eos-intro-sample-chapter.pdf`) and Chapter 11 (*Concept Integrity*, `eos-11-concept-integrity.pdf`);
- **Book Distillation**: *The Essence of the Essence* (https://essenceofsoftware.com/posts/distillation/);
- **Four Concept-Design Tutorials** (https://essenceofsoftware.com/tutorials/): *Concept state* (`concept-basics/state/`), *Concept purposes* (`concept-basics/purpose/`), *Operational principles* (`concept-basics/principle/`), and *Concept composition and sync* (`concept-basics/sync/`).

Together, these materials answer core design questions: what a software **concept** is and how it differs from functions, objects, or modules; how to specify a concept's state and actions cleanly; why every concept needs its own **purpose** and **operational principle**; how concepts compose via **synchronization** while preserving **integrity**; and how to diagnose overloaded, redundant, or entangled features.

## Sample Chapter 1: *Why I Wrote This Book*

The sample PDF (21 pages) includes the full table of contents—Part I *Motivation* (Ch. 1–3: Why I Wrote This Book, Discovering Concepts, How Concepts Help), Part II *Elements* (Ch. 4–8: Structure, Purposes, Composition, Dependence, Mapping), Part III *Principles* (Ch. 9–11: Specificity, Familiarity, Integrity), and *Questions to Remember*—plus Chapter 1 (pp. 9–13).

Trained originally in physics (drawn to compact laws like $F = ma$), Jackson spent three decades in formal methods building **Alloy**, a language for describing and automatically analyzing software designs. Yet he came to see that the essence of software does not reside in any logic or verifier: formal methods check whether code conforms to a specification, whereas the deepest problems are **design** problems.

Following architect Christopher Alexander, Jackson defines design as creating a form to fit a human context. For software, that means deciding observable behavior—what controls it offers and how it responds. Unlike correctness, design is not binary right-or-wrong, but better-or-worse. While computer science built a rich vocabulary for **internal design** (code modularity, maintainability, performance), user-facing **conceptual design**—which determines whether an application is actually useful—lacked a corresponding theory. Software engineering narrowed toward defect elimination (yet no amount of debugging rescues a flawed design), HCI drifted toward novel interaction media and narrow empirical metrics, and mainstream "design thinking" or Agile processes remain **content-free**: they describe *how* to run a process, not *what* makes a specific design good.

Alloy taught Jackson a decisive lesson about **clarity**: many design flaws surfaced merely by writing the design down precisely—before running any analyzer. (Michael Jackson once joked that software quality would improve if designers had to write specs in Latin.) The 1984 Apple Macintosh succeeded not from superior internals, but because folders gave users an immediately intelligible conceptual model compared to cryptic Unix move commands.

Although conceptual models have been praised since the 1960s, "concept" remained vague. Attempting to give concepts concrete structure revealed why: Facebook's "Like" is neither a single function/action (that omits state) nor an object (it captures a *relation* between users and items), and it is inherently **polymorphic/generic** across posts, comments, and pages. Jackson frames the book as opening a disciplined conversation grounded in real apps and their failures.

## Sample Chapter 11: *Concept Integrity*

**Concept integrity** requires that when multiple concepts are composed into an application, each concept continues to behave according to its own (application-independent) definition. Each concept acts like a small state machine governing its own state and actions; **synchronizations** coordinate actions across concepts without allowing one concept to directly mutate another's state or alter its action semantics. Synchronization can *restrict* allowed behaviors, never introduce behaviors impossible for a concept on its own.

When frameworks allow backdoor coupling, bugs creep in, or designers hack a concept for an app's special needs, integrity breaks. Chapter 11 analyzes three escalating cases.

### Case 1: The Vengeful Restaurateur (Obvious Violation)

A dining app composes two concepts: **Reservation** (*OP: reserve a table and arrive on time -> get a table*) and **Review** (*OP: aggregate score reflects individual ratings*), synchronized so only diners with a reservation can review a restaurant. This sync restricts behavior while preserving both concepts' definitions.

Suppose an angry restaurateur hacks the app so a diner who leaves a bad review can still book again, yet arrives to find no reservation and no table—despite no cancellation action ever occurring. This breaks Reservation's integrity: its operational principle no longer holds, and no legal sync can explain it.

By contrast, suppose a malicious rule automatically triggers Reservation's `cancel` action (emitting a cancellation notification) whenever a diner leaves a bad review. Annoying and hostile, yes—but *not* an integrity violation, because Reservation's specification never restricted *who* could cancel, so the behavior remains intelligible within Reservation's own semantics.

### Case 2: Typeface Formatting (An Unsolved Design Dilemma)

Early word processors paired **FormatToggle** (bold, italic, underline—toggling twice restores the original state) with **Typeface** (picking a font). PostScript separated bold and italic into distinct font files, yet editors preserved both concepts cleanly by mapping toggles across Regular / Bold / Italic / Bold-Italic.

Professional font families broke that equilibrium by adding weights (Light, Semibold, Black), optical sizes, and naming variants (Oblique vs. Italic). In Apple TextEdit with 6-variant Helvetica, toggling Bold twice on *Helvetica Light* jumps to *Helvetica Bold* and then *Helvetica Regular*—never returning to Light, violating FormatToggle's involution semantics. Apple's Pages hides special-case state to restore Light, creating new edge-case surprises. In Adobe InDesign, creating a font-independent "Emphasis" character style set to `Italic` works on *Times Regular* (`Times Italic`) but fails on *Helvetica Regular* (whose italic face is named `Helvetica Oblique`). No clean reconciliation has emerged: FormatToggle and rich Typeface families remain fundamentally at odds.

### Case 3: Google Drive (Non-Subtle, High-Cost Violation)

Jackson tried backing up his wife's Google Drive files by syncing Drive to a local folder included in her laptop's cloud backup. The strategy failed catastrophically—illustrated by a real user who moved `book.gdoc` and `book.pdf` *out* of the local Google Drive folder. Sync dutifully propagated the deletions to the cloud. While `book.pdf` survived locally, opening `book.gdoc` the next day returned *"Sorry, the file you have requested does not exist."* The work was permanently lost.

Why? **Synchronization** promises identical copies on both sides with changes (including deletions) propagated symmetrically. Yet Google Drive mixes Sync with **CloudApp**: ordinary files copy real bytes locally, whereas `.gdoc` files store only a cloud URL stub. Violating Sync's claimed polymorphism across file types shattered user mental models—a conceptually fixable integrity violation left unaddressed.

### Lessons and Practical Rules From Chapter 11

- Synchronization may *remove* behaviors of a concept, never *add* behaviors inconsistent with its standalone specification.
- Whenever users hit confusing usability failures, check whether another concept is secretly interfering with the failing concept.
- Verify that concepts claiming polymorphism truly behave uniformly across all target types (as Google Drive failed to do).

Figure 11.5 summarizes the three principles from Chapters 9–11: **Specificity** (1:1 correspondence between concepts and purposes—avoiding redundant, purposeless, overloaded concepts, or unserved purposes), **Familiarity** (reusing the same concept for the same purpose across apps), and **Integrity** (preserving each concept's semantics under composition).

## Book Distillation: *The Essence of the Essence*

*(Jackson cautions that this distillation is dense and example-light, intended for experienced engineers; newcomers should watch his ACM Tech Talk first.)*

### Software Design and Its Three Levels

Software design operates across three layers:
1. **Physical**: color, typography, layout (grounded in human ergonomics and perception);
2. **Linguistic**: icons, labels, terminology (grounded in shared culture and language);
3. **Conceptual**: underlying semantics—available actions, effects, and user-visible state structure.

The conceptual layer is foundational. While physical and linguistic design now benefit from mature UX heuristics and polished component libraries, conceptual failures derail users far more severely.

### Defining a Concept

Prior disciplines—mental models, Fred Brooks's *conceptual integrity*, domain modeling, and formal methods—all recognized abstract state models, yet never isolated a reusable, user-facing unit of modularity: whole models are too coarse, while classes/entities are too fine (missing multi-object relations).

Jackson defines a **concept** as a reusable, user-facing unit of functionality serving a single clear, intelligible **purpose**, maintaining its own minimal **state**, and interacting via atomic **actions** (user-initiated or system-initiated). For example, `Upvote` tracks only the relation between items and user *identities* (enough to prevent duplicate votes, excluding irrelevant fields like user names).

### Independence, Polymorphism, and Reuse

Every concept is defined **independently**, referencing no other concept. Users grasp a new social app instantly because posts, comments, upvotes, and friends can each be understood separately and reused from prior experience (**familiarity**). **Polymorphism** enforces independence: define `Comment<Item>` over an opaque type parameter `Item` rather than hardcoding `Post`. Concepts can even be implemented as reusable full-stack modules (demonstrated in Santiago Perez De Rosso's Deja Vu platform).

### Concept Structure: State, Actions, Purpose, and Operational Principle

- **Local State**: A concept defines a local relational data model (scalars, sets, relations), visible in principle to users—avoiding bloated global domain ontologies.
- **Atomic Actions**: Actions read/write state, may carry preconditions (blocking when false), and may be nondeterministic—provided any nondeterminism is exposed through output parameters so state remains a function of action history (e.g., `assignSeat` outputs the chosen seat). Modularity by concept also makes automated analysis (e.g., in Alloy) far more tractable.
- **Purpose**: Every individual concept—not just the whole app—must carry a distinct purpose explaining *why* it exists. Purposes separate look-alike features hidden behind one button: `Upvote` (crowd-ranked quality), `Reaction` (emotional feedback to author), `Recommendation` (preference learning), and `Profile` (ad targeting).
- **Operational Principle (OP)**: Borrowed from Michael Polanyi, an OP is an archetypal scenario demonstrating *how* the concept achieves its purpose—distinguishing essential intent from arbitrary edge cases. Unlike exhaustive use cases, an OP tells the core story (e.g., Trash: delete -> restore, or delete -> empty -> space reclaimed; Style: apply style to two items -> update style -> both update; Schindler's PORT elevator: enter floor -> receive car letter -> ride to destination).

### Composition, Synchronization, Synergy, Dependence, and Mapping

- **Synchronization**: Inspired by Hoare's CSP, syncs are atomic reactive rules coordinating actions and passing parameters across concepts via an external mediator—never via direct concept-to-concept calls—guaranteeing integrity. Missing helpful automation is **under-synchronization** (e.g., Zoom not lowering a raised hand after unmuting/speaking); intrusive automation is **over-synchronization** (e.g., deleting a calendar event automatically declining an invitation).
- **Decomposition & Synergy**: Conflicting purposes behind one UI feature (like Facebook's "Like" combining Upvote, Reaction, Recommendation, and Profile—where an "Angry" reaction boosts a post's feed score) signal a need to decompose into synced single-purpose concepts. Conversely, **synergy** arises when combining concepts yields super-additive value (Apple making Trash a Folder so normal drag-to-move also restores files)—though forced synergy can backfire (an Outlook version filing connection-failure logs inside email folders, which could not be delivered when connections failed).
- **Dependence Graphs**: Though conceptually independent, concepts form a contextual **dependence graph** within a specific app (e.g., `Comment` makes sense only if `Post` is present), guiding documentation order, feature subsets/product families, and build order.
- **Concept Mapping**: Connects concepts to UI gestures and views. Poor mappings create notorious bugs—such as Gmail applying `Label`s to conversations rather than individual messages, or maintaining a strict filter-view invariant that makes items vanish under a user's cursor.

### Why Testing and Prototyping Alone Fall Short

User testing and prototyping validate mappings and catch glaring flaws, yet generate-and-test cannot navigate huge design spaces or expose rare social/technical misfits (e.g., ticket scalpers exploiting a ticketing concept). Design catalogs of proven concepts capture transferable design knowledge.

### The Three Concept Design Principles

1. **Familiarity**: Prefer established concepts over novel ones so users bring existing mental models and designers inherit known failure modes.
2. **Specificity**: Maintain a 1:1 bijection between purposes and concepts—no purposeless concepts, no unserved purposes, no **redundancy** (two concepts for one purpose), and no **overloading** (one concept serving multiple purposes, analogous to Nam Suh's Independence Axiom in mechanical design). Overloading stems from four root causes:
   - *False convergence* (mistaking two distinct goals for one);
   - *Denied purpose* (ignoring a genuine user need);
   - *Emergent purposes* (users repurposing an old concept);
   - *Piggybacking* (bolting a new purpose onto an existing concept).
3. **Integrity**: Each composed concept honors its standalone semantics (as violated by Google Drive sync on `.gdoc` files).

### Comparison With Related Approaches

- **Concept maps & concept lattices**: Useful for knowledge representation or static taxonomies, but lack behavioral semantics and structured relations for software design.
- **Conceptual modeling**: Focuses on discovering ontological/domain facts rather than inventing modular socio-technical concepts; lacks a clear unit of modularity between whole model and single entity.
- **Objects & classes**: Real-world behaviors span *relations* among objects rather than belonging naturally to one object; OO patterns often leak implementation bias and violate Parnas's modularity.
- **Domain-Driven Design (DDD)**: Shares problem-domain focus; DDD's bounded contexts operate at system/service scale, whereas concepts provide finer-grained *intra-application* modularity and emphasize reusing standard concepts rather than bottom-up domain invention. The two complement each other well.
- **Feature-oriented development & cross-object modularity (AOP/subjects/roles)**: Handle non-user-facing increments (like caching), but features and aspects are generally neither mutually independent nor portable across apps.
- **Feature interaction (telecom)**: Directly corresponds to integrity violations; telecom priority schemes mirror resolving nondeterminism during concept composition.
- **Microservices**: Conceptually, a concept is a *nanoservice* focused on a single purpose—unlike microservices, which bundle app-specific domains and rarely achieve cross-app independence.

### Practical Strategies

Jackson lists actionable tactics: design new features with explicit purpose + OP; reuse familiar concepts; inventory an app's concepts and dependence graph to spot differentiators, pain points, and dead weight; generalize concepts polymorphically; decompose overloaded concepts and eliminate redundant ones; audit under-/over-synchronization; partition global DB schemas into per-concept local data models; and structure user documentation around concepts in dependency order.

*(Endnotes range from empiricism, content-free processes, and verification pitfalls to pasta sauce, ice dams, and CSS pixel definitions.)*

## Tutorial 1: *Concept State* (May 23, 2023)

### Role of State: Memory, Not Ontology

While OPs explain typical usage, a **state machine** precisely pins down every edge case and serves as a direct bridge to code and schemas. Jackson models state **relationally** (inspired by Alloy): abstract enough to avoid premature implementation commitments, yet trivially translatable into SQL tables, document stores, or in-memory structures.

Beginners often confuse concept state with an ontological knowledge graph. In reality, **state is simply the concept's runtime memory**: include only what actions need to remember, and nothing more. In a `Group` concept, store membership and owner roles (needed for posting/approval checks), but store join dates *only* if new members are barred from viewing earlier messages. In a library app, `Hold` stores only book and user *identities*—never book titles (owned by `Catalog`) or emails (owned by a user/contact concept).

### Defining State With Relations and Sets

A state consists of sets (1-column tables), binary relations (2-column tables), and multirelations ($n$-column tables):

```alloy
invited: User -> User
invited: User -> User -> one Date
```

Alternatively, reify invitations as objects with projections:

```alloy
from, to: Invitation -> one Person
date: Invitation -> one Date
Pending: set Invitation
```

Prefer subset declarations (`Pending: set Invitation`) over boolean flags (`isPending: Invitation -> one Bool`): subsets simplify relational navigation (`Pending.from`) and encode structural invariants directly—compare `remindOn: Pending -> one Date` (every pending invitation has a reminder date) against the weakened `remindOn: Invitation -> lone Date`, which loses the invariant. Extended entity-relationship (EER) diagrams represent such subset inclusions visually.

### Principles for Designing Concept State

- **Sufficiency**: Remember enough history to enforce future actions (e.g., `Upvote` remembers voters to stop duplicate votes).
- **Necessity**: Omit unused fields (unless deliberately retaining data for anticipated features, such as rejected posts in `Moderation`).
- **Relation direction**: Align with primary lookup direction (e.g., `contents: Folder lone -> set Object` rather than `parent`), and interpret every relation consistently.
- **Unordered relationships**: Model symmetric relationships like `friends: User -> User` by storing both `(u1, u2)` and `(u2, u1)`.
- **Most abstract structures**: Use sets rather than sequences whenever ordering is unneeded by actions; attach timestamps and let UI mapping sort for display.
- **Abstract & richer abstract types**: Replace `Int` with opaque `TicketId` when arithmetic is irrelevant; replace `String` with `EmailAddress` to signal format invariants.
- **Polymorphism & carrier types**: Parameterize external types (`Hold<User, Item>`, instantiated as `Hold<User.User, LibraryCatalog.Book>`), reusing a concept's name for its primary carrier set (`Post.Post`).
- **No external types**: Never import another concept's type directly inside a concept's state (`upvotes: Post -> set Vote` is forbidden; write `concept Upvote<Item>`). This rule mechanically enforces polymorphism and independence.
- **Primitive types & sequences**: Standard primitives (`String`, `Integer`, `Bool`) are global; use `seq` only when sequence order is essential (e.g., `transcript: seq (Query + Response)`).
- **Concepts aren't classes**: Never write `concept User { state friends: set User }` imagining per-instance fields. A concept is a state machine over identity tokens—write `concept Friend<User> { state friends: User -> User }`.

*(Background note references implementation bias, VDM roots, algebraic-spec critiques, and Carroll Morgan's statistics-bag example.)*

## Tutorial 2: *Concept Purposes* (September 11, 2023)

Design wisdom begins by shifting from *"What?"* to *"Why?"*—not only for the whole product, but for each individual concept. Giving every concept an explicit **purpose** prevents bloated feature accumulation and clarifies intent for users. Jackson cites Melania Trump accidentally "favoriting" a tweet mocking her husband—mistaking Twitter's public `Upvote`-like Favorite for a private `Bookmark` (which Twitter had not yet built) because Favorite's purpose was unclear.

Examples of sharp purposes:
- **Trash** (1984 Macintosh): *allow undeletion* (not make deletion easier).
- **Style**: *maintain document consistency by updating a group of elements at once* (not basic formatting).
- **Notification**: *direct attention to relevant activity* (often corrupted into engagement bait).
- **AuthenticationToken** (OAuth): *grant scoped third-party access that can be revoked independently per party*.

### Criteria for a Good Purpose

1. **Need-focused**: Grounded in concrete user value (*"rank items via crowdsourced approval"* rather than *"express approval"*).
2. **Specific**: Tailored to this concept (*"save typing effort"* rather than *"grow Gmail's user base"*).
3. **Evaluable**: Provides a crisp test of the design (*"allow undeletion"* rather than *"prevent accidental deletion,"* which depends on unpredictable user psychology).

### Specificity Against Overloading

Every concept should serve **at most one** purpose. Overloading creates unavoidable tensions:
- **Facebook Reaction**: Entangles ranking approval with emotional feedback, making an "Angry" reaction upvote the post.
- **Facebook Friend**: Entangles access control (who sees my posts) with content filtering (whose posts I see), preventing asymmetric preferences.

This echoes Parnas's warning against multi-purpose procedures and Nam Suh's Independence Axiom.

## Tutorial 3: *Operational Principles* (August 2, 2022)

An **operational principle (OP)**—introduced by Michael Polanyi and brought to software by Michael Jackson—is a defining story of the form *"if you perform these actions, this outcome follows, fulfilling the concept's purpose"* (e.g., requesting a library book -> email alert upon arrival; inserting bread and depressing the toaster lever -> toast pops up).

### OP vs. Use Cases vs. Full State Machines

Unlike use cases (which try to exhaustively enumerate success and failure flows at UI-click granularity), OPs are brief and selective. For a digital snooze alarm, two OPs capture the core idea—(1) set alarm & turn on -> rings at alarm time; (2) press snooze while ringing -> stops, then rings again after `SNOOZET`—plus a third clarifying persistence (*alarm time persists across days and snoozes*). Edge cases (snoozing twice, turning off mid-snooze) are fully specified by the compact state machine instead:

```
state
  alarmTime, ringTime, now: Time
  on: Bool
  ringing: Bool = on && 0 < (ringTime - now) < RINGT

actions
  setAlarmTime (t: Time)
    alarmTime := t
  tick (t: Time)
    now := t
  alarmOn ()
    on := true; ringTime := alarmTime
  alarmOff ()
    on := false;
  snooze ()
    if ringing
      ringTime := ringTime + SNOOZET
```

*(Exercises: (1) What relation must hold between `SNOOZET` and `RINGT`, and why? (2) What happens if `alarmTime` is set just before `now`?)*

While all scenarios follow mathematically from the state machine, OPs separate *archetypal* scenarios that reveal intent from incidental legal traces (like waiting until the final millisecond before snoozing).

### Multiple OPs, Generalization, and Avoiding the "User Goal" Trap

Some concepts require two OPs to show what makes them distinct—for instance, **Trash** (restore *and* empty-to-reclaim), **Password** (matching password authenticates *and* wrong password rejects), and **Personal Access Token** (delegation *and* revocation—without revocation, a password suffices). When drafting, start with a contextualized OP (`PreviousRecipientCompletion` in email), then generalize to its reusable essence (`Autocompletion`).

Do not confuse a concept's **purpose** with an individual **user goal**:
- Neither a successful login nor a failed login alone captures `Password`'s purpose—the purpose lies in distinguishing the two.
- Multi-user concepts like `Upvote` require multiple users voting on multiple items to demonstrate ranking.
- Dismissing "secondary" goals misses the point: `ShoppingCart`'s purpose is *uncommitted selection* (add/remove multiple items), not instant checkout (which `BuyNow` handles more simply).

### Guidelines for Writing OPs

- Anchor every OP to the concept's true **purpose**.
- Include a **complete action history** long enough to exhibit the purpose (registering a password means nothing without a subsequent login).
- Keep to **one concept** per OP (login + view friend's post + comment mixes three concepts).
- Write in terms of **abstract actions and state**, never UI micro-steps (buttons, form fields).

## Tutorial 4: *Concept Composition and Sync* (September 14, 2022)

### Decomposing a URL Shortener (Yellkey)

Yellkey shortens URLs into ordinary English words that expire after $t$ seconds. Combining shortening with expiration makes Yellkey non-reusable in non-expiring shorteners (TinyURL, Google Forms). Decomposing yields two polymorphic concepts:
1. **`Shorthand<Target>`**: maps short words (`shorthands`) to arbitrary `Target` objects via `register`, `unregister`, and `lookup` (reusable for file paths or UI commands).
2. **`ExpiringResource<Resource>`**: tracks short-lived `active` resources and `expiry` times via `allocate`, `deallocate`, `renew`, and system action `expire` (reusable for timed Wi-Fi access, sessions, etc.).

### Composing via Synchronization

Instantiate both concepts with `HTTP.URL` and wire their actions declaratively:

```
app YellKey
  include HTTP
  include Shorthand [HTTP.URL]
  include ExpiringResource [HTTP.URL]

  sync register (url: URL, short: String, life: int)
    when Shorthand.register (url, short)
    ExpiringResource.allocate (short, life)

  sync expire (out short: String)
    when ExpiringResource.expire (short)
    Shorthand.unregister (short)

  sync lookup (short: String, url: URL)
    Shorthand.lookup (short, url)
```

Actions omitted from `sync` clauses (such as manual `Shorthand.unregister` or `ExpiringResource.renew`) are excluded from the composed app. Notably, this composition creates **compositional synergy**: short lifetimes recycle vocabulary rapidly, allowing Yellkey to serve large user bases with a tiny dictionary of memorable words.

### Decomposing Web Sessions (`User` + `Session` + `ExpiringResource`)

Even standard web sessions benefit from decomposition into `User` (credential registration and authentication) and `Session<User>` (extended authenticated state):

```
concept User
purpose authenticate users
principle
  after a user registers with a username and password,
  they can authenticate as that user by providing a matching
  username and password:
  register (n, p, u); authenticate (n, p, u') {u' = u}
state
  registered: set User
  username, password: registered -> one String
actions
  register (n, p: String, out u: User)
    u not in registered
    registered += u
    u.username := n
    u.password := p
  authenticate (n, p: String, out u: User)
    u in registered
    u.username = n and u.password = p
```

```
concept Session [User]
purpose authenticate user for extended period
principle
  after a session starts (and before it ends),
  the getUser action returns the user identified at the start:
  start (u, s); getUser (s, u') {u' = u}
state
  active: set Session
  user: active -> one User
actions
  start (u: User, out s: Session)
    s not in active
    active += s
    s.user := u
  getUser (s: Session, out u: User)
    s in active
    u := s.user
  end (s: Session)
    active -= s
```

Composing them produces `UserSession`:

```
concept UserSession
  include User
  include Session [User.User]

  sync register (username, password: String, out user: User)
    User.register (username, password, user)

  sync login (username, password: String, out user: User, out s: Session)
    when User.authenticate (username, password, user)
    Session.start (user, session)

  sync authenticate (s: Session, u: User)
    Session.getUser (s, u)

  sync logout (s: Session)
    Session.end (session)
```

Concepts remain **abstract**: state may be distributed across servers and browser cookies (`cookies: Client -> opt Session`), and a single conceptual `login` action abstracts form entry, HTTP request, DB lookup, and encrypted cookie storage.

Separating `User` and `Session` immediately unlocks clean variations: swapping password auth for biometrics without touching `Session`; supporting mid-session re-authentication for high-value bank transfers via existing `User.authenticate`; and supporting sessionless auth (one-click unsubscribe confirmations or macOS `sudo` prompts).

Finally, adding automatic 5-minute session timeout simply reuses `ExpiringResource`:

```
concept ExpiringUserSession
  include User
  include Session [User.User]
  include ExpiringResource [Session.Session]

  sync register (username, password: String, out user: User)
    User.register (username, password, user)

  sync login (username, password: String, out user: User, out s: Session)
    when User.authenticate (username, password, user)
    Session.start (user, session)
    ExpiringResource.allocate (session, 300) // set expiration to 5 mins

  sync logout (s: Session)
    when Session.end (session)
    ExpiringResource.deallocate (session)

  sync authenticate (s: Session, u: User)
    Session.getUser (s, u)

  sync terminate (s: Session)
    when ExpiringResource.expire (s)
    Session.end (s)
```
