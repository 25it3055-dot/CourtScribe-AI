import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Pause, Play, FileText, Download, FolderOpen, AlertTriangle, Headphones, Plus, Radio, Sparkles, Scale } from 'lucide-react';

const API = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
const WS_API = API.replace(/^http/, 'ws');
type Session = { id: number; case_number: string; language: string; transcript: string; has_audio?: boolean; created_at: string };
type Analysis = {
  case_summary: string;
  petitioner_arguments: string[];
  respondent_arguments: string[];
  cited_sections: string[];
  judge_observations: string[];
  draft_order: string;
};

export default function App() {
  const [sessions, setSessions] = useState<Session[]>([]), [active, setActive] = useState<Session | null>(null);
  const [caseNo, setCaseNo] = useState(''), [language, setLanguage] = useState('auto'), [transcript, setTranscript] = useState('');
  const [recording, setRecording] = useState(false), [paused, setPaused] = useState(false), [status, setStatus] = useState('Ready');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null), [analyzing, setAnalyzing] = useState(false);
  const [audioSrc, setAudioSrc] = useState<string | undefined>(undefined);
  const media = useRef<MediaRecorder | null>(null), socket = useRef<WebSocket | null>(null), stream = useRef<MediaStream | null>(null), audioRef = useRef<HTMLAudioElement | null>(null);

  async function load() {
    try {
      const r = await fetch(`${API}/api/sessions`);
      setSessions(await r.json());
    } catch {
      setStatus('Backend unavailable — check API URL or start FastAPI');
    }
  }

  useEffect(() => {
    load();
    return () => {
      stream.current?.getTracks().forEach(t => t.stop());
      socket.current?.close();
    };
  }, []);

  async function createSession() {
    const finalCaseNo = caseNo.trim() || `CRL.A. ${Math.floor(100 + Math.random() * 900)}/2026`;
    const r = await fetch(`${API}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ case_number: finalCaseNo, language })
    });
    if (!r.ok) return alert('Backend reach nahi ho pa raha — API URL ya server check karein');
    const s = await r.json();
    setActive(s);
    setTranscript(s.transcript || '');
    setAnalysis(null);
    setAudioSrc(undefined);
    setCaseNo('');
    await load();
    return s;
  }

  async function start() {
    try {
      let s = active;
      if (!s) s = await createSession();
      if (!s) return;
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = mic;
      const ws = new WebSocket(`${WS_API}/ws/sessions/${s.id}`);
      socket.current = ws;
      ws.onopen = () => {
        const mr = new MediaRecorder(mic);
        media.current = mr;
        mr.ondataavailable = e => {
          if (e.data.size && ws.readyState === WebSocket.OPEN) e.data.arrayBuffer().then(b => ws.send(b));
        };
        mr.start(1200);
        setRecording(true);
        setPaused(false);
        setStatus('Recording — audio is being captured');
      };
      ws.onmessage = e => {
        const d = JSON.parse(e.data);
        if (d.type === 'transcript') {
          setTranscript(t => t + (t ? ' ' : '') + d.text.trim());
          setStatus(`Transcribed · ${d.language || language}`);
        }
        if (d.type === 'warning') {
          setWarnings(w => [d.message, ...w].slice(0, 4));
          setStatus('Please review transcription warning');
        }
      };
      ws.onerror = () => setStatus('Connection issue — check backend');
      ws.onclose = () => {};
    } catch (e) {
      setStatus('Microphone unavailable or permission denied');
      console.error(e);
    }
  }

  function pause() {
    if (media.current?.state === 'recording') {
      media.current.pause();
      setPaused(true);
      setStatus('Recording paused');
    }
  }

  function resume() {
    if (media.current?.state === 'paused') {
      media.current.resume();
      setPaused(false);
      setStatus('Recording resumed');
    }
  }

  async function stop() {
    media.current?.stop();
    stream.current?.getTracks().forEach(t => t.stop());
    socket.current?.send(JSON.stringify({ action: 'stop' }));
    socket.current?.close();
    setRecording(false);
    setPaused(false);
    setStatus('Recording stopped — review and save transcript');
    if (active) {
      setAudioSrc(`${API}/api/sessions/${active.id}/audio?t=${Date.now()}`);
      await save();
    }
  }

  async function save() {
    if (!active) return;
    await fetch(`${API}/api/sessions/${active.id}/transcript`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript })
    });
    setStatus('Transcript saved');
    load();
  }

  async function generateBrief() {
    if (!active) return;
    if (!transcript.trim()) return alert('Please record or type some transcript text first.');
    setAnalyzing(true);
    setStatus('Generating AI legal brief & draft order sheet...');
    try {
      await save();
      const res = await fetch(`${API}/api/sessions/${active.id}/analyze`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Analysis failed');
      setAnalysis(data.analysis);
      setStatus('Legal brief & draft order generated');
    } catch (err: any) {
      setStatus(err.message || 'Could not generate brief');
    } finally {
      setAnalyzing(false);
    }
  }

  async function openSession(s: Session) {
    if (recording) await stop();
    setActive(s);
    setTranscript(s.transcript || '');
    setAnalysis(null);
    setAudioSrc(s.has_audio ? `${API}/api/sessions/${s.id}/audio?t=${Date.now()}` : undefined);
    setStatus(`Opened case ${s.case_number}`);
  }

  function exportFile(kind: 'pdf' | 'docx') {
    if (!active) return;
    window.open(`${API}/api/sessions/${active.id}/export/${kind}`, '_blank');
  }

  function replay(seconds: number) {
    if (audioRef.current) {
      audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - seconds);
      audioRef.current.play();
    }
  }

  return (
    <div className="min-h-screen">
      <header className="bg-[#17294d] text-white px-7 py-5 flex justify-between items-center">
        <div>
          <div className="text-xl font-bold tracking-tight">⚖ CourtScribe AI</div>
          <div className="text-xs text-blue-100 mt-1">Voice-assisted courtroom transcription & order drafting workspace</div>
        </div>
        <div className="text-xs text-blue-100 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400"></span> Connected workspace
        </div>
      </header>
      <main className="max-w-7xl mx-auto p-5 md:p-7">
        <div className="flex flex-wrap justify-between items-end gap-3 mb-5">
          <div>
            <h1 className="text-2xl font-bold">Court session workspace</h1>
            <p className="muted text-sm mt-1">Capture original audio, review every word, generate legal briefs, and export official orders.</p>
          </div>
          <div className="text-xs muted">Prototype · Human verification required</div>
        </div>
        <div className="grid lg:grid-cols-[300px_1fr] gap-5">
          <aside className="panel p-4 h-fit">
            <h2 className="font-semibold flex gap-2 items-center mb-4"><FolderOpen size={18} /> Sessions</h2>
            <div className="space-y-2 mb-4">
              {sessions.map(s => (
                <button key={s.id} onClick={() => openSession(s)} className={`w-full text-left p-3 rounded-xl border ${active?.id === s.id ? 'border-blue-400 bg-blue-50' : 'border-slate-100 hover:bg-slate-50'}`}>
                  <div className="font-semibold text-sm">{s.case_number}</div>
                  <div className="text-xs muted mt-1">Session #{s.id} · {s.language}</div>
                </button>
              ))}
              {!sessions.length && <p className="text-xs muted">No saved sessions yet.</p>}
            </div>
            <div className="border-t pt-4">
              <h3 className="font-semibold text-sm mb-3">New session</h3>
              <label className="text-xs muted">Case number</label>
              <input className="field mt-1 mb-3" value={caseNo} onChange={e => setCaseNo(e.target.value)} placeholder="e.g. CRL.A. 123/2026" />
              <label className="text-xs muted">Language</label>
              <select className="field mt-1" value={language} onChange={e => setLanguage(e.target.value)}>
                <option value="auto">Auto detect</option>
                <option value="hi">Hindi</option>
                <option value="en">English</option>
              </select>
              <button onClick={createSession} className="btn primary w-full mt-3 flex items-center justify-center gap-2"><Plus size={16} /> Create session</button>
            </div>
          </aside>

          <section className="space-y-5">
            <div className="panel p-5">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <div className="text-xs uppercase tracking-wider muted">Current case</div>
                  <div className="text-lg font-bold mt-1">{active?.case_number || 'No session selected'}</div>
                  <div className="text-xs muted mt-1">{active ? `Session #${active.id} · ${active.language}` : 'Create a session to begin recording'}</div>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className={`w-2.5 h-2.5 rounded-full ${recording ? 'bg-red-500 animate-pulse' : 'bg-slate-300'}`}></span>
                  {recording ? (paused ? 'Paused' : 'Recording') : 'Standby'}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-5">
                <button disabled={recording} onClick={start} className="btn primary flex items-center gap-2 disabled:opacity-40"><Mic size={17} /> Start recording</button>
                <button disabled={!recording || paused} onClick={pause} className="btn border flex items-center gap-2 disabled:opacity-40"><Pause size={16} /> Pause</button>
                <button disabled={!recording || !paused} onClick={resume} className="btn border flex items-center gap-2 disabled:opacity-40"><Play size={16} /> Resume</button>
                <button disabled={!recording} onClick={stop} className="btn bg-red-50 text-red-700 flex items-center gap-2 disabled:opacity-40"><Square size={15} /> Stop</button>
              </div>
              <p className="text-sm muted mt-3 flex items-center gap-2"><Radio size={15} />{status}</p>
            </div>

            <div className="panel p-5">
              <div className="flex flex-wrap justify-between gap-2 items-center mb-3">
                <h2 className="font-semibold flex items-center gap-2"><FileText size={18} /> Live transcript editor</h2>
                <span className="text-xs muted">Editable · Original wording should be retained</span>
              </div>
              <textarea className="field min-h-[260px] leading-7 text-sm" value={transcript} onChange={e => setTranscript(e.target.value)} placeholder="Transcript will appear here as speech is processed. You can also type or paste courtroom proceedings manually..." />
              <div className="flex flex-wrap justify-between gap-3 mt-3">
                <div className="text-xs muted">Review names, legal citations, punctuation and uncertain words against the original audio.</div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={generateBrief} disabled={!active || analyzing} className="btn border border-blue-300 bg-blue-50 text-blue-800 flex items-center gap-2 disabled:opacity-40">
                    <Sparkles size={15} /> {analyzing ? 'Analyzing...' : 'Generate Legal Brief & Order'}
                  </button>
                  <button onClick={save} disabled={!active} className="btn primary disabled:opacity-40">Save transcript</button>
                </div>
              </div>
            </div>

            {analysis && (
              <div className="panel p-5 border-blue-200 bg-blue-50/30 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-base flex items-center gap-2 text-[#17294d]"><Scale size={18} /> AI Legal Brief & Draft Order Sheet</h2>
                  <span className="text-xs bg-blue-100 text-blue-800 px-2.5 py-1 rounded-full font-medium">Included in DOCX / PDF Export</span>
                </div>

                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider muted">Case Summary</div>
                  <p className="text-sm mt-1 leading-relaxed">{analysis.case_summary}</p>
                </div>

                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider muted mb-1.5">Cited Acts & Sections</div>
                  <div className="flex flex-wrap gap-2">
                    {analysis.cited_sections.map((sec, i) => (
                      <span key={i} className="px-2.5 py-1 text-xs font-medium bg-white border border-blue-200 text-[#17294d] rounded-lg">{sec}</span>
                    ))}
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200">
                    <div className="text-xs font-bold uppercase text-emerald-700 mb-1.5">Petitioner Submissions</div>
                    <ul className="list-disc pl-4 text-xs space-y-1 text-slate-700">
                      {analysis.petitioner_arguments.map((a, i) => <li key={i}>{a}</li>)}
                    </ul>
                  </div>
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200">
                    <div className="text-xs font-bold uppercase text-amber-700 mb-1.5">Respondent Submissions</div>
                    <ul className="list-disc pl-4 text-xs space-y-1 text-slate-700">
                      {analysis.respondent_arguments.map((a, i) => <li key={i}>{a}</li>)}
                    </ul>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider muted mb-1">Draft Court Order Sheet</div>
                  <textarea className="field text-xs font-mono leading-6 bg-white" rows={5} value={analysis.draft_order} onChange={e => setAnalysis({ ...analysis, draft_order: e.target.value })} />
                </div>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-5">
              <div className="panel p-4">
                <h3 className="font-semibold flex gap-2 items-center"><Headphones size={17} /> Audio review</h3>
                <p className="text-xs muted mt-2">Replay controls are active once recording stops. Original audio is retained on the backend.</p>
                <div className="flex gap-2 mt-3">
                  {[5, 10, 30].map(n => <button key={n} onClick={() => replay(n)} className="border rounded-lg px-3 py-2 text-xs">−{n}s</button>)}
                </div>
                <audio ref={audioRef} src={audioSrc} controls className="w-full mt-3" />
              </div>

              <div className="panel p-4">
                <h3 className="font-semibold flex gap-2 items-center"><AlertTriangle size={17} /> Review required</h3>
                {warnings.length ? (
                  <ul className="text-xs text-amber-800 mt-3 list-disc pl-4 space-y-1">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
                ) : (
                  <p className="text-xs muted mt-3">No backend warnings. This does not mean the transcript is error-free; verify all text manually.</p>
                )}
                <div className="flex gap-2 mt-4">
                  <button onClick={() => exportFile('docx')} disabled={!active} className="btn border text-xs flex items-center gap-2 disabled:opacity-40"><Download size={14} /> Word</button>
                  <button onClick={() => exportFile('pdf')} disabled={!active} className="btn border text-xs flex items-center gap-2 disabled:opacity-40"><Download size={14} /> PDF</button>
                </div>
              </div>
            </div>
          </section>
        </div>
        <p className="text-xs muted mt-6 text-center">CourtScribe AI is an assistive draft tool. Only an authorized human may approve an official transcript.</p>
      </main>
    </div>
  );
}