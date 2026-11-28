import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { FeedPost, FeedReactionType, FEED_REACTIONS, FEED_REACTION_ORDER, normalizeReactionType } from '../../types';

interface WhoReactedModalProps {
  post: FeedPost | null;
  onClose: () => void;
}

export const WhoReactedModal: React.FC<WhoReactedModalProps> = ({ post, onClose }) => {
  const [selectedFilter, setSelectedFilter] = useState<'all' | FeedReactionType>('all');

  if (!post || typeof document === 'undefined') return null;

  const reactions = (post.reactions || []).map(r => ({
    ...r,
    reactionType: normalizeReactionType(r.reactionType)
  }));

  const filteredReactions = selectedFilter === 'all'
    ? reactions
    : reactions.filter(r => r.reactionType === selectedFilter);

  return createPortal(
    <div 
      className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-md bg-white dark:bg-[#181A22] text-slate-900 dark:text-stone-100 border border-stone-200 dark:border-white/12 rounded-3xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 max-h-[calc(100dvh-2.5rem)] sm:max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-stone-200 dark:border-white/10 flex items-center justify-between">
          <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <span>Reactions</span>
            <span className="text-xs text-slate-500 dark:text-stone-400 font-normal">({reactions.length})</span>
          </h3>
          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-white/8 dark:hover:bg-white/15 text-slate-500 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Reaction Filter Tabs */}
        <div className="px-3 py-2.5 flex items-center gap-1.5 overflow-x-auto border-b border-stone-200 dark:border-white/10 text-xs no-scrollbar">
          <button
            onClick={() => setSelectedFilter('all')}
            className={`px-3 py-1 rounded-full font-bold transition cursor-pointer shrink-0 ${
              selectedFilter === 'all'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-slate-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All ({reactions.length})
          </button>

          {FEED_REACTION_ORDER.map(type => {
            const count = post.reactionCounts[type] || 0;
            if (count === 0 && !reactions.some(r => r.reactionType === type)) return null;

            const meta = FEED_REACTIONS[type];
            return (
              <button
                key={type}
                onClick={() => setSelectedFilter(type)}
                className={`px-2.5 py-1 rounded-full font-semibold transition cursor-pointer flex items-center gap-1 shrink-0 ${
                  selectedFilter === type
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{meta.emoji}</span>
                <span>{count}</span>
              </button>
            );
          })}
        </div>

        {/* User Reaction List */}
        <div className="p-3 max-h-80 overflow-y-auto space-y-1.5">
          {filteredReactions.length > 0 ? (
            filteredReactions.map(rx => {
              const meta = FEED_REACTIONS[rx.reactionType] || FEED_REACTIONS.like;
              return (
                <div key={rx.id} className="p-2 rounded-2xl hover:bg-stone-100 dark:hover:bg-white/6 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      <div className="w-10 h-10 rounded-full overflow-hidden border border-stone-200 dark:border-white/15">
                        <img src={rx.userAvatar || '/icons/church-logo.png'} alt={rx.userName} className="w-full h-full object-cover" />
                      </div>
                      <span className="absolute -bottom-1 -right-1 text-sm bg-white dark:bg-[#181A22] rounded-full p-0.5 shadow-xs">
                        {meta.emoji}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                        {rx.userName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-stone-400">
                        Reacted with {meta.label}
                      </div>
                    </div>
                  </div>

                  <span className="text-[10px] text-slate-400 dark:text-stone-500 shrink-0">
                    {new Date(rx.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-stone-400">
              No reactions in this category.
            </div>
          )}
        </div>

      </div>
    </div>,
    document.body
  );
};
