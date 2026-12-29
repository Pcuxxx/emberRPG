# Security Policy

## Supported versions

Security reports should target the latest tagged release or the current default branch.

## Reporting a vulnerability

Do not publish API keys, private chat databases, or exploit details in a public issue. Use GitHub's private vulnerability reporting feature when available. If it is unavailable, contact the repository maintainers privately before public disclosure.

## Security boundaries

Ember RPG is designed for a single local user. The server binds to loopback and does not provide account authentication. Do not expose its port to a LAN, public network, reverse proxy, or tunnel without adding a separate authentication and threat model first.

API keys are encrypted locally, but the local account and its application data directory remain in the trust boundary. Back up the entire `EmberRPG` data directory, including `.vault.key`, and protect the backup as a secret.

Provider Base URLs and custom headers are user-configurable. Only connect to endpoints you trust. Requests include the chat context selected by the user.
