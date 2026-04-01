'use client';

/**
 * TipButton.tsx — ETH Boost / Tip Component
 *
 * Allows users to send ETH tips ("Boosts") directly to post authors on Base.
 * Includes quick-select amounts, custom input, live balance display,
 * confetti + particle animation on success, and localStorage tip history.
 *
 * Live: https://oden-net-work.vercel.app
 * Built by @blockchainbail — https://x.com/blockchainbail
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAccount, useBalance, useSendTransaction, useWaitForTransactionReceipt, useChainId } from 'wagmi';
import { parseEther, formatEther } from 'viem';
import { X, Wallet, Gift, Loader2, CheckCircle, AlertCircle } from 'lucide-react';

// ── UI primitives — replace with your own implementations ─────────────────────
// Toast: floating notification (success/error)
// Confetti: full-screen confetti burst on tip success
// TipParticles: ETH particles animating from button to top of screen
import { Toast }        from './ui/Toast';
import { Confetti }     from './ui/Confetti';
import { TipParticles } from './ui/TipParticles';


interface TipButtonProps {
  postId: string;
  recipientAddress?: `0x${string}`;
  recipientName?: string;
  onTipSuccess?: (amount: string) => void;
}

// Quick-select tip amounts (ETH)
const TIP_AMOUNTS = ['0.001', '0.005', '0.01', '0.025', '0.05', '0.1'];


// ─────────────────────────────────────────────────────────────────────────────
// TipButton
//
// Tip flow:
//   1. User clicks "Boost" → modal opens
//   2. Select quick-select amount or enter custom amount
//   3. Click "Send X ETH" → sendTransaction({ to: recipientAddress, value: parseEther(amount) })
//   4. useWaitForTransactionReceipt polls for confirmation
//   5. On success:
//      - Confetti + TipParticles fire from button position
//      - Tip record written to localStorage under 'oden-pending-tips'
//      - onTipSuccess callback fired (e.g. to update post tip count)
//      - Modal auto-closes after 2s
//
// Tips are direct ETH transfers — no contract, no fee, no intermediary.
// Tip records in localStorage are display-only (amounts are already on-chain).
// ─────────────────────────────────────────────────────────────────────────────
export function TipButton({ postId, recipientAddress, recipientName, onTipSuccess }: TipButtonProps) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const [amount, setAmount]           = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [showModal, setShowModal]     = useState(false);
  const [triggerConfetti, setTriggerConfetti] = useState(false);
  const [toast, setToast]             = useState<{ message: string; type: 'success' | 'error'; visible: boolean }>
                                        ({ message: "", type: 'success', visible: false });
  const [txStatus, setTxStatus]       = useState<'idle' | 'sending' | 'success' | 'error'>('idle');

  const buttonRef = useRef<HTMLButtonElement>(null);
  const modalRef  = useRef<HTMLDivElement>(null);

  // ETH balance for the connected wallet on the current chain
  const { data: ethBalance, refetch: refetchBalance } = useBalance({ address, chainId });

  // Direct ETH send — no contract call
  const { sendTransaction, data: txHash, isPending, error: sendError } = useSendTransaction();
  const { isSuccess: txSuccess } = useWaitForTransactionReceipt({
    hash: txHash,
    query: { enabled: !!txHash },
  });

  // ── Tx success ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (txSuccess && txStatus === 'sending') {
      setTxStatus('success');
      setTriggerConfetti(true);
      setToast({ message: `Successfully tipped ${amount || customAmount} ETH! 🎉`, type: 'success', visible: true });
      onTipSuccess?.(amount || customAmount);
      refetchBalance();

      // Write tip to localStorage for TipEarnings component to display
      if (recipientAddress) {
        try {
          const tips = JSON.parse(localStorage.getItem('oden-pending-tips') || '{}');
          const userTips = tips[recipientAddress] || [];
          userTips.push({
            id: `tip-${Date.now()}`,
            amount: amount || customAmount,
            from: address,
            postId,
            timestamp: Date.now(),
            txHash,
          });
          tips[recipientAddress] = userTips;
          localStorage.setItem('oden-pending-tips', JSON.stringify(tips));
        } catch {}
      }

      setTimeout(() => {
        setShowModal(false);
        setAmount('');
        setCustomAmount('');
        setTxStatus('idle');
      }, 2000);
    }
  }, [txSuccess, txStatus, amount, customAmount, onTipSuccess, refetchBalance, address, postId, recipientAddress, txHash]);

  // ── Tx error ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (sendError) {
      setTxStatus('error');
      setToast({
        message: sendError.message.includes('User rejected') ? 'Transaction cancelled' : 'Transaction failed. Please try again.',
        type: 'error',
        visible: true,
      });
    }
  }, [sendError]);

  // ── Send tip ──────────────────────────────────────────────────────────────
  const handleTip = useCallback(() => {
    const tipAmount = amount || customAmount;
    if (!address || !tipAmount || parseFloat(tipAmount) <= 0 || !recipientAddress) return;

    const ethValue = parseEther(tipAmount);
    if (ethValue > (ethBalance?.value ?? 0n)) {
      setToast({ message: 'Insufficient ETH balance', type: 'error', visible: true });
      return;
    }

    setTxStatus('sending');
    sendTransaction({ to: recipientAddress, value: ethValue });
  }, [address, amount, customAmount, recipientAddress, ethBalance, sendTransaction]);

  const formatBalance = (balance: bigint | undefined) => {
    if (!balance) return '0.0000';
    const num = parseFloat(formatEther(balance));
    if (num < 0.0001 && num > 0) return '<0.0001';
    return num.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  };

  const selectedAmount  = amount || customAmount;
  const isValidAmount   = selectedAmount && parseFloat(selectedAmount) > 0;
  const hasEnoughBalance = ethBalance && isValidAmount
    ? parseEther(selectedAmount) <= ethBalance.value
    : false;

  // Close modal on outside click (not during active tx)
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(event.target as Node)) {
        if (txStatus === 'idle' || txStatus === 'success' || txStatus === 'error') setShowModal(false);
      }
    };
    if (showModal) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showModal, txStatus]);

  // Particle animation origin — fires from center of the Boost button
  const fromPos = buttonRef.current
    ? {
        x: buttonRef.current.getBoundingClientRect().left + buttonRef.current.offsetWidth / 2,
        y: buttonRef.current.getBoundingClientRect().top + buttonRef.current.offsetHeight / 2,
      }
    : { x: 0, y: 0 };

  return (
    <>
      {/* Boost trigger button */}
      <motion.button
        ref={buttonRef}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => setShowModal(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500/20 to-purple-500/20 border border-cyan-400/30 text-cyan-300 text-sm font-medium hover:border-cyan-400/50 transition-all"
        title="Boost / Show Love"
      >
        <Gift className="w-4 h-4" />
        <span>Boost</span>
      </motion.button>

      {/* Tip modal */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[600] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
          >
            <motion.div
              ref={modalRef}
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="w-full max-w-md rounded-2xl bg-gradient-to-br from-[#18182a] to-[#0f0d1a] border border-cyan-500/30 shadow-[0_0_40px_rgba(0,240,255,0.2)] overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between p-5 border-b border-cyan-500/20">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-cyan-500 to-blue-500 flex items-center justify-center">
                    <Gift className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-white">Boost / Show Love</h3>
                    <p className="text-sm text-gray-400">
                      {recipientName
                        ? `To ${recipientName}`
                        : recipientAddress
                          ? `To ${recipientAddress.slice(0, 6)}...${recipientAddress.slice(-4)}`
                          : 'Support the creator'}
                    </p>
                  </div>
                </div>
                <button onClick={() => setShowModal(false)} disabled={txStatus === 'sending'}
                  className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/5 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Content */}
              <div className="p-5 space-y-5">
                {!isConnected ? (
                  <div className="text-center py-8">
                    <Wallet className="w-12 h-12 mx-auto mb-3 text-cyan-400" />
                    <p className="text-white mb-2">Connect Wallet</p>
                    <p className="text-sm text-gray-400">Please connect your wallet to send tips</p>
                  </div>
                ) : txStatus === 'success' ? (
                  <div className="text-center py-8">
                    <CheckCircle className="w-16 h-16 mx-auto mb-4 text-green-400" />
                    <p className="text-xl font-semibold text-white mb-2">Boosted! 🎉</p>
                    <p className="text-gray-400">{selectedAmount} ETH sent successfully</p>
                  </div>
                ) : (
                  <>
                    {/* ETH balance display */}
                    <div className="p-4 rounded-xl bg-black/40 border border-cyan-500/20">
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-gray-400">Your ETH Balance</span>
                        <div className="flex items-center gap-2">
                          <span className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-400">
                            {formatBalance(ethBalance?.value)}
                          </span>
                          <span className="text-cyan-400 font-semibold">ETH</span>
                        </div>
                      </div>
                    </div>

                    {/* Quick select */}
                    <div>
                      <label className="block text-sm text-gray-400 mb-2">Quick Select</label>
                      <div className="grid grid-cols-3 gap-2">
                        {TIP_AMOUNTS.map((amt) => (
                          <button key={amt}
                            onClick={() => { setAmount(amt); setCustomAmount(''); }}
                            className={`py-2.5 rounded-lg font-medium transition-all border ${
                              amount === amt
                                ? 'bg-gradient-to-r from-cyan-500/40 to-blue-500/40 border-cyan-400/50 text-white'
                                : 'bg-white/5 border-white/10 text-gray-300 hover:bg-white/10'
                            }`}>
                            {amt} ETH
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Custom amount */}
                    <div>
                      <label className="block text-sm text-gray-400 mb-2">Custom Amount</label>
                      <div className="relative">
                        <input type="number" step="0.0001" min="0" placeholder="Enter amount"
                          value={customAmount}
                          onChange={(e) => { setCustomAmount(e.target.value); setAmount(''); }}
                          className="w-full px-4 py-3 bg-black/40 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:border-cyan-500/50 focus:outline-none transition-colors"
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-cyan-400 font-semibold">ETH</span>
                      </div>
                    </div>

                    {isValidAmount && !hasEnoughBalance && (
                      <div className="flex items-center gap-2 text-red-400 text-sm">
                        <AlertCircle className="w-4 h-4" />
                        <span>Insufficient ETH balance</span>
                      </div>
                    )}

                    {/* Send button */}
                    <motion.button
                      whileHover={{ scale: hasEnoughBalance ? 1.02 : 1 }}
                      whileTap={{ scale: hasEnoughBalance ? 0.98 : 1 }}
                      onClick={handleTip}
                      disabled={!isValidAmount || !hasEnoughBalance || txStatus === 'sending'}
                      className={`w-full py-4 rounded-xl font-semibold text-lg transition-all flex items-center justify-center gap-2 ${
                        isValidAmount && hasEnoughBalance
                          ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-white hover:shadow-[0_0_20px_rgba(0,240,255,0.4)]'
                          : 'bg-gray-700/50 text-gray-400 cursor-not-allowed'
                      }`}
                    >
                      {txStatus === 'sending'
                        ? <><Loader2 className="w-5 h-5 animate-spin" /> Sending...</>
                        : <><Gift className="w-5 h-5" /> Send {selectedAmount || '0'} ETH</>
                      }
                    </motion.button>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Confetti trigger={triggerConfetti} onComplete={() => setTriggerConfetti(false)} />
      {triggerConfetti && (
        <TipParticles
          from={fromPos}
          to={{ x: window.innerWidth / 2, y: window.innerHeight / 3 }}
          amount={selectedAmount}
          onComplete={() => {}}
        />
      )}
      <Toast message={toast.message} isVisible={toast.visible} onClose={() => setToast({ ...toast, visible: false })} />
    </>
  );
}
