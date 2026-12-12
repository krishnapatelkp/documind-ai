require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const { GoogleGenAI } = require('@google/genai');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

async function getEmbedding(text) {
  const response = await ai.models.embedContent({
    model: 'gemini-embedding-001',
    contents: text,
    config: { outputDimensionality: 768 },
  });
  return response.embeddings[0].values;
}

function chunkText(text, chunkSize = 850, overlap = 150) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const chunks = [];
  let start = 0;
  while (start < cleaned.length) {
    const end = Math.min(start + chunkSize, cleaned.length);
    chunks.push(cleaned.slice(start, end));
    if (end === cleaned.length) break;
    start += chunkSize - overlap;
  }
  return chunks;
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'DocuMind AI Backend' });
});

// ==================== AUTH ROUTES ====================

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Email already registered' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [name.trim(), email.toLowerCase().trim(), passwordHash]
    );
    const user = result.rows[0];
    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, process.env.JWT_SECRET, {
      expiresIn: '7d',
    });
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase().trim()]);
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, process.env.JWT_SECRET, {
      expiresIn: '7d',
    });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// ==================== DOCUMENT ROUTES ====================

app.post('/api/documents/upload', authenticateToken, upload.single('file'), async (req, res) => {
  const client = await pool.connect();
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a PDF file' });
    }
    const category = req.body.category || 'General';
    const title = req.file.originalname;
    const fileSizeKb = Math.max(1, Math.round(req.file.size / 1024));

    const pagesText = [];
    const options = {
      pagerender: function (pageData) {
        return pageData.getTextContent().then(function (textContent) {
          let lastY;
          let text = '';
          for (const item of textContent.items) {
            if (lastY == item.transform[5] || !lastY) {
              text += item.str;
            } else {
              text += '\n' + item.str;
            }
            lastY = item.transform[5];
          }
          pagesText.push(text);
          return text;
        });
      },
    };

    const parsed = await pdfParse(req.file.buffer, options);
    const pageCount = parsed.numpages || pagesText.length || 1;

    await client.query('BEGIN');

    const docResult = await client.query(
      'INSERT INTO documents (user_id, title, page_count, file_size_kb, category) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [req.user.id, title, pageCount, fileSizeKb, category]
    );
    const document = docResult.rows[0];

    let globalChunkIndex = 0;
    for (let pIdx = 0; pIdx < pagesText.length; pIdx++) {
      const pageNum = pIdx + 1;
      const chunks = chunkText(pagesText[pIdx]);
      for (const chunk of chunks) {
        const embedding = await getEmbedding(chunk);
        const vectorLiteral = '[' + embedding.join(',') + ']';
        await client.query(
          'INSERT INTO document_chunks (document_id, user_id, page_number, chunk_index, content, embedding) VALUES ($1, $2, $3, $4, $5, $6::vector)',
          [document.id, req.user.id, pageNum, globalChunkIndex++, chunk, vectorLiteral]
        );
      }
    }

    await client.query('COMMIT');
    res.status(201).json({
      message: 'Document uploaded and indexed successfully',
      document,
      chunksIndexed: globalChunkIndex,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Failed to process and index PDF: ' + err.message });
  } finally {
    client.release();
  }
});
app.get('/api/documents', authenticateToken, async (req, res) => {
  try {
    const docs = await pool.query(
      'SELECT d.*, COUNT(dc.id)::int AS chunk_count FROM documents d LEFT JOIN document_chunks dc ON d.id = dc.document_id WHERE d.user_id = $1 GROUP BY d.id ORDER BY d.created_at DESC',
      [req.user.id]
    );
    res.json({ documents: docs.rows });
  } catch (err) {
    console.error('Fetch docs error:', err);
    res.status(500).json({ error: 'Failed to load documents' });
  }
});

app.get('/api/documents/:id/content', authenticateToken, async (req, res) => {
  try {
    const docCheck = await pool.query('SELECT * FROM documents WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.user.id,
    ]);
    if (docCheck.rows.length === 0) return res.status(404).json({ error: 'Document not found' });

    const chunks = await pool.query(
      'SELECT page_number, chunk_index, content FROM document_chunks WHERE document_id = $1 AND user_id = $2 ORDER BY page_number ASC, chunk_index ASC',
      [req.params.id, req.user.id]
    );
    res.json({ document: docCheck.rows[0], chunks: chunks.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load document content' });
  }
});

app.delete('/api/documents/:id', authenticateToken, async (req, res) => {
  try {
    await pool.query('DELETE FROM documents WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    res.json({ message: 'Document deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

// ==================== RAG AI CHAT ROUTES ====================

app.post('/api/chat/ask', authenticateToken, async (req, res) => {
  try {
    const { question, documentId } = req.body;
    if (!question || !question.trim()) {
      return res.status(400).json({ error: 'Question is required' });
    }

    const queryEmbedding = await getEmbedding(question);
    const vectorLiteral = '[' + queryEmbedding.join(',') + ']';

    let sql =
      'SELECT dc.content, dc.page_number, d.id AS document_id, d.title AS document_title, 1 - (dc.embedding <=> $1::vector) AS similarity FROM document_chunks dc JOIN documents d ON dc.document_id = d.id WHERE dc.user_id = $2';
    const params = [vectorLiteral, req.user.id];

    if (documentId) {
      sql += ' AND dc.document_id = $3';
      params.push(documentId);
    }

    sql += ' ORDER BY dc.embedding <=> $1::vector LIMIT 6';

    const matches = await pool.query(sql, params);

    if (matches.rows.length === 0) {
      return res.json({
        answer: 'No indexed documents found yet. Please upload a PDF document first so I can answer questions from it.',
        citations: [],
      });
    }

    const contextBlock = matches.rows
      .map((m, idx) => '[Source ' + (idx + 1) + ': "' + m.document_title + '", Page ' + m.page_number + ']\n' + m.content)
      .join('\n\n---\n\n');

    const prompt = [
      'You are DocuMind AI, an enterprise document intelligence assistant.',
      'Answer the user question strictly using ONLY the provided document excerpts below.',
      '- Be clear, concise, and structured (use bullet points or bold key numbers when helpful).',
      '- Cite exact sources inline like [Document Name, Page X].',
      '- If the answer cannot be found in the excerpts, state: "I could not find that information in the uploaded documents."',
      '',
      'DOCUMENT EXCERPTS:',
      contextBlock,
      '',
      'USER QUESTION:',
      question,
    ].join('\n');

    const completion = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
    });

    const answer = completion.text || 'Unable to generate an answer.';

    const seen = new Set();
    const citations = [];
    for (const m of matches.rows) {
      const key = m.document_id + '-' + m.page_number;
      if (!seen.has(key) && m.similarity > 0.35) {
        seen.add(key);
        citations.push({
          documentId: m.document_id,
          title: m.document_title,
          page: m.page_number,
          snippet: m.content.slice(0, 160) + '...',
          score: Number(m.similarity.toFixed(2)),
        });
      }
    }

    await pool.query(
      "INSERT INTO chat_messages (user_id, document_id, role, content) VALUES ($1, $2, 'user', $3)",
      [req.user.id, documentId || null, question]
    );
    await pool.query(
      "INSERT INTO chat_messages (user_id, document_id, role, content, citations) VALUES ($1, $2, 'assistant', $3, $4::jsonb)",
      [req.user.id, documentId || null, answer, JSON.stringify(citations)]
    );

    res.json({ answer, citations });
  } catch (err) {
    console.error('RAG Chat error:', err);
    res.status(500).json({ error: 'AI query failed: ' + err.message });
  }
});

app.get('/api/chat/history', authenticateToken, async (req, res) => {
  try {
    const history = await pool.query(
      'SELECT id, document_id, role, content, citations, created_at FROM chat_messages WHERE user_id = $1 ORDER BY created_at ASC LIMIT 50',
      [req.user.id]
    );
    res.json({ messages: history.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load chat history' });
  }
});

app.listen(PORT, () => {
  console.log('DocuMind AI Backend running on port ' + PORT);
});
