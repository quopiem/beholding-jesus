import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface ReadingMessage {
  id: string;
  createdAt?: string;
  isMe: boolean;
}

export function useChatReading(
  room: string, active: boolean, mobileOpen: boolean, messages: ReadingMessage[], lastRead: number,
  onRead: (room: string, timestamp: number) => void
) {
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const last = messages[messages.length-1];
  const opened = useRef('');
  const [unreadStart, setUnreadStart] = useState('');
  const [newCount, setNewCount] = useState(0);
  const [away, setAway] = useState(false);
  const [desktop, setDesktop] = useState(() => window.innerWidth >= 768);
  const [visible, setVisible] = useState(!document.hidden);
  const atEnd = () => {
    const el = scroller.current;
    return !!el && el.scrollHeight - el.clientHeight - el.scrollTop <= 44;
  };
  useEffect(() => {
    const resize = () => setDesktop(window.innerWidth >= 768);
    const visibility = () => setVisible(!document.hidden);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  const open = active && visible && (mobileOpen || desktop);
  const mark = () => {
    if (!open || !last || !scroller.current?.clientHeight) return;
    const time = Date.parse(last.createdAt || '') || Date.now();
    if (time > lastRead || !last.createdAt) onRead(room, time);
  };
  const jump = () => {
    const el = scroller.current;
    if (!el || !open) return;
    el.scrollTop = el.scrollHeight;
    following.current = true;
    setAway(false);
    setNewCount(0);
    mark();
  };
  const onScroll = () => {
    if (!open) return;
    following.current = atEnd();
    setAway(!following.current);
    if (following.current) {
      setNewCount(0);
      mark();
    }
  };

  const cursor = useRef('');
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!open || !el || !el.clientHeight) {
      opened.current = '';
      return;
    }
    if (!last) {
      opened.current = '';
      setNewCount(0);
      setAway(false);
      setUnreadStart('');
      following.current = true;
      return;
    }
    if (opened.current !== room) {
      opened.current = room;
      cursor.current = last.id;
      setNewCount(0);
      const first = messages.find(m => !m.isMe && Date.parse(m.createdAt || '') > lastRead);
      setUnreadStart(first?.id || '');
      const node = first && document.getElementById('msg-' + first.id);
      if (node && el.contains(node) && first !== messages[0]) {
        el.scrollTop += node.getBoundingClientRect().top - el.getBoundingClientRect().top - 52;
        onScroll();
      } else if (first) {
        el.scrollTop = 0;
        onScroll();
      } else jump();
      return;
    }
    if (cursor.current === last.id) return;
    const prev = messages.findIndex(m => m.id === cursor.current);
    cursor.current = last.id;
    if (following.current || last.isMe) jump();
    else if (prev !== -1) setNewCount(n => n + messages.slice(prev + 1).filter(m => !m.isMe).length);
  }, [room, open, last?.id]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !open || !window.ResizeObserver) return;
    const observer = new ResizeObserver(() => {
      if (following.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [room, open]);

  return { scroller, onScroll, away, newCount, jump, unreadStart, desktop, open };
}
