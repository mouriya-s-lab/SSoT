# The C4 Model Creator on Its Most Common Misuses: Four Levels, Microservices, and Keeping Diagrams Fresh

These reading notes are distilled from Simon Brown's GOTO 2024 talk, *"The C4 Model – Misconceptions, Misuses & Mistakes"* (~44 minutes). Simon Brown is the creator of the C4 model and author of Structurizr; drawing on 10–15 years of teaching C4 worldwide, he catalogs recurring misunderstandings, misuses, and pitfalls—joking that anyone who finds the title too negative can treat it as "advanced C4." For engineers drawing or standardizing architecture diagrams, the talk answers concrete questions: how to model message queues, shared libraries, microservices, and cross-team dependencies; what to do when four levels feel "insufficient"; and how to stop diagrams from rotting behind code. Timestamps refer to the original video.

## What C4 Is: Four Abstractions, Four Diagrams, Map-Like Zoom

Brown notes that most architecture diagrams he sees around the world are poor. With UML largely abandoned, teams fell back to ad-hoc boxes-and-arrows diagrams riddled with ambiguity. On a spoof O'Reilly cover titled *97 Ways to Sidestep UML*, he lists real excuses he has heard: nobody else on the team knows it, only I know it, it looks old-fashioned, the tools are terrible, it is too detailed, it is an elaborate waste of time, Agile doesn't need it, the value is in the conversation (00:58). C4 was created to add lightweight structure to boxes-and-arrows diagramming.

C4 rests on four hierarchical abstractions: a **Software System** consists of one or more **Containers** (applications and data stores—unrelated to Docker, Brown jokes he had the name first); each Container contains **Components** (cohesive groupings of functionality with clean interfaces running inside a container); and Components are implemented by **Code**. Corresponding to these four abstractions are four core diagram types—**Context, Containers, Components, and Code**—giving C4 its name.

![Four levels of C4: zooming from Context to Code](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-118000ms.jpg)

*Figure: Slide "The C4 model for visualising software architecture," zooming in progressively from Level 1 Context to Level 4 Code (video 01:58).*

Brown explains the hierarchy through Google Maps. Searching for Jersey (where he lives in the Channel Islands) yields a useful map for finding the airport and main town; someone who has no idea where Jersey is pinches out to see Europe; zooming all the way in reaches Street View—an almost 1:1 snapshot of reality. Architecture diagrams should work the same way: each zoom level tells a distinct story to a different audience.

![Google Maps zoom analogy](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-134000ms.jpg)

*Figure: "Diagrams are maps that help software developers navigate a large and/or complex codebase"—top row zooms from Europe to Jersey Street View; bottom row shows the four matching C4 levels (video 02:14).*

He briefly recaps the top two levels. A **System Context** diagram shows the system you are designing alongside the people and external software systems around it, answering: what is in scope vs. out of scope, who uses it (actors, roles, personas), what they do with it, and which system-to-system integrations exist (03:07). His example is a hand-drawn Financial Risk System context diagram from a workshop: the proposed system sits in a red box surrounded by two business user groups and existing external systems.

![Hand-drawn System Context diagram](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-213000ms.jpg)

*Figure: Hand-drawn Financial Risk System Context diagram on flipchart paper: proposed system in red, surrounded by business users, email, authentication, trade data, reference data, and central monitoring systems (video 03:33).*

Zooming into the red box yields Level 2, the **Container** diagram, answering: what are the major technical building blocks (applications and data stores), what is each responsible for, what technologies do they use, and how do they communicate?

![Container diagram of the same system](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-249000ms.jpg)

*Figure: Zooming into the Financial Risk System reveals its Container diagram: web server, reporting and configuration web apps, data stores, scheduler, and "Risk Cruncher" batch processor (video 04:09).*

## Older Than Most People Think

Many people assume C4 is recent, yet Brown traces its origins to 2010. In a QCon London talk (*"Software architecture for developers"*), the ideas already existed as wide-angle, telephoto, and macro views zooming down to code. Months later in London, the names emerged as Context, Containers, Components, and **Classes** (reflecting his Java/C# background). The "C4" acronym crystallized around 2011; when the C4 website launched around 2018, Classes was broadened to **Code** (04:51–05:32).

![2010 precursor slide](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-302000ms.jpg)

*Figure: March 2010 IASA London slide ("Where do you start?") showing four hand-drawn levels labeled Systems, Containers, Components, and Classes, noting "each diagram should tell a different part of the same story" (video 05:02).*

![2018 four-level definition](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-331000ms.jpg)

*Figure: 2018 Build Stuff Spain version with Level 4 renamed to "Code (e.g. classes)" (video 05:31).*

Asked why he "reinvented UML," Brown replies that he did not: C4 was never meant to replace UML—it arose precisely because people refused to use UML, so he simply taught how he drew diagrams himself.

## Abstractions, Diagrams, Notation, Tooling: Four Independent Axes

Broken down, C4 is minimal: a set of four hierarchical abstractions, a set of four core diagram types (plus supplementary diagrams), **notation-independent**, and therefore **tool-independent**. You can legitimately render C4 abstractions using UML or ArchiMate notation; people simply choose not to.

Brown also emphasizes that **you do not need to draw all four levels**. Most organizations get huge value from just Level 1 (Context) and Level 2 (Containers): they are fast to create, high-leverage, and stable. Levels 3 and 4 sit close to code and churn with every feature, so draw them only when they add concrete value (06:56).

Why not rename it "C2+2" or "C3+1"? **Grounding** (07:41). All four abstractions form a traceable chain connecting high-level software systems down to source code; removing the lower abstractions leaves high-level models floating disconnected from the codebase. You may skip drawing Levels 3–4, but keeping all four abstractions preserves end-to-end traceability.

## Notation: Colors Are Accidental; Prose and Metadata Eliminate Ambiguity

People often complain that C4's blue-and-grey color scheme is boring (08:31). Brown accepts blame—he picked blue and grey for his original website and workshops, and tool templates (C4-PlantUML, draw.io) copied his look verbatim. Because C4 is notation-independent, any color palette works (the C4 website now even randomizes colors on refresh).

Others complain C4 diagrams are too wordy. Brown counters that text eliminates ambiguity. Showing a diagram whose boxes contain only one- or two-word names, he asks what "File System" does—the only answer anyone can guess is "stores files." Adding concise descriptions reveals it specifically stores search indexes. Unlike an architectural floor plan where rooms are self-explanatory, software boxes require explicit responsibilities.

![Boxes with names only vs. boxes with responsibilities](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-648000ms.jpg)

*Figure: Two versions of the techtribes.je Container diagram: left shows bare names; right specifies container type, technology, and responsibility, e.g., File System "Stores search indexes" (video 10:48).*

Keep descriptions concise—a short sentence or 3–6 bullet points (11:17)—and let good modeling tools toggle detail on or off for presentations (painful in Visio, trivial in model-based tools).

Similarly, Brown defends **metadata** (the `[Container: Java and Spring MVC]` / `[Software System]` subtitle beneath each name). Removing it strips away abstraction-level clarity so a newcomer can no longer distinguish deployable units, applications, and whole systems.

![Container diagram with metadata](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-731000ms.jpg)

*Figure: Internet Banking System Container diagram showing explicit abstraction type and technology metadata under each element name (video 12:11).*

## C4 Does Not Model Decisions; Deployment Uses Supplementary Diagrams

Critics note that C4 does not capture architectural decisions (13:00). Brown agrees: diagrams show the *outcome* of decisions, not their rationale. Record decisions in **ADRs (Architecture Decision Records)** kept separate from—but cross-referenced with—your diagrams.

Others claim C4 omits deployment (13:41). Inspired by Philippe Kruchten's 4+1 View Model (which includes a physical view), C4 provides supplementary diagrams including **Deployment diagrams** that map C4 Containers (applications and data stores) onto infrastructure nodes such as servers, VMs, or Docker containers. When one Spring Boot app runs in one Docker container, the 1:1 correspondence between a C4 Container and a Docker container is simply a "happy coincidence."

![Development environment Deployment diagram](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-856000ms.jpg)

*Figure: Development Deployment diagram for Internet Banking System: developer laptop hosting Docker containers running Apache Tomcat (Web App, API App) and a database (video 14:16).*

The exact same mapping produces cloud architecture diagrams with AWS, Azure, or GCP icons.

![AWS production Deployment diagram](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-891000ms.jpg)

*Figure: AWS production Deployment diagram for Spring PetClinic: Route 53 -> Elastic Load Balancer -> EC2 Auto Scaling Group hosting Web App -> Amazon RDS hosting MySQL (video 14:51).*

## "Four Levels Aren't Enough": Usually a Symptom of Conflated Concepts

Whenever a model defines four levels, people inevitably argue their system is too large or complex for just four (14:56). Brown addresses two prominent critiques.

First, an Ilograph blog post (*"Concrete Diagramming Models, a Lightweight Alternative to C4"*) argues that real systems contain servers, databases, Docker containers, APIs, pipelines, repos, packages, libraries, and cloud resources that shouldn't be shoehorned into four levels. Brown points out that half of that list belongs to **deployment**, not static structure—and deployment varies wildly between local dev and production cloud, so static structure and deployment must stay cleanly separated.

The same post claims *"a database is a database; arguing whether it's a C4 Container or Component isn't worth it."* Brown strongly disagrees: "database" is dangerously ambiguous—does it mean a database server, a schema, or a set of tables? When people say *"microservices shouldn't share a database"* (16:55), sharing a corporate Oracle RAC server may be fine, whereas sharing a relational schema (allowing cross-service table joins) is not. Mapping artifacts to System, Container, or Component forces a team to align on a precise shared mental model—a benefit corroborated by a Decathlon interview on InfoQ praising how C4 surfaced tacit disagreements across teams.

Second, Brown critiques **LikeC4**, which advertises custom element types and *"any number of nested levels in your architecture model"* (18:52). While appealing, LikeC4's own website example defines a `service` containing `component`s (`backend1`, `backend2`) that themselves contain nested `component`s (`api`, `graphql`). Brown asks: *"What does a 'component' even mean here?"*—repeating UML's vague definition of a component as a "modular, replaceable part."

![Nested components in LikeC4's example](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1210000ms.jpg)

*Figure: LikeC4 DSL snippet where `component backend1` and `component backend2` contain nested `component api` and `component graphql`, annotated "What is a 'component'?" (video 20:10).*

Defining crisp abstractions is extraordinarily hard (21:23): Brown has spent 10–15 years refining just *four*. Adding flexible custom levels without equal rigor does not extend C4—it loops right back to ambiguous boxes and arrows.

## Subsystems, Bounded Contexts, and Layers: Organizational Constructs, Not New Abstractions

People often want extra levels for **subsystems**, **DDD bounded contexts**, or **architectural layers** inside a large monolith. Brown shows slides depicting each as standalone boxes—all marked with a red cross (22:30).

![Drawing subsystems as standalone boxes (not recommended)](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1350000ms.jpg)

*Figure: Software System X reduced to three colored boxes (Customer, Order, Billing Subsystem), marked with a red cross (video 22:30).*

Subsystems, bounded contexts, and layers are useful, he stresses, but they are **organizational groupings**, not new abstraction levels (23:17). Keep modeling actual Components (e.g., Service A/B and Repository A/B) and overlay dashed grouping boxes to indicate Service Layer, Repository Layer, or build-time modules like a JAR file.

![Using dashed grouping boxes for layers](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1444000ms.jpg)

*Figure: Service A & B Components grouped in a dashed Service Layer box, and Repository A & B in a dashed Repository Layer box—marked with a green check (video 24:04).*

## Message-Driven Architectures: Queues and Topics Are Containers

A common mistake in messaging architectures is drawing every service pointing into one big "Message Bus" (RabbitMQ or Kafka) Container that fans out to every consumer—a star topology that hides actual coupling and mismodels the broker as a single container (24:45).

![Modeling a Message Bus as a single Container (not recommended)](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1486000ms.jpg)

*Figure: Services A & B sending to a single Message Bus Container fanning out to Services C & D—marked with a red cross (video 24:46).*

Instead, model each individual **queue or topic as a C4 Container** (25:45). A C4 Container is an application or a **data store**, and a queue/topic is a data store (a bucket producers write to and consumers read from). This also keeps static structure separate from deployment: Queue X and Queue Y may share one local RabbitMQ broker in dev while living on separate clusters or AWS regions in production.

![Modeling each queue as its own Container](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1549000ms.jpg)

*Figure: Service A -> Queue X -> Service C and Service B -> Queue Y -> Service D, each queue modeled as an independent Container—green check (video 25:49).*

For strict 1:1 point-to-point coupling, you may optionally omit the queue box and draw a direct arrow labeled `[via Queue X]` to reduce visual clutter—both options are valid trade-offs between explicitness and simplicity (27:10).

![Direct arrows annotated with queue names](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1630000ms.jpg)

*Figure: Service A -> Service C labeled "Sends messages to [via Queue X]" and B -> D similarly (video 27:10).*

For true 1-to-many publish/subscribe, experiment with reversing consumer arrows so producers *"Publish messages to"* a topic and consumers *"Subscribe to messages from"* it (27:55).

![Arrow directions for publish/subscribe](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1675000ms.jpg)

*Figure: Service A publishes to Queue X while Service C subscribes; Service B publishes to Topic Y while Services D and E subscribe (video 27:55).*

## Shared Libraries: Draw as Many Copies as Exist at Runtime

Teams often model a shared logging library (JAR/NuGet/npm package) as a separate C4 Container pointed to by multiple applications (28:08). Brown marks this wrong: a library is not an independently running container.

![Modeling a shared library as a standalone Container (not recommended)](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1714000ms.jpg)

*Figure: Application 1 and Application 2 both pointing into a standalone `shared-library.jar` Container—red cross (video 28:34).*

At runtime, two separate copies of the shared code execute inside the two application containers. Draw a Logging Component inside *each* application container, then use color coding (documented in the legend) and/or a dashed grouping box (`shared-library.jar`) to show they originate from the same shared artifact (29:58).

![Each application container holds its own runtime copy](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1798000ms.jpg)

*Figure: Each application Container holds its own light-green Logging Component wrapped in a dashed `shared-library.jar` grouping box—green check (video 29:58).*

## Microservices: Software System, Container, or Group of Containers

Microservices trip up C4 adopters more than anything else (30:07). Rejecting a popular architecture book's claim that C4 fits only monoliths, Brown identifies the root error: teams start one level too low by modeling a microservice as a Container and its API + database schema as Components (30:36)—violating C4's rule that Components are not independently deployable.

Instead, a microservice is always one of three things: **a Software System**, **a single Container**, or **a group of Containers**. Brown walks through an evolving startup to show when each applies:

1. **Monolith (1 team)**: Software System X has one Web App Container and one MySQL Database Schema Container (31:52).

![Version 1: Monolith](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-1912000ms.jpg)

*Figure: Monolithic Software System X Container diagram: Web app (Java/Spring MVC) reading/writing one MySQL schema (video 31:52).*

2. **Microservices owned by 1 team**: Adopting Lewis & Fowler's definition (*"developing a single [software system] as a suite of small services"*), System X's Context diagram stays unchanged. Its Container diagram splits capabilities A, B, and C into services, each a **group of two Containers** (an API + its own database schema), visually grouped by color and dashed boundaries (33:46). Adding a stateless Python AWS Lambda (Service D) illustrates a microservice that is a **single Container** (33:58).

![Microservices as Container groups within one team's System](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2026000ms.jpg)

*Figure: Web app calling Services A, B, and C, each grouped as an API Container + database schema Container inside Software System X (video 33:46).*

![Stateless Service D as a single Container](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2038000ms.jpg)

*Figure: Adding stateless Service D as a single Container with no database (video 33:58).*

3. **Team split (Conway's Law)**: Once separate teams take ownership of Services A–D, each service becomes an independent **Software System** (34:42). Team X's Context diagram now treats Services A–D as external black-box Software Systems whose internals Team X cannot see (35:08); Team A's own Container diagram zooms inside Service A to show its API and database schema (35:54). The litmus test is **team/ownership boundary**: can you see and modify its internals?

![After team split, services become external Software Systems](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2108000ms.jpg)

*Figure: Team X's System Context diagram showing Services A–D as external Software Systems (video 35:08).*

![Service A team's Container diagram](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2154000ms.jpg)

*Figure: Service A team's Container diagram showing Software System X calling Service A API and its database schema (video 35:54).*

For microfrontends (36:10), let the integration mechanism guide modeling: npm-embedded JS components vs. vertically sliced independent Software Systems integrated via iframes.

## Cross-Team Dependencies: Never Expand External Systems' Containers

Draw only the Containers inside *your own* Software System boundary (36:37). Drawing System A's Spring Boot Container calling System B's Node.js Container couples your diagrams to another team's private implementation choices—if you know that much about their internals, perhaps you should be one team.

![Drawing another team's Container inside your diagram (not recommended)](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2236000ms.jpg)

*Figure: System A's Spring Boot App calling System B's Node.js API directly (`include a.app b.api`)—red cross; instead point to Software System B as a black box (video 37:16).*

An unavoidable legacy exception is an integration database or shared queue. Ask who owns the shared schema or message contract; if neither team owns it, place it inside an explicit neutral/shared Software System C (38:00).

![Placing a shared integration database in a separate Software System](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2280000ms.jpg)

*Figure: System A's App reading/writing a Shared Database Schema placed inside Software System C (`include a.app c.db`) (video 38:00).*

## "C4 Doesn't Scale" Is a Tooling Problem

Putting 8–20 microservices (API + schema each) on one static diagram quickly becomes unreadable (38:39).

![Eight-service Container diagram getting tangled](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2335000ms.jpg)

*Figure: Eight services' APIs and database schemas plotted on a single Container diagram with crossing lines (video 38:55).*

The cure is **model-based slicing and alternative visualizations**, not abandoning C4. Instead of manually copying and syncing Visio tabs, a model-based tool like Structurizr slices focused per-service views automatically via expressions like `include ->service1->` (39:17).

![Filtered per-service view in Structurizr](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2357000ms.jpg)

*Figure: Structurizr view expression `include user` / `include ->service1->` slicing out only elements directly connected to Service 1 API (video 39:17).*

The exact same underlying model can also render as an interactive D3 force-directed graph (39:52) or be exported to hierarchical explorers like Ilograph (40:18).

![Interactive D3 force-directed graph](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2392000ms.jpg)

*Figure: All containers rendered as an interactive D3 force-directed graph for compact exploration (video 39:52).*

![Exploring the same model in Ilograph](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2418000ms.jpg)

*Figure: The same underlying model explored hierarchically in Ilograph, focused on Service 3 API (video 40:18).*

## Keeping Diagrams Fresh: Generate From Existing Sources of Truth

C4 itself cannot prevent stale diagrams because it is a set of abstractions and diagram types, independent of tooling (40:21). Preventing drift requires generating models from live data sources at each level:

- **Landscape / System Context**: bootstrap from service catalogs such as ServiceNow or Spotify Backstage via API (40:51).
- **Containers**: derive from logs, build scripts, or OpenTelemetry distributed tracing and observability feeds.
- **Components**: extract via static analysis of source code or compiled bytecode. Structurizr v3 (open-source, Java) introduces a `!components` DSL block that scans compiled classes and source files using detection strategies (e.g., Spring `@Controller` annotations and `Repository` interfaces) to generate up-to-date Component diagrams automatically (41:57–42:34).

![Structurizr DSL !components block](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2524000ms.jpg)

*Figure: Spring PetClinic Structurizr DSL using `!components` to detect Spring MVC Controllers and Spring Data Repositories directly from compiled JARs and source (video 42:04).*

![Auto-generated Component diagram](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2554000ms.jpg)

*Figure: Component diagram automatically extracted from PetClinic code showing five controllers, two repositories, and the database schema (video 42:34).*

- **Deployment**: parse Terraform, CloudFormation, or cloud provider APIs (42:36).

## Software Architecture Diagramming Maturity Model

Brown closes with a five-level maturity model (42:52):
1. **Initial**: no architecture diagrams.
2. **Ad hoc**: inconsistent boxes-and-arrows drawings.
3. **Defined**: consistent abstractions and notation in a drawing tool (simply adopting C4 reaches Level 3).
4. **Modelled**: authoring an explicit architecture model in a modeling tool—the single biggest leap.
5. **Optimising**: federated models aggregated across teams, auto-extracted from code/runtime/IaC sources, rendered into task-specific visualizations, and queried as data (e.g., in Neo4j).

![Maturity model Level 5: Optimising](../assets/c4-model-misconceptions/c4-model-misconceptions.blog.at-2609000ms.jpg)

*Figure: Level 5 ("Optimising") of the Software Architecture Diagramming Maturity Model: shared elements, decentralized aggregation, reverse engineering from code/runtime, multi-view rendering, and queryable architecture datasets (video 43:29).*

His closing refrain echoes his opening: C4 is simply a small set of abstractions and diagram types—independent of both notation and tooling.
