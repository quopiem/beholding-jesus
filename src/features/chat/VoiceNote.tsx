import { useEffect, useRef, useState } from 'react';
import { Mic, Send, Square, X } from 'lucide-react';
import { HeaderDialog } from '../../components/HeaderDialog';

export function VoiceNote({ onSend, onClose }: { onSend: (data: string) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [audio, setAudio] = useState('');
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mounted = useRef(false);
  const cleanup = useRef(() => {});

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cleanup.current();
    };
  }, []);

  const start = async () => {
    setError('');
    setBusy(true);
    let stream: MediaStream | undefined;
    try {
      if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
        setError('This browser cannot record audio. Try another browser with microphone support.');
        return;
      }
      stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const mimeType = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      const media = new MediaRecorder(stream, { ...(mimeType ? {mimeType} : {}), audioBitsPerSecond: 32000 });
      recorder.current = media;
      const parts: Blob[] = [];
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const started = performance.now();
      let frame = 0;
      const draw = () => {
        const ctx = canvas.current?.getContext('2d');
        if (ctx) {
          analyser.getByteTimeDomainData(samples);
          ctx.clearRect(0,0,300,64);
          ctx.strokeStyle = '#b7863c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          samples.forEach((s,i) => ctx.lineTo(300*i/samples.length,32+(s-128)*.65));
          ctx.stroke();
        }
        setSeconds(Math.floor((performance.now()-started)/1000));
        frame = requestAnimationFrame(draw);
      };
      const timer = window.setTimeout(() => { if (media.state === 'recording') media.stop(); }, 60000);
      cleanup.current = () => {
        window.clearTimeout(timer);
        cancelAnimationFrame(frame);
        if (media.state === 'recording') media.stop();
        stream?.getTracks().forEach(track => track.stop());
        if (context.state !== 'closed') void context.close();
      };
      media.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      media.onstop = () => {
        cleanup.current();
        if (!mounted.current) return;
        setRecording(false);
        const clip = new Blob(parts, {type:media.mimeType.split(';')[0]});
        if (!clip.size || clip.size > 700000) {
          setError('Could not save this recording. Try a shorter voice note.');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => { if (mounted.current) setAudio(String(reader.result)); };
        reader.onerror = () => setError('Could not read this recording.');
        reader.readAsDataURL(clip);
      };
      media.start();
      setRecording(true);
      draw();
    } catch {
      cleanup.current();
      stream?.getTracks().forEach(track => track.stop());
      if (mounted.current) setError('Could not start recording. Check microphone access and try again.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <HeaderDialog centered label="Voice note" onClose={onClose}>
      <div className="community-shell rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between"><h2 className="community-brand">Voice note</h2>
          <button aria-label="Cancel voice note" onClick={onClose}><X size={20}/></button></div>
        {error && <p role="alert" className="text-sm">{error}</p>}
        {recording ? <>
          <canvas width="300" height="64" className="w-full"/>
          <button className="community-tool w-full" onClick={() => recorder.current?.stop()}><Square size={16}/> Stop · {seconds}s</button>
        </> : audio ? <>
          <audio controls src={audio} className="w-full"/>
          <div className="flex justify-between">
            <button className="community-tool" onClick={() => setAudio('')}>Discard</button>
            <button className="community-tool" onClick={() => onSend(audio)}><Send size={16}/> Send voice note</button>
          </div>
        </> : <>
          <p className="text-sm">Record up to one minute. Listen before sending.</p>
          <button className="community-tool w-full" disabled={busy} onClick={start}><Mic size={16}/> {busy ? 'Waiting for microphone…' : 'Start recording'}</button>
        </>}
      </div>
    </HeaderDialog>
  );
}
