'use client';

/**
 * TipEarnings.tsx — ETH Boost Earnings Panel
 *
 * Collapsible dashboard showing incoming ETH boosts received on posts.
 * Reads from localStorage tip records written by TipButton, aggregates totals,
 * and links each tip to its transaction on Basescan.
 *
 * Live: https://oden-net-work.vercel.app
 * Built by @blockchainbail — https://x.com/blockchainbail
 */

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAccount } from 'wagmi';
import { Gift, ChevronDown, ChevronUp, ExternalLink, CheckCircle, Clock } from 'lucide-react';


// ─────────────────────────────────────────────────────────────────────────────
// Tip record schema — written by TipButton.tsx into localStorage
// key: 'oden-pending-tips'
// value: Record<recipientAddress, TipRecord[]>
// ─────────────────────────────────────────────────────────────────────────────
interface TipRecord {
  id: string;
  amount: string;      // ETH amount as string (e.g. "0.005")
  from: string;        // sender wallet address
  postId: string;
  timestamp: number;   // Unix ms
  txHash?: string;     // Basescan link
  claimed?: boolean;   // acknowledged / dismissed by recipient
}


// ─────────────────────────────────────────────────────────────────────────────
// TipEarnings
//
// Design decisions:
//   - Tips are already on-chain (direct ETH transfers), localStorage is display-only
//   - "Acknowledge" marks a tip as claimed locally — removes it from the pending list
//   - Total aggregates unclaimed tips only (gives users incentive to acknowledge)
//   - Collapsible to keep profile sidebar compact
//   - Only rendered when wallet is connected (returns null otherwise)
//   - Links to Basescan for each tip with a txHash
// ─────────────────────────────────────────────────────────────────────────────
export function TipEarnings() {
  const { address, isConnected } = useAccount();
  const [isExpanded, setIsExpanded]     = useState(false);
  const [pendingTips, setPendingTips]   = useState<TipRecord[]>([]);
  const [totalEarnings, setTotalEarnings] = useState('0');

  // ── Load unclaimed tips from localStorage on wallet connect ───────────────
  useEffect(() => {
    if (!address) return;
    try {
      const stored = localStorage.getItem('oden-pending-tips');
      if (stored) {
        const tips     = JSON.parse(stored);
        const userTips = tips[address] || [];
        const unclaimed = userTips.filter((t: TipRecord) => !t.claimed);
        setPendingTips(unclaimed);
        const total = unclaimed.reduce((acc: number, t: TipRecord) => acc + parseFloat(t.amount), 0);
        setTotalEarnings(total.toFixed(5));
      }
    } catch {}
  }, [address]);

  const formatAddress = (addr: string) => `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  const formatDate    = (timestamp: number) =>
    new Date(timestamp).toLocaleDateString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });

  // ── Acknowledge a tip — removes it from the pending list ──────────────────
  // Does not affect the on-chain tx — purely a display state
  const markAsClaimed = useCallback((tipId: string) => {
    if (!address) return;
    try {
      const stored = localStorage.getItem('oden-pending-tips');
      if (stored) {
        const tips     = JSON.parse(stored);
        const userTips = tips[address] || [];
        const updated  = userTips.map((t: TipRecord) => t.id === tipId ? { ...t, claimed: true } : t);
        tips[address]  = updated;
        localStorage.setItem('oden-pending-tips', JSON.stringify(tips));

        const unclaimed = updated.filter((t: TipRecord) => !t.claimed);
        setPendingTips(unclaimed);
        const total = unclaimed.reduce((acc: number, t: TipRecord) => acc + parseFloat(t.amount), 0);
        setTotalEarnings(total.toFixed(5));
      }
    } catch {}
  }, [address]);

  if (!isConnected) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.15, duration: 0.5, ease: 'easeOut' }}
      className="bg-gradient-to-br from-[rgba(0,240,255,0.08)] to-[rgba(34,211,238,0.04)] backdrop-blur-sm rounded-xl border border-cyan-500/20 overflow-hidden"
    >
      {/* Header — always visible, click to expand */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full p-4 flex items-center justify-between hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-cyan-500/30 to-blue-500/30 flex items-center justify-center border border-cyan-400/30">
            <Gift className="w-5 h-5 text-cyan-400" />
          </div>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-white">ETH Boosts Received</h3>
            <p className="text-xs text-gray-400">Your boost earnings from posts</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-lg font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-400">
              {totalEarnings} ETH
            </div>
            <div className="text-xs text-gray-500">from tips on posts</div>
          </div>
          {isExpanded ? <ChevronUp className="w-5 h-5 text-gray-400" /> : <ChevronDown className="w-5 h-5 text-gray-400" />}
        </div>
      </button>

      {/* Expandable tip history */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-4">
              <div>
                <h4 className="text-sm font-medium text-gray-400 mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4" /> Recent Boosts Received
                </h4>

                {pendingTips.length === 0 ? (
                  <div className="text-center py-6 text-gray-500 text-sm">
                    <Gift className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p>No boosts received yet</p>
                    <p className="text-xs mt-1">ETH boosts from your posts will appear here</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {pendingTips.slice(0, 10).map((tip) => (
                      <div key={tip.id}
                        className="flex items-center justify-between p-3 rounded-lg bg-black/20 border border-white/5">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-white">+{tip.amount} ETH</span>
                            {tip.txHash && (
                              <a href={`https://basescan.org/tx/${tip.txHash}`}
                                target="_blank" rel="noopener noreferrer"
                                className="text-cyan-400 hover:text-cyan-300">
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          <div className="text-xs text-gray-500">
                            From {formatAddress(tip.from)} • {formatDate(tip.timestamp)}
                          </div>
                        </div>
                        <button onClick={() => markAsClaimed(tip.id)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 text-xs font-medium hover:bg-cyan-500/30 transition-colors flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" /> Acknowledge
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="text-xs text-gray-500 text-center p-3 rounded-lg bg-black/20 border border-white/5">
                💡 ETH boosts are sent directly to your wallet on Base.
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
