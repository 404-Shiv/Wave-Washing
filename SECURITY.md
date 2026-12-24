# Security Policy

## Authorized Use Only

**Wave Washing** is an open-source, local-first AI Security Testing & Vulnerability Assessment Laboratory designed strictly for **authorized local models**, synthetic canary datasets, and isolated sandboxes.

Do not run evaluations against production services, external APIs, or systems you do not own or have explicit written authorization to test.

## Reporting a Vulnerability

If you discover a security vulnerability in Wave Washing (for example, SSRF/connector handling issues, path traversal, or exposed credentials), please report it privately via a GitHub Security Advisory rather than opening a public issue with exploit details.

## Sensitive Data

- Never commit `.env` files, API keys, or real user/customer data.
- Keep `.env.example` limited to placeholder values.
