# Element IM Requirements

- REQ-1 Decentralized federated instant messaging ecosystem spanning Element Web client and Matrix Synapse homeserver, featuring untrusted homeserver E2EE key/device trust boundaries and decentralized room state resolution.
  (Source: user task prompt Scope summary)
  - "Decentralized federated instant messaging ecosystem spanning Element Web client and Matrix Synapse homeserver": structure
  - "untrusted homeserver E2EE key/device trust boundaries": structure, theory, contract, behavior
  - "decentralized room state resolution": theory, contract, behavior
- REQ-2 Passes signature checks, otherwise it is dropped.
  (Source: synapse/docs/development/synapse_architecture/faster_joins.md, quoting Matrix specification checks on inbound events)
  - all: code
- REQ-3 Passes hash checks, otherwise it is redacted before being processed further.
  (Source: same as REQ-2)
  - all: code
- REQ-4 Passes authorization rules based on the event’s auth events, otherwise it is rejected.
  (Source: same as REQ-2)
  - all: theory, contract, behavior
- REQ-5 Passes authorization rules based on the state before the event, otherwise it is rejected.
  (Source: same as REQ-2)
  - all: contract
- REQ-6 Passes authorization rules based on the current state of the room, otherwise it is “soft failed”.
  (Source: same as REQ-2)
  - all: contract, behavior
- REQ-7 The "current state" of a room (ie: the state which would be used if we generated a new event) is, therefore, the resolution of the room states at each of the forward extremities.
  (Source: synapse/docs/development/room-dag-concepts.md)
  - "is, therefore, the resolution of the room states at each of the forward extremities": theory, contract
- REQ-8 (In this definition, outliers, rejected events, and soft-failed events don't count.)
  (Source: synapse/docs/development/room-dag-concepts.md, referring to the definition of forward extremity)
  - "rejected events, and soft-failed events don't count": contract
- REQ-9 A current stream ID for a writer W is the largest stream ID such that all transactions added by W with equal or smaller ID have completed.
  (Source: synapse/docs/development/synapse_architecture/streams.md)
  - all: contract, behavior
- REQ-10 But unhappy cases (e.g. transaction rollback due to an error) also count as completion.
  (Source: synapse/docs/development/synapse_architecture/streams.md)
  - all: contract, behavior
- REQ-11 Within a stream, no two facts may have the same stream_id.
  (Source: synapse/docs/development/synapse_architecture/streams.md)
  - all: contract
- REQ-12 it requires each reader to know about the entire set of writers, to ensures that readers don't erroneously advance their current stream position too early and miss a fact from an unknown writer.
  (Source: synapse/docs/development/synapse_architecture/streams.md)
  - "readers don't erroneously advance their current stream position too early and miss a fact from an unknown writer": theory, contract, behavior
- REQ-13 we are the only ones who can create join and knock events for our users.
  (Source: synapse/docs/development/synapse_architecture/faster_joins.md)
  - all: contract
- REQ-14 By default, Element strongly encourages (but does not require) users to set up recovery so that you can access history on your new devices as well as retain access to your message history and cryptographic identity when you lose all of your devices.
  (Source: element-web/docs/e2ee.md)
  - "By default, Element strongly encourages (but does not require) users to set up recovery": code
  - "you can access history on your new devices as well as retain access to your message history and cryptographic identity when you lose all of your devices": contract, behavior
- REQ-15 Do not send or receive messages to/from devices that are not properly verified. Users with unverified devices will not receive your messages at all on those devices, and if they send messages, you will not be able to read them, but you will be aware that a message exists.
  (Source: element-web/docs/labs.md, optional experimental feature; original text notes Labs features are not finalised)
  - "Users with unverified devices will not receive your messages at all on those devices": theory, contract, behavior
  - "if they send messages, you will not be able to read them, but you will be aware that a message exists": unformalized
- REQ-16 Room state data (such as joins, leaves, topic) is always preserved.
  (Source: synapse/docs/admin_api/purge_history_api.md)
  - all: contract
- REQ-17 If true, users must verify new logins (eg. with another device / their recovery key). Defaults to true.
  (Source: element-web/docs/config.md, mandatory verification option)
  - all: unformalized
- REQ-18 Additionally, check 6 is deleted: no soft-failures are enforced.
  (Source: synapse/docs/development/synapse_architecture/faster_joins.md, during partial joins only)
  - all: unformalized
- REQ-19 all rooms will be created with encryption disabled, and it will not be possible to enable encryption from room settings.
  (Source: element-web/docs/e2ee.md, when the deployment enforces disabling encryption)
  - all: unformalized
- REQ-20 All processes continue to share the same database instance, and as such, workers only work with PostgreSQL-based Synapse deployments.
  (Source: synapse/docs/workers.md)
  - all: structure
- REQ-21 Under no circumstances should the replication listener be exposed to the public internet
  (Source: synapse/docs/workers.md)
  - all: structure
- REQ-22 We do not recommend running Element from the same domain name as your Matrix homeserver.
  (Source: element-web/apps/web/README.md)
  - all: structure
- REQ-23 Federation is the process by which users on different servers can participate in the same room. For this to work, those other servers must be able to contact yours to send messages.
  (Source: synapse/docs/federate.md)
  - all: structure
- REQ-24 all identity server functions are optional and you are prompted to agree to terms before data is sent to the identity server.
  (Source: element-web/docs/config.md)
  - all: code
- REQ-25 Warning: users who have not explicitly verified with you (e.g. using emoji) will not receive your encrypted messages. Also, unverified devices of verified users will not receive your encrypted messages. Changes require an application restart to take effect.
  (Source: element-web UI copy en_EN.json, "send only to verified users" option; undocumented, pending user confirmation)
  - "users who have not explicitly verified with you (e.g. using emoji) will not receive your encrypted messages. Also, unverified devices of verified users will not receive your encrypted messages": theory, contract, behavior
  - "Changes require an application restart to take effect": code
