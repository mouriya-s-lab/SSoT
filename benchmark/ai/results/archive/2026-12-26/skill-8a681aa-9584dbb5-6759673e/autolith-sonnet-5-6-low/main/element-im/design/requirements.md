# Element IM requirements

- REQ-1 `Matrix` is the open standard for secure and interoperable real-time communications.
  - all: code
- REQ-2 Federation is the process by which users on different servers can participate in the same room. For this to work, those other servers must be able to contact yours to send messages.
  - "users on different servers can participate in the same room": contract
  - "those other servers must be able to contact yours to send messages": structure
- REQ-3 Under **no circumstances** should the replication listener be exposed to the public internet
  - all: structure, code
- REQ-4 All processes continue to share the same database instance, and as such, workers only work with PostgreSQL-based Synapse deployments.
  - all: structure, code
- REQ-5 By default, Element will create encrypted DM rooms if the user you are chatting with has keys uploaded on their account.
  - all: code
- REQ-6 For private room creation, Element will default to encryption on but give you the choice to opt-out.
  - all: code
- REQ-7 Element strongly encourages (but does not require) users to set up recovery
  - all: code
- REQ-8 Decentralized federated instant messaging ecosystem spanning Element Web client and Matrix Synapse homeserver, featuring untrusted homeserver E2EE key/device trust boundaries and decentralized room state resolution.
  - "untrusted homeserver E2EE key/device trust boundaries": structure, contract, behavior
  - "decentralized room state resolution": contract
