# O-Chat — XMTP E2EE Messaging Components

> Production React components powering the encrypted messaging layer of **[Oden Network XR](https://odennetworkxr.com)** — a privacy-first decentralised social dapp on Base L2.

**Live dapp → [oden-net-work.vercel.app](https://oden-net-work.vercel.app)**  
**Built by [@blockchainbail](https://x.com/blockchainbail)** · [YouTube](https://www.youtube.com/@BailOnBlockchain) · [Kick](https://kick.com/blockchainbailey)

---

## What's in here

These are the two core UI components that drive O-Chat — the encrypted messaging module of Oden Network XR. Internal service implementations are abstracted; the component architecture and UI logic are intact.

### `OChat.tsx`
Full peer-to-peer encrypted DM system.

- XMTP protocol integration (wallet-signed identity, E2EE by default)
- Real-time message streaming with live delivery receipts (`✓` / `✓✓`)
- Online presence system (OCHAT_PRESENCE control messages)
- **Decrypt animation** — scrambled characters resolve left-to-right as messages "decrypt" on arrival
- **Nuke** — wipe an entire conversation from both ends via XMTP signal
- Image attachment support with client-side compression (canvas, iterative quality reduction)
- Nickname system, conversation caching, hide/archive conversations
- Wallet installation limit handling with revoke + reconnect flow
- Mobile-responsive split-panel layout with full motion animations

### `OChatRooms.tsx`
Ephemeral encrypted group rooms.

- XMTP group messaging (invite-only, wallet-address gated)
- **Self-destruct timers** — rooms expire at 1h / 6h / 24h / 7d or on exit
- Live countdown with expiry warnings
- Nuke button — broadcasts NUKE_SIGNAL to all members and destroys the room
- Pending invitation accept/decline flow
- Same DecryptText animation as DM layer

---

### `ZKPost.tsx` — Zero-Knowledge Post Composer

Full post creation flow with anonymous and public modes.

- **Anonymous mode** — Semaphore ZK proof generated client-side (WASM). `verifiableAuthor = ZERO_ADDRESS` on-chain. Post text never stored — only `keccak256(content)`.
- **Public mode** — wallet address attached as verifiable author. Photo uploads enabled.
- AI content moderation runs server-side before proof generation
- NSFW auto-detection on image uploads with dismissible warning badge
- On-chain submission: `OdenNetwork.createPost(postId, contentHash, nullifierHash, proof, author)`
- Dev mode (contract = ZERO_ADDRESS): skips ZK + on-chain, posts to API route for local dev
- Proof points ABI-encoded as `uint256[8] → bytes` for the Semaphore on-chain verifier
- Encrypted media pipeline architecture documented inline (AES-GCM → IPFS)
- Status row animations: Moderating → Generating ZK proof → Approved → Confirming
- Neon purple cyberpunk UI with scan-line overlay + corner accent decorations

### `AnonymousPostModal.tsx` — Standalone ZK Anonymous Post Modal

Modal version of the anonymous post flow for use outside the main feed composer.

- Loads or auto-generates Semaphore identity from localStorage on first use
- Single-member group proof — proves group membership without revealing which member
- `keccak256(content)` as ZK signal; nullifier prevents double-posting with same identity
- Groth16 proof via `@semaphore-protocol/proof` with local WASM/zkey files
- Proof bytes encoded and submitted to `PrivNet.createPost(...)` on-chain

### `TipButton.tsx` — ETH Boost / Tip Component

Direct ETH tipping from post to author, no contract or fee.

- Quick-select amounts (0.001 → 0.1 ETH) + custom input
- Live ETH balance display via `useBalance`
- `sendTransaction({ to: recipientAddress, value: parseEther(amount) })` — direct transfer
- Confetti burst + particle animation (ETH particles travel from button to top of screen) on success
- Tip records written to localStorage for `TipEarnings` to display
- Auto-closes modal 2s after confirmed tx

### `TipEarnings.tsx` — Boost Earnings Dashboard

Collapsible panel showing incoming ETH boosts received on posts.

- Reads and aggregates tip records from localStorage (written by `TipButton`)
- Total aggregates unclaimed tips only
- "Acknowledge" button marks tips as seen (local state, doesn't affect on-chain tx)
- Basescan link for each tip with a txHash
- Only renders when wallet connected

---

## Tech

| Layer | Stack |
|---|---|
| Messaging protocol | [XMTP](https://xmtp.org) |
| Wallet / chain | [wagmi](https://wagmi.sh) + Base L2 |
| Animation | [Framer Motion](https://www.framer.com/motion/) |
| Icons | [Lucide React](https://lucide.dev) |
| Framework | Next.js (App Router) |

---

## Architecture overview

```
OChat.tsx / OChatRooms.tsx
        │
        ├── xmtp-service          # XMTP client wrapper (initXmtp, sendMessage, streamMessages, etc.)
        ├── ochat-storage         # Conversation cache, nicknames, inbox address map
        ├── profile-storage       # User profile (display name, avatar)
        └── UI primitives         # GlassCard, ConnectWalletCard (bring your own)
```

Service interfaces are documented in [`src/services/`](./src/services/).

---

## Key patterns

**Decrypt animation**  
Messages arrive as scrambled characters, then resolve left-to-right using `requestAnimationFrame`. Duration scales with message length. New messages only — existing messages skip the animation.

**Control messages**  
Presence, delivery receipts and nuke signals are encoded as JSON payloads over the same XMTP stream, filtered out before render. No side channel needed.

**Image compression**  
Before sending, images are drawn to a canvas and iteratively compressed (quality `0.8 → 0.1`) until under the XMTP attachment size limit.

**Installation limit handling**  
XMTP caps device installations. When the limit is hit, the app detects the specific error code and offers a one-click revoke-all-and-reconnect flow rather than a dead end.

---

## Live

These components are running in production at **[oden-net-work.vercel.app](https://oden-net-work.vercel.app)**.  
The $XR token launch is imminent — follow **[@odennetworkXR](https://x.com/odennetworkXR)** for updates.

---

*Solo-built. No VC. Privacy-first.*
