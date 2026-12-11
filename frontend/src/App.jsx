import { useEffect, useRef, useState } from 'react';
import {
  BrainCircuit,
  FileText,
  FolderOpen,
  LogOut,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, clearAuth, getStoredUser, getToken, setAuth } from './api';

export default function App() {
  const [user, setUser] = useState(getStoredUser());
  const [isRegister, setIsRegister] = useState(false);
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [documents, setDocuments] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [docChunks, setDocChunks] = useState([]);
  const [highlightedPage, setHighlightedPage] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState('General');
  const [uploading, setUploading] = useState(false);

  const [scope, setScope] = useState('all');
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (getToken() && user) {
      loadDocuments();
      loadChatHistory();
    }
  }, [user]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, asking]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
      const data = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(authForm),
      });
      setAuth(data.token, data.user);
      setUser(data.user);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    clearAuth();
    setUser(null);
    setDocuments([]);
    setSelectedDoc(null);
    setDocChunks([]);
    setMessages([]);
  }

  async function loadDocuments() {
    try {
      const data = await apiRequest('/api/documents');
      setDocuments(data.documents || []);
    } catch (err) {
      console.error(err);
    }
  }

  async function loadChatHistory() {
    try {
      const data = await apiRequest('/api/chat/history');
      setMessages(data.messages || []);
    } catch (err) {
      console.error(err);
    }
  }

  async function openDocument(doc, targetPage = null) {
    setSelectedDoc(doc);
    setHighlightedPage(targetPage);
    try {
      const data = await apiRequest('/api/documents/' + doc.id + '/content');
      setDocChunks(data.chunks || []);
      if (targetPage) {
        setTimeout(() => {
          const el = document.getElementById('page-' + targetPage);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 150);
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('category', category);
      const data = await apiRequest('/api/documents/upload', {
        method: 'POST',
        body: formData,
      });
      await loadDocuments();
      if (data.document) {
        openDocument(data.document);
      }
    } catch (err) {
      alert('Upload failed: ' + err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleDeleteDoc(e, docId) {
    e.stopPropagation();
    if (!confirm('Delete this document and its vector embeddings?')) return;
    try {
      await apiRequest('/api/documents/' + docId, { method: 'DELETE' });
      if (selectedDoc?.id === docId) {
        setSelectedDoc(null);
        setDocChunks([]);
      }
      loadDocuments();
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleAskQuestion(customPrompt) {
    const q = (customPrompt || question).trim();
    if (!q || asking) return;
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setAsking(true);

    try {
      const payload = {
        question: q,
        documentId: scope === 'selected' && selectedDoc ? selectedDoc.id : null,
      };
      const data = await apiRequest('/api/chat/ask', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: data.answer, citations: data.citations || [] },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Error: ' + err.message, citations: [] },
      ]);
    } finally {
      setAsking(false);
    }
  }

  function handleCitationClick(cit) {
    const targetDoc = documents.find((d) => d.id === cit.documentId);
    if (targetDoc) {
      openDocument(targetDoc, cit.page);
    }
  }
  if (!user) {
    return (
      <div className="auth-wrapper">
        <div className="auth-card">
          <div className="auth-brand">
            <BrainCircuit size={28} color="#6366f1" />
            <span>DocuMind AI</span>
          </div>
          <p className="auth-tagline">Your Documents. Organized. Searchable. Intelligent.</p>
          {authError && <div className="error-banner">{authError}</div>}
          <form onSubmit={handleAuthSubmit}>
            {isRegister && (
              <div className="form-group">
                <label>Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="Krishna Kumar Patel"
                  value={authForm.name}
                  onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                />
              </div>
            )}
            <div className="form-group">
              <label>Email Address</label>
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              />
            </div>
            <button type="submit" className="btn-primary" disabled={authLoading}>
              {authLoading ? 'Please wait...' : isRegister ? 'Create Workspace Account' : 'Sign In to Workspace'}
            </button>
          </form>
          <p style={{ marginTop: 18, fontSize: '0.84rem', color: '#9ca3af', textAlign: 'center' }}>
            {isRegister ? 'Already have an account? ' : 'New to DocuMind AI? '}
            <button
              type="button"
              onClick={() => setIsRegister(!isRegister)}
              style={{ background: 'none', border: 'none', color: '#818cf8', cursor: 'pointer', fontWeight: 600 }}
            >
              {isRegister ? 'Sign In' : 'Create Account'}
            </button>
          </p>
        </div>
      </div>
    );
  }

  const filteredDocs = documents.filter((d) =>
    d.title.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const totalPages = documents.reduce((acc, d) => acc + (d.page_count || 0), 0);
  const totalChunks = documents.reduce((acc, d) => acc + (d.chunk_count || 0), 0);

  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="brand-header">
          <BrainCircuit size={26} color="#6366f1" />
          <div>
            <h1>DocuMind AI</h1>
            <span>Enterprise RAG Workspace</span>
          </div>
        </div>

        <div className="upload-box">
          <div style={{ marginBottom: 8 }}>
            <select
              className="select-input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              style={{ fontSize: '0.8rem', padding: '7px 10px' }}
            >
              <option value="General">Category: General</option>
              <option value="Invoice">Category: Invoice / GST</option>
              <option value="Contract">Category: Contract / Legal</option>
              <option value="SOP">Category: Manufacturing SOP</option>
              <option value="Report">Category: Business Report</option>
            </select>
          </div>
          <label className="btn-primary" style={{ fontSize: '0.84rem', padding: '9px 12px' }}>
            <Upload size={16} />
            {uploading ? 'Indexing PDF...' : 'Upload PDF Document'}
            <input type="file" accept="application/pdf" hidden disabled={uploading} onChange={handleFileUpload} />
          </label>
        </div>

        <div style={{ position: 'relative', marginBottom: 10 }}>
          <Search size={14} color="#9ca3af" style={{ position: 'absolute', left: 10, top: 11 }} />
          <input
            type="text"
            placeholder="Filter documents..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="select-input"
            style={{ fontSize: '0.82rem', padding: '8px 10px 8px 30px' }}
          />
        </div>

        <div className="section-label">My Documents ({filteredDocs.length})</div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {filteredDocs.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: '#6b7280', padding: '8px 6px' }}>
              No PDFs uploaded yet. Upload a PDF above to index it into pgvector.
            </p>
          ) : (
            filteredDocs.map((doc) => (
              <div
                key={doc.id}
                className={'doc-item ' + (selectedDoc?.id === doc.id ? 'active' : '')}
                onClick={() => openDocument(doc)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                  <FileText size={16} color="#818cf8" style={{ flexShrink: 0 }} />
                  <div style={{ overflow: 'hidden' }}>
                    <div className="doc-title">{doc.title}</div>
                    <div className="doc-meta">
                      {doc.category} • {doc.page_count}p • {doc.file_size_kb} KB
                    </div>
                  </div>
                </div>
                <button type="button" className="icon-btn" title="Delete document" onClick={(e) => handleDeleteDoc(e, doc.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="sidebar-footer">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>{user.name}</span>
            <button type="button" className="icon-btn" onClick={handleLogout} title="Sign Out">
              <LogOut size={15} />
            </button>
          </div>
          <div className="dev-credit">Developed by Krishna Kumar Patel</div>
        </div>
      </aside>
      <main className="center-pane">
        <div className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FolderOpen size={18} color="#818cf8" />
            <strong style={{ fontSize: '0.95rem' }}>
              {selectedDoc ? selectedDoc.title : 'Document Knowledge Base'}
            </strong>
          </div>
          {selectedDoc && (
            <span style={{ fontSize: '0.78rem', color: '#9ca3af' }}>
              {selectedDoc.category} • {selectedDoc.page_count} Pages • Indexed in pgvector
            </span>
          )}
        </div>

        <div className="stats-strip">
          <div className="stat-card">
            <div className="label">Indexed PDFs</div>
            <div className="value">{documents.length}</div>
          </div>
          <div className="stat-card">
            <div className="label">Total Pages</div>
            <div className="value">{totalPages}</div>
          </div>
          <div className="stat-card">
            <div className="label">Vector Chunks</div>
            <div className="value">{totalChunks}</div>
          </div>
        </div>

        <div className="viewer-area">
          {!selectedDoc ? (
            <div
              style={{
                border: '1px dashed #2e3a4e',
                borderRadius: 12,
                padding: 40,
                textAlign: 'center',
                marginTop: 24,
                color: '#9ca3af',
              }}
            >
              <Sparkles size={32} color="#6366f1" style={{ marginBottom: 10 }} />
              <h3 style={{ color: '#f9fafb', marginBottom: 6 }}>Select or Upload a PDF Document</h3>
              <p style={{ fontSize: '0.88rem', maxWidth: 420, margin: '0 auto' }}>
                Upload invoices, contracts, or manufacturing SOPs on the left. Every page is chunked,
                embedded with Gemini AI, and stored in Neon PostgreSQL for instant cited answers.
              </p>
            </div>
          ) : (
            docChunks.map((chunk, idx) => (
              <div
                key={idx}
                id={'page-' + chunk.page_number}
                className={'chunk-card ' + (highlightedPage === chunk.page_number ? 'highlighted' : '')}
              >
                <div className="page-pill">Page {chunk.page_number}</div>
                <p style={{ color: '#e5e7eb' }}>{chunk.content}</p>
              </div>
            ))
          )}
        </div>
      </main>

      <section className="ai-pane">
        <div className="ai-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquare size={18} color="#818cf8" />
            <strong style={{ fontSize: '0.92rem' }}>Document Intelligence</strong>
          </div>
          <select
            className="select-input"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            style={{ width: 'auto', fontSize: '0.76rem', padding: '5px 8px' }}
          >
            <option value="all">Search: All Documents</option>
            <option value="selected" disabled={!selectedDoc}>
              Search: Current PDF Only
            </option>
          </select>
        </div>

        <div className="prompt-chips">
          <button type="button" className="chip" onClick={() => handleAskQuestion('Summarize the key points and figures in these documents.')}>
            Summarize Key Points
          </button>
          <button type="button" className="chip" onClick={() => handleAskQuestion('Extract all dates, invoice totals, or payment terms.')}>
            Extract Dates & Totals
          </button>
          <button type="button" className="chip" onClick={() => handleAskQuestion('List any important obligations, rules, or risks.')}>
            Key Rules & Risks
          </button>
        </div>

        <div className="chat-feed">
          {messages.length === 0 && (
            <div style={{ fontSize: '0.84rem', color: '#9ca3af', textAlign: 'center', marginTop: 30 }}>
              Ask any question across your uploaded PDFs. Answers include clickable page citations.
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={'msg ' + m.role}>
              <div>{m.content}</div>
              {m.citations && m.citations.length > 0 && (
                <div className="citations-row">
                  {m.citations.map((cit, cIdx) => (
                    <button
                      key={cIdx}
                      type="button"
                      className="citation-badge"
                      onClick={() => handleCitationClick(cit)}
                      title={cit.snippet}
                    >
                      📄 {cit.title} • p.{cit.page}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {asking && (
            <div className="msg assistant" style={{ color: '#9ca3af' }}>
              Searching vector embeddings & generating cited answer...
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        <form
          className="chat-input-bar"
          onSubmit={(e) => {
            e.preventDefault();
            handleAskQuestion();
          }}
        >
          <input
            type="text"
            placeholder="Ask a question about your documents..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={asking}
          />
          <button type="submit" className="btn-primary" style={{ width: 'auto', padding: '0 14px' }} disabled={asking || !question.trim()}>
            <Send size={16} />
          </button>
        </form>
      </section>
    </div>
  );
}
