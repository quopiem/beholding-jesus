import React, { useState, useRef, useEffect } from 'react';
import { Heart } from 'lucide-react';
import { FEED_REACTION_ORDER, FEED_REACTIONS, FeedReactionType } from '../../types';

interface ReactionPickerButtonProps {
  activeReaction?: FeedReactionType | null;
  onReact: (reactionType: FeedReactionType) => void;
  compact?: boolean;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export const ReactionPickerButton: React.FC<ReactionPickerButtonProps> = ({
  activeReaction,
  onReact,
  compact = false,
  align = 'left',
  className = ''
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hoveredType, setHoveredType] = useState<FeedReactionType | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const clearAllTimers = () => {
    if (openTimerRef.current) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  // Close picker when clicking/tapping outside on mobile or desktop
  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: PointerEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isOpen]);

  // Desktop hover handlers (skipped for touch devices via pointerType check)
  const handleMouseEnter = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches) return;
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    openTimerRef.current = window.setTimeout(() => {
      setIsOpen(true);
    }, 180);
  };

  const handleMouseLeave = () => {
    if (openTimerRef.current) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      setHoveredType(null);
    }, 240);
  };

  // Mobile long-press handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    longPressTriggeredRef.current = false;
    const t = e.touches[0];
    touchStartPosRef.current = t ? { x: t.clientX, y: t.clientY } : null;

    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
    }

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setIsOpen(true);
      try {
        if (navigator.vibrate) navigator.vibrate(15);
      } catch {}
    }, 420);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartPosRef.current || !e.touches[0]) return;
    const dx = Math.abs(e.touches[0].clientX - touchStartPosRef.current.x);
    const dy = Math.abs(e.touches[0].clientY - touchStartPosRef.current.y);
    // Cancel long-press if user is scrolling/dragging
    if (dx > 8 || dy > 8) {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    // Prevent accidental Like tap if long-press just opened the picker
    if (longPressTriggeredRef.current) {
      e.preventDefault();
    }
  };

  const handleButtonClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    // Click applies default Like or toggles active reaction off
    onReact(activeReaction || 'like');
    setIsOpen(false);
  };

  const handleSelectReaction = (e: React.MouseEvent, type: FeedReactionType) => {
    e.stopPropagation();
    onReact(type);
    setIsOpen(false);
    setHoveredType(null);
  };

  const activeMeta = activeReaction ? FEED_REACTIONS[activeReaction] : null;

  const trayPositionClass =
    align === 'right'
      ? 'right-0'
      : align === 'center'
      ? 'left-1/2 -translate-x-1/2'
      : 'left-0';

  return (
    <div
      ref={containerRef}
      className={`relative select-none ${compact ? 'inline-block' : 'w-full'} ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Floating Reaction Picker Tray (pb-2 bridges hover gap so mouse never drops out) */}
      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute ${trayPositionClass} bottom-full pb-2 z-50 w-max max-w-[calc(100vw-24px)]`}
        >
          <div
            className="p-1.5 sm:p-2 rounded-full bg-white dark:bg-[#1C1E26] border border-stone-200 dark:border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.2)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.85)] flex items-center gap-0.5 sm:gap-1 max-sm:overflow-x-auto no-scrollbar animate-in fade-in zoom-in-95 slide-in-from-bottom-2 duration-150"
            role="menu"
            aria-label="Choose a reaction"
          >
          {FEED_REACTION_ORDER.map((type) => {
            const meta = FEED_REACTIONS[type];
            const isSelected = activeReaction === type;
            return (
              <button
                key={type}
                type="button"
                onMouseEnter={() => setHoveredType(type)}
                onMouseLeave={() => setHoveredType(null)}
                onClick={(e) => handleSelectReaction(e, type)}
                onContextMenu={(e) => e.preventDefault()}
                style={{ WebkitTouchCallout: 'none' }}
                className={`relative flex items-center justify-center w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 sm:w-10 sm:h-10 rounded-full transition-all duration-150 cursor-pointer shrink-0 active:scale-90 touch-manipulation ${
                  isSelected
                    ? 'bg-[#2563EB]/15 dark:bg-[#2563EB]/25 ring-2 ring-[#3B82F6] scale-110'
                    : 'hover:bg-stone-100 dark:hover:bg-white/10 hover:scale-125 hover:-translate-y-1'
                }`}
                title={meta.label}
                aria-label={`React with ${meta.label}`}
              >
                <span className="text-lg min-[380px]:text-xl sm:text-2xl leading-none">{meta.emoji}</span>
                {hoveredType === type && (
                  <span className="hidden sm:block absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-slate-900 dark:bg-black/90 text-white text-[10px] font-bold whitespace-nowrap pointer-events-none border border-white/10 shadow-md">
                    {meta.label}
                  </span>
                )}
              </button>
            );
          })}
          </div>
        </div>
      )}

      {/* Trigger Button */}
      {compact ? (
        <button
          type="button"
          onClick={handleButtonClick}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onContextMenu={(e) => e.preventDefault()}
          style={{ WebkitTouchCallout: 'none' }}
          className={`text-[11px] font-semibold hover:underline cursor-pointer inline-flex items-center gap-1 transition touch-manipulation py-0.5 px-1 rounded ${
            activeMeta ? `${activeMeta.color} font-bold` : 'text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-200'
          }`}
          title="Click to Like, hover or long-press for more reactions"
        >
          {activeMeta ? (
            <>
              <span className="text-xs leading-none">{activeMeta.emoji}</span>
              <span>{activeMeta.label}</span>
            </>
          ) : (
            <span>Like</span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleButtonClick}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onContextMenu={(e) => e.preventDefault()}
          style={{ WebkitTouchCallout: 'none' }}
          className={`w-full min-h-[38px] py-2 px-0.5 sm:px-2 rounded-xl text-[10.5px] sm:text-[13px] font-semibold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer active:scale-95 touch-manipulation ${
            activeMeta
              ? `${activeMeta.color} bg-[#2563EB]/10 dark:bg-[#2563EB]/15 border border-[#3B82F6]/30 font-bold shadow-2xs`
              : 'text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/8 hover:text-slate-950 dark:hover:text-white border border-transparent'
          }`}
          title="Click to Like, hover or hold for reactions"
          aria-pressed={Boolean(activeMeta)}
        >
          {activeMeta ? (
            <>
              <span className="text-sm sm:text-base leading-none shrink-0">{activeMeta.emoji}</span>
              <span className="truncate">{activeMeta.label}</span>
            </>
          ) : (
            <>
              <Heart className="w-4 h-4 shrink-0 stroke-[2]" />
              <span className="hidden min-[380px]:inline">Like</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
