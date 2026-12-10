import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BookOpen, Plus, Search, Sparkles, Library, Trash2, Upload, FileText, ShieldCheck, Menu, X, Bookmark, ArrowUpRight, Lightbulb, MessageCircle, Download, Info } from 'lucide-react';
import './style.css';

const DB_NAME = 'openmind-library';
const STORE = 'books';
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function getBooks() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
async function saveBook(book) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readwrite').objectStore(STORE).put(book);
    req.onsuccess = resolve; req.onerror = () => reject(req.error);
  });
}
async function removeBook(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id);
    req.onsuccess = resolve; req.onerror = () => reject(req.error);
  });
}
const clean = s => s.replace(/\s+/g, ' ').trim();
const words = s => (s.toLowerCase().match(/[a-z0-9']{2,}/g) || []).filter(w => !['the','and','that','this','with','from','what','when','where','which','would','could','should','about','into','have','your','does','why','how','are','was','were','for','you','but','not','can','all'].includes(w));
function splitPassages(text) {
  const blocks = text.split(/\n\s*\n/).map(clean).filter(x => x.length > 80);
  const source = blocks.length ? blocks : text.match(/[^.!?]+[.!?]+/g)?.map(clean).filter(x => x.length > 70) || [];
  const out = [];
  source.forEach((block, i) => {
    const sentences = block.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [block];
    let chunk = '';
    sentences.forEach(sentence => {
      if ((chunk + ' ' + sentence).length > 850 && chunk) { out.push({ text: chunk.trim(), section: 'Passage ' + (i + 1) }); chunk = ''; }
      chunk += ' ' + sentence;
    });
    if (chunk.trim()) out.push({ text: chunk.trim(), section: 'Passage ' + (i + 1) });
  });
  return out;
}
function findEvidence(question, books) {
  const terms = [...new Set(words(question))];
  if (!terms.length) return [];
  const results = [];
  books.forEach(book => book.passages.forEach((p, index) => {
    const body = p.text.toLowerCase();
    const hits = terms.filter(term => body.includes(term));
    if (!hits.length) return;
    const density = hits.length / terms.length;
    const repetition = hits.reduce((n, term) => n + (body.split(term).length - 1), 0);
    const score = density * 75 + Math.min(repetition, 8) * 2 + (body.length < 650 ? 4 : 0);
    results.push({ ...p, bookId: book.id, bookTitle: book.title, score, hits, index });
  }));
  return results.sort((a,b) => b.score - a.score).slice(0, 8);
}
function makeAnswer(question, evidence) {
  if (!evidence.length) return 'I could not find a strong matching passage in your current library. Try different keywords, or add another book. I will not invent an answer when the books do not contain supporting text.';
  const top = evidence.slice(0, 4);
  const terms = [...new Set(words(question))];
  const lines = top.map(item => {
    const sentences = item.text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [item.text];
    const best = sentences.map(s => ({s: clean(s), score: terms.filter(t => s.toLowerCase().includes(t)).length})).sort((a,b) => b.score-a.score)[0];
    return best?.s || item.text;
  }).filter(Boolean);
  const unique = [...new Set(lines)].slice(0, 4);
  return 'Here is what your library supports:\n\n' + unique.map((s,i) => (i+1)+'. ' + s).join('\n\n') + '\n\nTaken together, these passages are relevant to your question, but they are excerpts rather than a complete interpretation. Read the cited sections before treating this as a conclusion.';
}
function App() {
  const [books,setBooks] = useState([]);
  const [question,setQuestion] = useState('');
  const [answer,setAnswer] = useState('');
  const [evidence,setEvidence] = useState([]);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [active,setActive] = useState('ask');
  const [mobileMenu,setMobileMenu] = useState(false);
  const [queryMode,setQueryMode] = useState('ask');
  const fileRef = useRef(null);
  useEffect(() => {
    getBooks().then(setBooks).catch(() => setNotice('Your browser storage is unavailable. Try a modern browser.'));
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
  }, []);
  const totalPassages = useMemo(() => books.reduce((n,b)=>n+b.passages.length,0),[books]);
  async function importFiles(files) {
    setNotice('');
    for (const file of Array.from(files || [])) {
      if (!/\.(txt|md)$/i.test(file.name) && !['text/plain','text/markdown'].includes(file.type)) { setNotice('For this first version, upload .txt or .md books. PDF and EPUB support is not included yet.'); continue; }
      const text = await file.text();
      if (text.trim().length < 100) { setNotice(file.name + ' looks too short to index.'); continue; }
      const book = { id: crypto.randomUUID(), title: file.name.replace(/\.(txt|md)$/i,''), fileName: file.name, size: file.size, added: new Date().toISOString(), passages: splitPassages(text) };
      await saveBook(book);
      setBooks(prev => [...prev,book]);
      setNotice('Added “' + book.title + '” with ' + book.passages.length + ' searchable passages.');
    }
  }
  async function deleteBook(book) {
    await removeBook(book.id);
    setBooks(prev=>prev.filter(b=>b.id!==book.id));
    setEvidence([]); setAnswer('');
    setNotice('Removed “'+book.title+'” from this browser.');
  }
  function ask(q=question) {
    if (!q.trim()) return;
    setBusy(true); setQuestion(q);
    const found = findEvidence(q,books);
    setEvidence(found);
    setAnswer(makeAnswer(q,found));
    setActive('ask'); setBusy(false);
  }
  function downloadGuide() {
    const guide = 'OpenMind AI\n\nThis MVP runs entirely in your browser. Add .txt or .md book files, then search them. Your library is stored on this device in this browser. It is not uploaded to a server.\n\nCurrent limits: keyword retrieval and extractive summaries only. No LLM, embeddings, PDF/EPUB parser, cloud sync, or ChatGPT-grade reasoning.';
    const url=URL.createObjectURL(new Blob([guide],{type:'text/plain'})); const a=document.createElement('a'); a.href=url; a.download='OpenMind-Getting-Started.txt'; a.click(); URL.revokeObjectURL(url);
  }
  return <div className="app-shell">
    <aside className={'sidebar '+(mobileMenu?'open':'')}>
      <div className="brand"><div className="brand-mark"><BookOpen size={22}/></div><div><b>OpenMind</b><span>BOOK RESEARCH STUDIO</span></div><button className="close-menu" onClick={()=>setMobileMenu(false)}><X size={19}/></button></div>
      <button className={'nav-item '+(active==='ask'?'selected':'')} onClick={()=>{setActive('ask');setMobileMenu(false)}}><Sparkles size={18}/> Ask your library</button>
      <button className={'nav-item '+(active==='library'?'selected':'')} onClick={()=>{setActive('library');setMobileMenu(false)}}><Library size={18}/> My library <span className="nav-count">{books.length}</span></button>
      <div className="side-bottom"><div className="privacy-card"><ShieldCheck size={17}/><div><b>Your books stay yours</b><p>Files stay on this device. No AI API. No token bill.</p></div></div><button className="nav-item muted" onClick={downloadGuide}><Download size={17}/> Getting started</button><div className="version">EARLY ACCESS · 0.1.0</div></div>
    </aside>
    {mobileMenu && <div className="scrim" onClick={()=>setMobileMenu(false)} />}
    <main className="main">
      <header className="topbar"><button className="menu-button" onClick={()=>setMobileMenu(true)}><Menu size={21}/></button><div className="crumb">Workspace <span>/</span> {active==='ask'?'Ask your library':'My library'}</div><div className="top-status"><span className="status-dot"/> LOCAL MODE</div></header>
      <div className="content">
        {active==='ask' ? <section className="ask-page">
          <div className="hero"><div className="eyebrow"><span/> YOUR BOOKS. CONNECTED IDEAS.</div><h1>Think deeper.<br/><em>Read between</em> the lines.</h1><p className="hero-copy">Ask questions across your books. Find the passages, compare ideas, and follow the evidence.</p></div>
          <div className="ask-panel"><div className="panel-label"><Sparkles size={16}/> ASK YOUR LIBRARY</div><textarea value={question} onChange={e=>setQuestion(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();ask()}}} placeholder="What do my books say about fear, identity, or human behaviour?" rows={3}/><div className="ask-bottom"><span>Searches {books.length} {books.length===1?'book':'books'} · {totalPassages} passages</span><button className="ask-button" onClick={()=>ask()} disabled={!question.trim()||busy}><span>Explore answer</span><ArrowUpRight size={17}/></button></div></div>
          <div className="suggestions"><span>TRY ASKING</span>{['What makes a belief difficult to question?','How do authors describe fear?','Compare different views on happiness.'].map(q=><button key={q} onClick={()=>ask(q)}>{q}<ArrowUpRight size={14}/></button>)}</div>
          {notice && <div className="notice"><Info size={16}/>{notice}</div>}
          {answer && <section className="answer-card"><div className="answer-head"><div className="answer-icon"><Lightbulb size={18}/></div><div><b>Evidence-led response</b><span>{evidence.length} relevant passages found</span></div><span className="grounded">FROM YOUR BOOKS</span></div><div className="answer-body">{answer.split('\n').map((line,i)=>line?<p key={i}>{line}</p>:<div key={i} className="answer-gap"/>)}</div>{evidence.length>0&&<div className="sources"><h3><Bookmark size={15}/> SOURCE PASSAGES</h3>{evidence.slice(0,5).map((item,i)=><article className="source" key={item.bookId+'-'+item.index}><div className="source-meta"><b>{item.bookTitle}</b><span>{item.section}</span></div><p>“{item.text.slice(0,420)}{item.text.length>420?'…':''}”</p><div className="match-tags">{item.hits.slice(0,5).map(t=><span key={t}>{t}</span>)}</div></article>)}</div>}</section>}
          {books.length===0 && <div className="empty-library"><div className="empty-icon"><BookOpen size={22}/></div><div><b>Your library is waiting for its first book.</b><p>Add a plain-text book to start exploring ideas across its passages.</p></div><button onClick={()=>fileRef.current?.click()}><Plus size={16}/> Add a book</button></div>}
          <div className="capability-note"><ShieldCheck size={15}/><span><b>Private by design.</b> Search happens on your device. This first version uses keyword matching and quoted source passages, not a generative AI model.</span></div>
        </section> : <section className="library-page"><div className="page-heading"><div><div className="eyebrow"><span/> YOUR PERSONAL COLLECTION</div><h1>My <em>library.</em></h1><p>Books you add are stored privately in this browser.</p></div><button className="primary-button" onClick={()=>fileRef.current?.click()}><Plus size={17}/> Add books</button></div><div className="library-stats"><div><b>{books.length}</b><span>BOOKS</span></div><div><b>{totalPassages}</b><span>PASSAGES</span></div><div><b>0</b><span>API TOKENS USED</span></div></div>{books.length===0?<div className="library-empty"><BookOpen size={32}/><h2>A bookshelf with room to grow.</h2><p>Upload .txt or .md files to create your searchable library.</p><button className="primary-button" onClick={()=>fileRef.current?.click()}><Upload size={16}/> Choose files</button></div>:<div className="book-list">{books.map(book=><article className="book-row" key={book.id}><div className="book-cover"><BookOpen size={23}/></div><div className="book-info"><b>{book.title}</b><span>{book.passages.length} passages · {(book.size/1024).toFixed(0)} KB · Added {new Date(book.added).toLocaleDateString()}</span></div><button className="icon-button" title="Remove book" onClick={()=>deleteBook(book)}><Trash2 size={17}/></button></article>)}</div>}{notice&&<div className="notice"><Info size={16}/>{notice}</div>}</section>}
      </div>
      <footer className="footer"><span>OPENMIND AI</span><span>NO API KEYS · NO SUBSCRIPTIONS · YOUR DATA STAYS LOCAL</span></footer>
    </main>
    <input ref={fileRef} type="file" accept=".txt,.md,text/plain,text/markdown" multiple hidden onChange={e=>{importFiles(e.target.files);e.target.value='';}}/>
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);