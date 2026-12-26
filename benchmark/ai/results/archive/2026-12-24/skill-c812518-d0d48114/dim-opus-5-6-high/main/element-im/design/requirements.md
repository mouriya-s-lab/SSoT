# Element IM 需求

- REQ-1 Decentralized federated instant messaging ecosystem spanning Element Web client and Matrix Synapse homeserver, featuring untrusted homeserver E2EE key/device trust boundaries and decentralized room state resolution.
  （来源：用户任务说明 Scope summary）
  - "Decentralized federated instant messaging ecosystem spanning Element Web client and Matrix Synapse homeserver": structure
  - "untrusted homeserver E2EE key/device trust boundaries": structure, theory, contract, behavior
  - "decentralized room state resolution": theory, contract, behavior
- REQ-2 Passes signature checks, otherwise it is dropped.
  （来源：synapse/docs/development/synapse_architecture/faster_joins.md，转引 Matrix 规范对入站事件的检查）
  - all: code
- REQ-3 Passes hash checks, otherwise it is redacted before being processed further.
  （来源：同 REQ-2）
  - all: code
- REQ-4 Passes authorization rules based on the event’s auth events, otherwise it is rejected.
  （来源：同 REQ-2）
  - all: theory, contract, behavior
- REQ-5 Passes authorization rules based on the state before the event, otherwise it is rejected.
  （来源：同 REQ-2）
  - all: contract
- REQ-6 Passes authorization rules based on the current state of the room, otherwise it is “soft failed”.
  （来源：同 REQ-2）
  - all: contract, behavior
- REQ-7 The "current state" of a room (ie: the state which would be used if we generated a new event) is, therefore, the resolution of the room states at each of the forward extremities.
  （来源：synapse/docs/development/room-dag-concepts.md）
  - "is, therefore, the resolution of the room states at each of the forward extremities": theory, contract
- REQ-8 (In this definition, outliers, rejected events, and soft-failed events don't count.)
  （来源：synapse/docs/development/room-dag-concepts.md，指 forward extremity 的定义）
  - "rejected events, and soft-failed events don't count": contract
- REQ-9 A current stream ID for a writer W is the largest stream ID such that all transactions added by W with equal or smaller ID have completed.
  （来源：synapse/docs/development/synapse_architecture/streams.md）
  - all: contract, behavior
- REQ-10 But unhappy cases (e.g. transaction rollback due to an error) also count as completion.
  （来源：synapse/docs/development/synapse_architecture/streams.md）
  - all: contract, behavior
- REQ-11 Within a stream, no two facts may have the same stream_id.
  （来源：synapse/docs/development/synapse_architecture/streams.md）
  - all: contract
- REQ-12 it requires each reader to know about the entire set of writers, to ensures that readers don't erroneously advance their current stream position too early and miss a fact from an unknown writer.
  （来源：synapse/docs/development/synapse_architecture/streams.md）
  - "readers don't erroneously advance their current stream position too early and miss a fact from an unknown writer": theory, contract, behavior
- REQ-13 we are the only ones who can create join and knock events for our users.
  （来源：synapse/docs/development/synapse_architecture/faster_joins.md）
  - all: contract
- REQ-14 By default, Element strongly encourages (but does not require) users to set up recovery so that you can access history on your new devices as well as retain access to your message history and cryptographic identity when you lose all of your devices.
  （来源：element-web/docs/e2ee.md）
  - "By default, Element strongly encourages (but does not require) users to set up recovery": code
  - "you can access history on your new devices as well as retain access to your message history and cryptographic identity when you lose all of your devices": contract, behavior
- REQ-15 Do not send or receive messages to/from devices that are not properly verified. Users with unverified devices will not receive your messages at all on those devices, and if they send messages, you will not be able to read them, but you will be aware that a message exists.
  （来源：element-web/docs/labs.md，可选的实验功能，原文注明 Labs features are not finalised）
  - "Users with unverified devices will not receive your messages at all on those devices": theory, contract, behavior
  - "if they send messages, you will not be able to read them, but you will be aware that a message exists": unformalized
- REQ-16 Room state data (such as joins, leaves, topic) is always preserved.
  （来源：synapse/docs/admin_api/purge_history_api.md）
  - all: contract
- REQ-17 If true, users must verify new logins (eg. with another device / their recovery key). Defaults to true.
  （来源：element-web/docs/config.md，强制验证选项）
  - all: unformalized
- REQ-18 Additionally, check 6 is deleted: no soft-failures are enforced.
  （来源：synapse/docs/development/synapse_architecture/faster_joins.md，仅限部分加入期间）
  - all: unformalized
- REQ-19 all rooms will be created with encryption disabled, and it will not be possible to enable encryption from room settings.
  （来源：element-web/docs/e2ee.md，部署方强制停用加密时）
  - all: unformalized
- REQ-20 All processes continue to share the same database instance, and as such, workers only work with PostgreSQL-based Synapse deployments.
  （来源：synapse/docs/workers.md）
  - all: structure
- REQ-21 Under no circumstances should the replication listener be exposed to the public internet
  （来源：synapse/docs/workers.md）
  - all: structure
- REQ-22 We do not recommend running Element from the same domain name as your Matrix homeserver.
  （来源：element-web/apps/web/README.md）
  - all: structure
- REQ-23 Federation is the process by which users on different servers can participate in the same room. For this to work, those other servers must be able to contact yours to send messages.
  （来源：synapse/docs/federate.md）
  - all: structure
- REQ-24 all identity server functions are optional and you are prompted to agree to terms before data is sent to the identity server.
  （来源：element-web/docs/config.md）
  - all: code
- REQ-25 Warning: users who have not explicitly verified with you (e.g. using emoji) will not receive your encrypted messages. Also, unverified devices of verified users will not receive your encrypted messages. Changes require an application restart to take effect.
  （来源：element-web 界面文案 en_EN.json，「只发给已验证用户」选项；文档未写，待用户确认）
  - "users who have not explicitly verified with you (e.g. using emoji) will not receive your encrypted messages. Also, unverified devices of verified users will not receive your encrypted messages": theory, contract, behavior
  - "Changes require an application restart to take effect": code
