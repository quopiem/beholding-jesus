import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

// Ephemeral presence. Never put message text or drafts in a broadcast.
export function useRoomSignals(room:string, user:string, peer:string | undefined, open:boolean, readId:string) {
  const [enabled,setEnabled] = useState(() => localStorage.getItem('bjc_signals_'+user)==='true');
  const [typing,setTyping] = useState(false);
  const [seen,setSeen] = useState('');
  const channel = useRef<RealtimeChannel | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const lastTyped = useRef(0);
  const active = useRef({room,open,readId,enabled,peer});
  active.current = {room,open,readId,enabled,peer};
  const announce = (type:'typing'|'seen') => {
    const state = active.current;
    if (!state.enabled || !state.open || state.room !== room || !channel.current) return;
    if (type === 'seen' && (!state.peer || !state.readId)) return;
    void channel.current.send({
      type:'broadcast',event:'room_signal',
      payload:{type,user,id:type==='seen' ? state.readId : undefined}
    });
  };
  useEffect(() => {
    setSeen('');
    setTyping(false);
    return () => window.clearTimeout(timer.current);
  },[room,enabled]);
  useEffect(() => { if (open && enabled && readId) announce('seen'); }, [open,enabled,readId,room]);
  const receive = ({payload}: {payload?: {type:string; user:string; id?:string}}) => {
    const state = active.current;
    if (!payload || !state.open || state.room!==room || payload.user===user || !state.enabled ||
        (state.peer && payload.user!==state.peer)) return;
    if (payload.type==='typing') {
      setTyping(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(()=>setTyping(false),3000);
    } else if (state.peer && payload.type==='seen' && typeof payload.id==='string') {
      setSeen(payload.id);
    }
  };
  const sendTyping = () => {
    if (Date.now()-lastTyped.current < 1200) return;
    lastTyped.current = Date.now();
    announce('typing');
  };
  const toggle = (value:boolean) => {
    localStorage.setItem('bjc_signals_'+user, String(value));
    setEnabled(value);
  };
  return {channel,typing,seen,sendTyping,receive,toggle,enabled,connected:()=>announce('seen')};
}
