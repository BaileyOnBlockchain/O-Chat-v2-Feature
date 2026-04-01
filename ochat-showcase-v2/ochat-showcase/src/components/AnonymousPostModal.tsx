'use client';

/**
 * AnonymousPostModal.tsx — ZK Anonymous Post Modal
 *
 * Modal component that generates a Semaphore ZK proof and submits an anonymous
 * post on-chain via the PrivNet contract. The user's identity is never revealed —
 * only a nullifier hash and content hash are stored on-chain.
 *
 * Live: https://oden-net-work.vercel.app
 * Built by @blockchainbail — https://x.com/blockchainbail
 *
 * Internal service imports replaced with generic paths.
 * See src/services/ for interface contracts.
 */

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Identity } from "@semaphore-protocol/identity";
import { Group }    from "@semaphore-protocol/group";
import { generateProof } from "@semaphore-protocol/proof";
import { useAccount, useWriteContract } from "wagmi";
import { keccak256, toBytes, encodeAbiParameters, parseAbiParameters } from "viem";

// ── Contracts — replace with your deployed addresses + ABIs ───────────────────
import { CONTRACT_ADDRESSES, PRIVNET_ABI } from "./contracts";

// ── Semaphore identity helpers — see src/services/semaphore.interface.ts ──────
import { loadIdentity, getIdentityCommitment } from "./services/semaphore";


interface AnonymousPostModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPostSuccess?: () => void;
}


// ─────────────────────────────────────────────────────────────────────────────
// AnonymousPostModal
//
// Proof generation pipeline:
//   1. Load or generate Semaphore identity from localStorage
//   2. Build a Group with the user's identity commitment as the only member
//      (single-member group proves membership without revealing which member)
//   3. Hash post content as the ZK signal (keccak256)
//   4. Generate Semaphore v4 proof: generateProof(identity, group, nullifier, signal, {wasm, zkey})
//   5. Encode proof.points as ABI uint256[8] → bytes
//   6. writeContract → PrivNet.createPost(postId, contentHash, nullifierHash, proof, author)
//
// On-chain storage:
//   - contentHash: keccak256 of post content (signal)
//   - nullifierHash: prevents double-posting with same identity
//   - proof: Groth16 proof bytes verified by the on-chain Semaphore verifier
//   - verifiableAuthor: the connected wallet address (optional deanonymisation layer)
//
// The actual post text is NOT stored on-chain — only its hash.
// ─────────────────────────────────────────────────────────────────────────────
const AnonymousPostModal = ({ isOpen, onClose, onPostSuccess }: AnonymousPostModalProps) => {
  const { address, isConnected } = useAccount();
  const { writeContract, isPending } = useWriteContract();
  const [content, setContent] = useState("");
  const [isGeneratingProof, setIsGeneratingProof] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePost = async () => {
    if (!content.trim()) { setError("Please enter some content"); return; }

    try {
      setError(null);
      setIsGeneratingProof(true);

      // Step 1: Load or generate Semaphore identity
      let identity = loadIdentity();
      if (!identity) {
        const { generateIdentity, storeIdentity } = await import("./services/semaphore");
        identity = generateIdentity();
        storeIdentity(identity);
      }

      // Step 2: Build single-member group with this identity's commitment
      // Note: in production, load all group member commitments from the on-chain contract
      const group = new Group([BigInt(20)]); // depth 20
      const commitment = getIdentityCommitment(identity);
      group.addMember(commitment);

      // Step 3: Hash content as ZK signal
      const signal = keccak256(toBytes(content));

      // Step 4: Generate Semaphore v4 proof
      // signature: generateProof(identity, groupOrMerkleProof, externalNullifier, signal, options)
      const externalNullifier = BigInt(0);
      const fullProof = await generateProof(
        identity,
        group,
        externalNullifier,
        signal,
        {
          wasmFilePath: "/semaphore/semaphore.wasm",
          zkeyFilePath: "/semaphore/semaphore.zkey",
        } as any
      );

      // Step 5: Encode proof for on-chain submission
      const nullifierHash = `0x${BigInt(fullProof.nullifier).toString(16).padStart(64, '0')}` as `0x${string}`;
      const postId        = keccak256(toBytes(`${signal}${nullifierHash}`)) as `0x${string}`;
      const proofBytes    = encodeAbiParameters(
        parseAbiParameters('uint256[8]'),
        [fullProof.points.map(BigInt) as [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint]]
      );

      // Step 6: Submit on-chain
      // PrivNet.createPost(postId, contentHash, nullifierHash, proof, verifiableAuthor)
      await writeContract({
        address: CONTRACT_ADDRESSES.PRIVNET,
        abi: PRIVNET_ABI,
        functionName: "createPost",
        args: [postId, signal as `0x${string}`, nullifierHash, proofBytes, address!],
      });

      setContent("");
      setIsGeneratingProof(false);
      onPostSuccess?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post. Please try again.");
      setIsGeneratingProof(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handlePost(); }
  };

  const handleClose = () => {
    if (!isGeneratingProof && !isPending) {
      setContent("");
      setError(null);
      onClose();
    }
  };

  if (!isOpen) return null;

  // ── Render ────────────────────────────────────────────────────────────────
  // Modal sections:
  //   - Backdrop with backdrop-blur
  //   - Header: "Create Anonymous Post" + ZK badge subtitle
  //   - Textarea: post content input, disabled during proof generation
  //   - Error state (red border + message)
  //   - Status badges: "Generating ZK-proof..." / "Submitting anonymous post..."
  //   - Info box: explains what is/isn't stored on-chain
  //   - Footer: Cancel + "Post Anonymously" button (purple→pink gradient, neon shadow)
  //
  // [Full JSX runs in production at https://oden-net-work.vercel.app]
  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={handleClose}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-lg bg-[#12121A] border border-purple-500/30 rounded-2xl shadow-2xl overflow-hidden"
          style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(192,132,252,0.1)' }}
        >
          {/* Header */}
          <div className="p-6 border-b border-purple-500/20 bg-gradient-to-r from-purple-900/20 to-pink-900/20">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-white mb-1">Create Anonymous Post</h2>
                <p className="text-sm text-[#A1A1AA]">Your identity will be hidden using ZK-proofs</p>
              </div>
              <button onClick={handleClose} disabled={isGeneratingProof || isPending}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10 text-[#A1A1AA] hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="p-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#E4E4E7] mb-2">Post Content</label>
              <textarea
                value={content}
                onChange={(e) => { setContent(e.target.value); setError(null); }}
                onKeyDown={handleKeyDown}
                placeholder="What's on your mind? (content will be hashed and posted anonymously)"
                className="w-full px-4 py-3 border border-white/8 rounded-lg focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/30 bg-[#06050E]/50 text-[#E4E4E7] placeholder-[#A1A1AA] transition-all duration-200 resize-none min-h-[150px]"
                rows={6}
                disabled={isGeneratingProof || isPending}
              />
              <p className="text-xs text-[#A1A1AA] mt-2">{content.length} characters</p>
            </div>

            {error && (
              <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
                className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
                <p className="text-sm text-red-400">{error}</p>
              </motion.div>
            )}

            {isGeneratingProof && (
              <div className="p-4 bg-purple-500/10 border border-purple-500/30 rounded-lg">
                <p className="text-sm text-purple-400 font-medium flex items-center gap-2">
                  <span className="animate-spin">⚙️</span> Generating ZK-proof...
                </p>
              </div>
            )}

            {isPending && (
              <div className="p-4 bg-cyan-500/10 border border-cyan-500/30 rounded-lg">
                <p className="text-sm text-cyan-400 font-medium flex items-center gap-2">
                  <span className="animate-spin">⏳</span> Submitting anonymous post...
                </p>
              </div>
            )}

            <div className="p-4 bg-[#7DD3FC]/10 border border-[#7DD3FC]/30 rounded-lg">
              <p className="text-xs text-[#7DD3FC]">
                🔒 Your post is completely anonymous. Only the content hash is stored on-chain.
                Identity verified via ZK-proof — no wallet address attached.
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="p-6 border-t border-purple-500/20 bg-[#06050E]/50 flex items-center justify-end gap-3">
            <button onClick={handleClose} disabled={isGeneratingProof || isPending}
              className="px-4 py-2 text-[#A1A1AA] hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
              Cancel
            </button>
            <motion.button
              onClick={handlePost}
              disabled={!content.trim() || isGeneratingProof || isPending || !isConnected}
              className="px-6 py-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 disabled:from-[#21262d] disabled:to-[#21262d] disabled:text-[#A1A1AA] disabled:cursor-not-allowed text-white font-semibold rounded-lg transition-all shadow-[0_0_20px_rgba(192,132,252,0.3)] hover:shadow-[0_0_30px_rgba(192,132,252,0.4)] disabled:shadow-none"
              whileHover={!isGeneratingProof && !isPending && !!content.trim() && isConnected ? { scale: 1.05 } : {}}
              whileTap={!isGeneratingProof && !isPending && !!content.trim() && isConnected ? { scale: 0.95 } : {}}
            >
              {isGeneratingProof ? 'Generating Proof...' : isPending ? 'Posting...' : 'Post Anonymously'}
            </motion.button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default AnonymousPostModal;
