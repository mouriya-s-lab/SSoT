# Element IM Requirements

## Ecosystem and trust boundaries

- REQ-1 Decentralized federated instant messaging ecosystem spanning Element Web client and Matrix Synapse homeserver, featuring untrusted homeserver E2EE key/device trust boundaries and decentralized room state resolution.
  - "Decentralized federated instant messaging ecosystem spanning Element Web client and Matrix Synapse homeserver": structure
  - "untrusted homeserver E2EE key/device trust boundaries": structure, contract, behavior
  - "decentralized room state resolution": theory
- REQ-2 Federation is the process by which users on different servers can participate in the same room. For this to work, those other servers must be able to contact yours to send messages.
  - all: structure
- REQ-3 all identity server functions are optional and you are prompted to agree to terms before data is sent to the identity server.
  - all: structure, code

## Room authority

- REQ-4 Passes signature checks, otherwise it is dropped. ... Passes authorization rules based on the event's auth events, otherwise it is rejected. ... Passes authorization rules based on the state before the event, otherwise it is rejected. ... Passes authorization rules based on the current state of the room, otherwise it is "soft failed".
  - "Passes signature checks, otherwise it is dropped.": code
  - "Passes authorization rules based on the event's auth events, otherwise it is rejected.": contract
  - "Passes authorization rules based on the state before the event, otherwise it is rejected.": contract
  - "Passes authorization rules based on the current state of the room": contract
- REQ-5 the fact we can't find the auth event doesn't mean it doesn't exist, which means it is premature to store ... as rejected.
  - all: contract
- REQ-6 The "current state" of a room ... is, therefore, the resolution of the room states at each of the forward extremities.
  - all: theory, contract
- REQ-7 Do not admit previously rejected events into state.
  - all: theory, contract
- REQ-8 An out-of-band membership has not been checked against the room state ... Only rely on it if it is allowed by the room state we are building on.
  - all: contract
- REQ-9 it is possible for us to have accepted and sent an event to clients, only to reject it during the resync.
  - all: contract
- REQ-10 We need to ensure that the auth events are actually for the same room, to stop people from using powers they've been granted in other rooms
  - all: code
- REQ-11 untrusted fields ... cannot be smuggled into the locally signed event.
  - all: code
- REQ-12 Events in rooms that the target server is not currently in are filtered out.
  - all: code

## Event order and client answers

- REQ-13 feeds streams of newly written data between processes so they can be kept in sync with the database state.
  - all: structure
- REQ-14 A current stream ID _for a writer W_ is the largest stream ID such that all transactions added by W with equal or smaller ID have completed.
  - all: contract
- REQ-15 But unhappy cases (e.g. transaction rollback due to an error) also count as completion. Once completed, the rows written with that stream ID are fixed, and no new rows will be inserted with that ID.
  - all: contract
- REQ-16 ensure that queries of the form "fetch events since X" don't return events and stream positions after events that are still in flight, as otherwise subsequent requests "fetch event since Y" will not return those events.
  - all: theory, contract, behavior
- REQ-17 if the worker assembles a response up to the token, it could be missing data in the gap between where it's behind and the requested token.
  - all: contract
- REQ-18 A room whose partial state was resolved (faster joins) gets no new event for it, yet its member counts and members may have changed: send it again
  - all: unformalized
- REQ-19 Some EDU types (notably, to-device messages) are, despite their name, expected to be reliable; if we weren't able to do something with it, we have to tell the sender that
  - all: unformalized

## History retention

- REQ-20 By default, events sent by local users are not deleted, as they may represent the only copies of this content in existence. ... Room state data (such as joins, leaves, topic) is always preserved.
  - all: unformalized
- REQ-21 Once an event reaches its expiry date ... Synapse stops serving the event to clients via any endpoint.
  - all: code
- REQ-22 messages sent by the user will still be visible by anyone that was in the room when these messages were sent, but hidden from users joining the room afterwards.
  - all: code

## Encryption keys, recovery, and device trust

- REQ-23 Announce the device only now that its keys are stored. Notifying earlier lets other users fetch the device list before the keys exist and miss it.
  - all: contract
- REQ-24 This automatically becomes the new backup version for the user's keys; previous backups will no longer be writeable to.
  - all: contract
- REQ-25 Element strongly encourages (but does not require) users to set up recovery so that you can access history on your new devices as well as retain access to your message history and cryptographic identity when you lose all of your devices.
  - "Element strongly encourages (but does not require) users to set up recovery": code
  - "so that you can access history on your new devices as well as retain access to your message history": theory, contract, behavior
  - "and cryptographic identity when you lose all of your devices.": unformalized
- REQ-26 a failure part-way leaves key storage wanted off but still present, which a retry completes, rather than deleted but still wanted on.
  - "a failure part-way leaves key storage wanted off but still present": code
  - "which a retry completes": contract
  - "rather than deleted but still wanted on.": code
- REQ-27 Do not send or receive messages to/from devices that are not properly verified. ... if they send messages, you will not be able to read them, but you will be aware that a message exists.
  - "Do not send or receive messages to/from devices that are not properly verified.": theory, code
  - "if they send messages, you will not be able to read them, but you will be aware that a message exists.": code
- REQ-28 Soon, unverified devices will not be able to send and receive messages.
  - all: theory, code
- REQ-29 The sender of the event does not match the owner of the device that sent it.
  - all: code
- REQ-30 By default, Element will create encrypted DM rooms if the user you are chatting with has keys uploaded on their account. For private room creation, Element will default to encryption on but give you the choice to opt-out.
  - all: code
- REQ-31 If true, users must verify new logins (eg. with another device / their recovery key). Defaults to true.
  - all: unformalized

## Session protection and embedded web apps

- REQ-32 This is deliberately distinct from a secret being absent so that callers can avoid destroying a still-valid-but-temporarily-unreadable secret
  - all: contract
- REQ-33 Approvals are only ever remembered on this device. Anything the homeserver could write, such as account data or who a widget claims to have been added by, is not trusted.
  - all: contract
- REQ-34 Approvals are remembered for where the widget is used and the URL it loads, never for its ID
  - all: contract
- REQ-35 The edited widget must not inherit the permission given to its previous version
  - all: contract
- REQ-36 The integration manager may only act on the room it was opened for
  - all: code
- REQ-37 Results may be incomplete because your search index is still being built.
  - all: code
