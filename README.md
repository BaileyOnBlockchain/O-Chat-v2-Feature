# Oden Network XR — Component Showcase

> A curated selection of production components from [Oden Network XR](https://odennetworkxr.com) — a privacy-first decentralised social dapp built on Base L2.

This repo showcases the architecture and engineering patterns behind the core modules of the dapp. Internal service implementations are kept private. What's here is the logic, the patterns, and the proof that it ships.

**Live → [oden-net-work.vercel.app](https://oden-net-work.vercel.app)**  
**Built solo by [@blockchainbail](https://x.com/blockchainbail) — no VC, no team, no compromises.**

---

## What's in here

Six production components across two modules:

**O-Chat** — end-to-end encrypted messaging powered by the XMTP protocol  
**PrivNet** — anonymous and verified posting via Semaphore ZK proofs on Base

| Component | What it does |
|---|---|
| `OChat.tsx` | E2EE P2P messaging with presence, delivery receipts, nuke, image compression |
| `OChatRooms.tsx` | Ephemeral invite-only group rooms with self-destruct timers |
| `ZKPost.tsx` | ZK anonymous post composer with AI moderation + NSFW detection |
| `AnonymousPostModal.tsx` | Standalone Semaphore proof modal — no identity revealed on-chain |
| `TipButton.tsx` | Direct ETH boost with confetti, particles, and balance validation |
| `TipEarnings.tsx` | Collapsible earnings dashboard with Basescan links |

---

## Why it's interesting

Most Web3 frontends are wrappers around a `writeContract` call. These aren't.

- **ZK proof generation runs client-side** — Semaphore v4, WASM, Groth16, encoded and submitted on-chain
- **Messaging has no backend** — XMTP handles identity, encryption, and delivery end-to-end
- **Control messages ride the same stream** as content — presence heartbeats, delivery receipts, and nuke signals without a side channel
- **Self-destruct rooms enforce themselves** — no cron, no server, just a 1s tick and a nuke broadcast
- **Anonymous posts leave no trace** — `keccak256(content)` on-chain, nullifier prevents replay, wallet never attached

---

## Stack

`XMTP` · `Semaphore` · `Base L2` · `wagmi` · `viem` · `Framer Motion` · `Next.js`

---

*Follow [@odennetworkXR](https://x.com/odennetworkXR) & odennetworkxr.com*
