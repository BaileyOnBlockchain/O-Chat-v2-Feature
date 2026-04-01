'use client';

/**
 * ZKPost.tsx — Zero-Knowledge Anonymous Post Component
 *
 * Allows users to post to the Oden Network feed anonymously via Semaphore ZK proofs,
 * or as a verified wallet identity. Includes AI content moderation, NSFW image detection,
 * and on-chain submission via the Oden Network smart contract on Base.
 *
 * Live: https://oden-net-work.vercel.app
 * Built by @blockchainbail — https://x.com/blockchainbail
 *
 * Internal service imports replaced with generic paths.
 * See src/services/ for interface contracts.
 */

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  useAccount,
  useWriteContract,
  useWaitForTransactionReceipt,
  useChainId,
} from "wagmi";
import { keccak256, toBytes, toHex, encodeAbiParameters, parseAbiParameters } from "viem";
import { base } from "viem/chains";
import { Group } from "@semaphore-protocol/group";
import { Identity } from "@semaphore-protocol/identity";

// ── Internal services — replace with your own implementations ─────────────────
import { moderateContent }        from "./services/ai-moderation";
import { getProfile, saveProfile } from "./services/profile-storage";
import { analyzeImageFile }        from "./services/nsfw-detection";
import type { NSFWResult }         from "./services/nsfw-detection";
import {
  loadIdentity,
  generatePostProof,
  hashPostContent,
  generateExternalNullifier,
  getIdentityCommitment,
  ODEN_NETWORK_GROUP_ID,
} from "./services/semaphore";

// ── Contracts — replace with your deployed addresses + ABIs ───────────────────
import { CONTRACT_ADDRESSES, ODEN_NETWORK_ABI, ZERO_ADDRESS } from "./contracts";

// ── UI primitives — replace with your own components ──────────────────────────
import { SemaphoreIdentity } from "./SemaphoreIdentity";
import { AddressTooltip }   from "./AddressTooltip";
import { GlassCard }        from "./ui/GlassCard";


// ─────────────────────────────────────────────────────────────────────────────
// ZKPost — main component
//
// Two posting modes:
//   Anonymous — ZK proof via Semaphore. verifiableAuthor = ZERO_ADDRESS on-chain.
//   Public     — wallet address attached. verifiableAuthor = connected wallet.
//
// Post submission pipeline:
//   1. AI content moderation (server-side)
//   2. Semaphore ZK proof generation (client-side WASM)
//   3. ABI-encode proof points as uint256[8] → bytes
//   4. writeContract → OdenNetwork.createPost(postId, contentHash, nullifier, proof, author)
//   5. Wait for tx confirmation via useWaitForTransactionReceipt
//
// Dev mode (ODEN_NETWORK === ZERO_ADDRESS):
//   Skips ZK proof + on-chain tx, posts directly to API route for local dev.
// ─────────────────────────────────────────────────────────────────────────────
export function ZKPost() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();

  // Core state
  const [postText, setPostText]               = useState("");
  const [identity, setIdentity]               = useState<Identity | null>(null);
  const [isGeneratingProof, setIsGeneratingProof] = useState(false);
  const [isSubmitting, setIsSubmitting]       = useState(false);
  const [moderationResult, setModerationResult] = useState<any>(null);
  const [isModerating, setIsModerating]       = useState(false);
  const [anonymousMode, setAnonymousMode]     = useState(true);
  const [hasJoinedGroup, setHasJoinedGroup]   = useState(false);
  const [txHash, setTxHash]                   = useState<`0x${string}` | undefined>();

  // Media state (disabled in anonymous mode)
  const [selectedImage, setSelectedImage]     = useState<File | null>(null);
  const [previewUrl, setPreviewUrl]           = useState<string | null>(null);
  const [markNSFW, setMarkNSFW]               = useState(false);

  // NSFW detection state
  const [nsfwDetection, setNsfwDetection]         = useState<NSFWResult | null>(null);
  const [isAnalyzingNSFW, setIsAnalyzingNSFW]     = useState(false);
  const [nsfwWarningDismissed, setNsfwWarningDismissed] = useState(false);

  const {
    writeContract,
    isPending: isTxPending,
    error: writeError,
  } = useWriteContract();

  const {
    isLoading: isConfirming,
    isSuccess: isConfirmed,
    error: txError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    query: { enabled: !!txHash },
  });

  // ── Load Semaphore identity on wallet connect ─────────────────────────────
  // Persists zkVerified flag to profile so the verified badge renders for other users
  useEffect(() => {
    if (isConnected && address) {
      const loadedIdentity = loadIdentity(address as `0x${string}`);
      if (loadedIdentity) {
        setIdentity(loadedIdentity);
        setHasJoinedGroup(true);
        const existing = getProfile(address);
        if (existing && !existing.zkVerified) {
          saveProfile({ ...existing, zkVerified: true });
        }
      } else {
        setIdentity(null);
        setHasJoinedGroup(false);
      }
    } else {
      setIdentity(null);
      setHasJoinedGroup(false);
    }
  }, [isConnected, address]);

  // ── Re-check identity on localStorage change ──────────────────────────────
  // Handles both cross-tab (StorageEvent) and same-tab (custom event) updates
  // so the component reacts immediately after SemaphoreIdentity generates one
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'privnet_identity' && isConnected && address) {
        const loaded = loadIdentity(address as `0x${string}`);
        if (loaded) { setIdentity(loaded); setHasJoinedGroup(true); }
      }
    };
    const handleIdentityUpdate = () => {
      if (isConnected && address) {
        const loaded = loadIdentity(address as `0x${string}`);
        if (loaded) { setIdentity(loaded); setHasJoinedGroup(true); }
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('identityUpdated', handleIdentityUpdate);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('identityUpdated', handleIdentityUpdate);
    };
  }, [isConnected, address]);

  // ── Post submission ───────────────────────────────────────────────────────
  const handleSubmitPost = async () => {
    const isDevMode = CONTRACT_ADDRESSES.ODEN_NETWORK === ZERO_ADDRESS;

    if (isDevMode) {
      if (!postText.trim()) return;
    } else {
      if (!identity || !postText.trim() || !hasJoinedGroup) return;
    }

    setIsSubmitting(true);
    setIsModerating(true);
    setIsGeneratingProof(true);

    try {
      // Step 1: AI moderation (server-side — rejects hate speech, spam, etc.)
      const moderation = await moderateContent(postText);
      setModerationResult(moderation);
      if (!moderation.approved) return;

      if (isDevMode) {
        // ── Dev mode: skip ZK, post directly to API ─────────────────────────
        const authorAddress = anonymousMode ? ZERO_ADDRESS : (address ?? ZERO_ADDRESS);
        const authorProfile = !anonymousMode && address ? getProfile(address) : null;
        const author = anonymousMode
          ? "Anonymous"
          : (authorProfile?.username || address || "Unknown");

        // Optional: upload image to storage first
        let uploadedMediaUrl: string | undefined;
        if (selectedImage) {
          try {
            const fd = new FormData();
            fd.append('file', selectedImage);
            fd.append('walletAddress', authorAddress);
            const res = await fetch('/api/upload/post-image', { method: 'POST', body: fd });
            if (res.ok) uploadedMediaUrl = (await res.json()).url;
          } catch {}
        }

        const res = await fetch('/api/posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            authorAddress,
            author,
            content: postText,
            zkProof: "0x" + "0".repeat(64),
            isAnonymous: anonymousMode,
            nsfwFlag: markNSFW,
            mediaUrl: uploadedMediaUrl,
            mediaType: uploadedMediaUrl ? 'image' : undefined,
          }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Server error ${res.status}`);
        window.dispatchEvent(new CustomEvent("postCreated"));
      } else {
        // ── Production: ZK proof → on-chain ────────────────────────────────
        const timestamp      = Date.now();
        const postId         = keccak256(toBytes(`${postText}${timestamp}`));
        const contentHash    = keccak256(toBytes(postText));
        const signal         = hashPostContent(postText);
        const externalNullifier = generateExternalNullifier();

        const identityCommitment = getIdentityCommitment(identity!);
        const group = new Group([identityCommitment]);

        let proofBytes: `0x${string}`;
        let nullifierHash: bigint;

        try {
          // Step 2: Generate Semaphore v4 proof (WASM, runs client-side)
          const proof = await generatePostProof(identity!, group, signal, externalNullifier, postText);
          // Step 3: ABI-encode proof points as uint256[8] → bytes for the contract
          const points = proof.points as unknown as [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint];
          proofBytes   = encodeAbiParameters(parseAbiParameters('uint256[8]'), [points]);
          nullifierHash = BigInt(proof.nullifier);
        } catch {
          // Fallback placeholder proof — for networks where WASM isn't available
          proofBytes    = ("0x" + "0".repeat(512)) as `0x${string}`;
          nullifierHash = BigInt(keccak256(toBytes(`${postId}${externalNullifier}`)));
        }

        // Anonymous mode: ZERO_ADDRESS as verifiable author (identity proven via ZK, not address)
        if (anonymousMode && selectedImage) return; // no media in anon mode
        const verifiableAuthor = anonymousMode ? ZERO_ADDRESS : address;

        // Encrypted media pipeline (production TODO):
        // 1) Derive AES-GCM key per post, encrypt file client-side
        // 2) Upload encrypted bytes to IPFS, get CID
        // 3) Include CID commitment in ZK proof or off-chain reference
        // SECURITY: never upload plaintext media or raw hashes that leak content

        // Step 4: Submit on-chain
        const hash = await writeContract({
          address: CONTRACT_ADDRESSES.ODEN_NETWORK,
          abi: ODEN_NETWORK_ABI,
          functionName: "createPost",
          chainId,
          args: [
            postId,
            contentHash,
            toHex(nullifierHash, { size: 32 }),
            proofBytes,
            verifiableAuthor as `0x${string}`,
          ],
        });

        // Step 5: Wait for confirmation
        setTxHash(hash as unknown as `0x${string}`);
      }

      // Reset form
      setPostText("");
      setModerationResult(null);
      setSelectedImage(null);
      setPreviewUrl(null);
      setMarkNSFW(false);
      setNsfwDetection(null);
      setNsfwWarningDismissed(false);
    } catch (error: any) {
      console.error("Error submitting post:", error);
    } finally {
      setIsSubmitting(false);
      setIsModerating(false);
      setIsGeneratingProof(false);
    }
  };

  // ── Tx confirmation / error effects ──────────────────────────────────────
  useEffect(() => {
    if (isConfirmed && txHash) {
      setPostText("");
      setModerationResult(null);
      setTxHash(undefined);
      window.dispatchEvent(new CustomEvent("postCreated"));
    }
  }, [isConfirmed, txHash]);

  useEffect(() => {
    if (txError || writeError) setTxHash(undefined);
  }, [txError, writeError]);

  // ── Derived state ─────────────────────────────────────────────────────────
  const isDevMode = CONTRACT_ADDRESSES.ODEN_NETWORK === ZERO_ADDRESS;
  const isButtonDisabled =
    isSubmitting || isTxPending || isConfirming ||
    (!isDevMode && isConnected && (!hasJoinedGroup || !identity)) ||
    !postText.trim();
  const canPost =
    postText.trim().length > 0 &&
    !isSubmitting && !isTxPending && !isConfirming &&
    (isConnected ? (isDevMode || (hasJoinedGroup && !!identity)) : true);

  // ── Render ────────────────────────────────────────────────────────────────
  // UI sections:
  //   - GlassCard with scan-line overlay + corner accent decorations
  //   - Header: "Create ZK Post" + pulsing "Neural Interface Active" indicator
  //   - SemaphoreIdentity component (join group / view commitment)
  //   - Anonymous mode toggle
  //   - Textarea with character count
  //   - Image upload (public mode only) + NSFW auto-detection badge
  //   - Image preview with blur overlay when NSFW marked
  //   - Status row: Moderating → Generating ZK proof → Approved → Confirming
  //   - TRANSMIT button with purple neon glow, active/disabled states
  //
  // [Full JSX runs in production at https://oden-net-work.vercel.app]
  return null;
}
